/**
 * Phase 5 billing against the real migrations (PGlite): the Stripe webhook plans executed by the
 * real BillingStore (lib/data/memberships.ts, supabase-js chains through a PGlite emulator as the
 * service role), the daily lapse job with frozen time, and what RLS shows anon afterwards.
 *
 * Fixture employers, people and Stripe ids are fictional (example domains, *_test ids).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...original,
    hasSupabase: false,
    env: { ...original.env, RESEND_API_KEY: undefined, ADMIN_NOTIFY_EMAIL: "admin-notify@example.com" },
  };
});

import Stripe from "stripe";
import type { PGlite } from "@electric-sql/pglite";
import { emulateSupabase, type EmulatedSupabase } from "@/lib/billing/__fixtures__/pglite-supabase";
import { DAY, TEST_PRICES, checkoutSession, event, fakeStripe, invoice, subscription, unix } from "@/lib/billing/__fixtures__/stripe";
import { HELD_PLACEMENT_NOTE, handleStripeWebhook, processStripeEvent, runBillingCron, type BillingDeps } from "@/lib/billing/webhooks";
import {
  countyDate,
  createBillingAuth,
  createBillingStore,
  getEmployerStats,
  getFeaturedPlacementForEmployer,
  getMembershipForEmployer,
  getQuizSessionCount,
  shiftDate,
} from "@/lib/data/memberships";
import type { Db } from "@/lib/data/supabase";
import { notifyAdmin, outbox, sendEmail, type EmailMessage } from "@/lib/email/send";
import { createTestDb, rowsAs } from "./db";

const id = (n: number) => `70000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EMP = {
  works: id(1),
  shop: id(2),
  lapse: id(3),
  late: id(4),
  renew: id(5),
  ending: id(6),
  manual: id(7),
  stats: id(8),
} as const;
const USER = { lapse: id(101), late: id(102), renew: id(103), ending: id(104), manual: id(105), stats: id(106), stranger: id(107) } as const;

const SITE = "https://vccareer.test";
const SECRET = "whsec_test_phase5_secret";
/** Real time at the start of the run: PGlite's now() is real, so fixtures are relative to it. */
const NOW = new Date();
const T = unix(NOW);
const days = (n: number) => new Date(NOW.getTime() + n * DAY * 1000);

let db: PGlite;
let service: EmulatedSupabase;
const stripe = fakeStripe();

function deps(now: Date = NOW): BillingDeps {
  const client = service as unknown as Db;
  return {
    store: createBillingStore(client),
    auth: createBillingAuth(client),
    mail: { send: sendEmail, notifyAdmin },
    stripe,
    prices: TEST_PRICES,
    siteUrl: SITE,
    now: () => now,
  };
}

const verify = (body: string, signature: string, secret: string) => Stripe.webhooks.constructEvent(body, signature, secret);

async function deliver(evt: Stripe.Event, now: Date = NOW) {
  const payload = JSON.stringify(evt);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return handleStripeWebhook({ rawBody: payload, signature, webhookSecret: SECRET, verify }, () => deps(now));
}

async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

function mailSince(mark: number): EmailMessage[] {
  return outbox.slice(mark);
}

function recipients(message: EmailMessage): string[] {
  return Array.isArray(message.to) ? message.to : [message.to];
}

function linkIn(text: string): URL {
  const line = text.split("\n").find((l) => l.includes("/auth/callback"));
  if (!line) throw new Error("no sign-in link in the email");
  return new URL(line.trim());
}

const anon = { role: "anon" } as const;

beforeAll(async () => {
  db = await createTestDb();
  service = emulateSupabase(db);
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USER.lapse}', 'owner@lapse.example'),
      ('${USER.late}', 'owner@late.example'),
      ('${USER.renew}', 'owner@renew.example'),
      ('${USER.ending}', 'owner@ending.example'),
      ('${USER.manual}', 'owner@manual.example'),
      ('${USER.stats}', 'owner@stats.example'),
      ('${USER.stranger}', 'someone@elsewhere.example');

    insert into public.employers (id, slug, name, status, published, website, email_domain) values
      ('${EMP.works}', 'example-works', 'Example Works', 'basic', true, 'https://www.works.example', 'works.example'),
      ('${EMP.shop}', 'example-shop', 'Example Shop', 'basic', true, 'https://shop.example', 'shop.example'),
      ('${EMP.lapse}', 'example-lapse', 'Example Lapse Co', 'member', true, 'https://lapse.example', 'lapse.example'),
      ('${EMP.late}', 'example-late', 'Example Late Co', 'member', true, 'https://late.example', 'late.example'),
      ('${EMP.renew}', 'example-renew', 'Example Renew Co', 'member', true, 'https://renew.example', 'renew.example'),
      ('${EMP.ending}', 'example-ending', 'Example Ending Co', 'member', true, 'https://ending.example', 'ending.example'),
      ('${EMP.manual}', 'example-manual', 'Example Manual Co', 'member', true, 'https://manual.example', 'manual.example'),
      ('${EMP.stats}', 'example-stats', 'Example Stats Co', 'member', true, 'https://stats.example', 'stats.example');

    insert into public.employer_users (employer_id, user_id, role, accepted_at) values
      ('${EMP.lapse}', '${USER.lapse}', 'owner', now()),
      ('${EMP.late}', '${USER.late}', 'owner', now()),
      ('${EMP.renew}', '${USER.renew}', 'owner', now()),
      ('${EMP.ending}', '${USER.ending}', 'owner', now()),
      ('${EMP.manual}', '${USER.manual}', 'owner', now()),
      ('${EMP.stats}', '${USER.stats}', 'owner', now());

    insert into public.news_posts (employer_id, slug, type, title, excerpt, status, published_at) values
      ('${EMP.shop}', 'shop-post', 'update', 'Shop post', 'Test.', 'published', now() - interval '1 day'),
      ('${EMP.lapse}', 'lapse-post', 'update', 'Lapse post', 'Test.', 'published', now() - interval '1 day'),
      ('${EMP.late}', 'late-post', 'update', 'Late post', 'Test.', 'published', now() - interval '1 day');
  `);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("checkout.session.completed for a new employer", () => {
  const sub = subscription({
    id: "sub_test_new",
    customer: "cus_test_new",
    status: "active",
    items: [{ id: "si_test_new_tier", priceId: TEST_PRICES.tiers.monthly!, start: T - DAY, end: T + 364 * DAY }],
    metadata: { tier: "monthly", employer_slug: "new", featured: "0" },
  });
  const checkout = event(
    "evt_test_new_checkout",
    "checkout.session.completed",
    checkoutSession({
      id: "cs_test_new",
      subscription: sub.id,
      clientReferenceId: "new",
      email: "Owner@NewOrg.example",
      organization: "Example New Org",
      metadata: { tier: "monthly", employer_slug: "new", featured: "0" },
    }),
  );
  let mark = 0;

  it("creates the employer, member status, membership, owner and magic link email", async () => {
    stripe.set(sub);
    mark = outbox.length;
    const result = await processStripeEvent(checkout, deps());
    expect(result.outcome).toBe("processed");

    const [employer] = await q<{ id: string; slug: string; status: string; published: boolean; claimed_at: string | null; email_domain: string; claim_pending: boolean }>(
      "select id, slug, status, published, claimed_at, email_domain, claim_pending from employers where name = 'Example New Org'",
    );
    expect(employer).toMatchObject({ slug: "example-new-org", status: "member", published: false, email_domain: "neworg.example", claim_pending: false });
    expect(employer!.claimed_at).not.toBeNull();

    const [membership] = await q<Record<string, unknown>>(
      `select tier, status, stripe_customer_id, employer_id,
              current_period_end = to_timestamp($1) as period_ok,
              grace_until = current_period_end + interval '14 days' as grace_ok
         from memberships where stripe_subscription_id = 'sub_test_new'`,
      [T + 364 * DAY],
    );
    expect(membership).toMatchObject({ tier: "monthly", status: "active", stripe_customer_id: "cus_test_new", employer_id: employer!.id, period_ok: true, grace_ok: true });

    const [user] = await q<{ id: string }>("select id from auth.users where email = 'owner@neworg.example'");
    expect(user).toBeDefined();
    const [link] = await q<{ role: string; accepted_at: string | null }>("select role, accepted_at from employer_users where employer_id = $1 and user_id = $2", [employer!.id, user!.id]);
    expect(link?.role).toBe("owner");
    expect(link?.accepted_at).not.toBeNull();

    // The owner reads their own membership through RLS.
    const own = await rowsAs<{ tier: string }>(db, { role: "authenticated", userId: user!.id }, "select tier from memberships");
    expect(own.map((r) => r.tier)).toEqual(["monthly"]);

    const mail = mailSince(mark);
    expect(mail).toHaveLength(1);
    expect(recipients(mail[0]!)).toEqual(["owner@neworg.example"]);
    expect(mail[0]!.subject).toBe("Your VC Careers Monthly membership");
    const signIn = linkIn(mail[0]!.text);
    expect(signIn.origin + signIn.pathname).toBe(`${SITE}/auth/callback`);
    expect(signIn.searchParams.get("token_hash")).toBe(service.linksIssued.at(-1)!.hashedToken);
    expect(signIn.searchParams.get("type")).toBe("magiclink");
    // Onboarding, with Publish listing, is on the welcome page (SPEC 10.2 step 4).
    expect(signIn.searchParams.get("next")).toBe("/join/welcome");
    expect(mail[0]!.text).toContain("welcome page");
    expect(mail[0]!.text).not.toMatch(/!/);
  });

  it("is a no-op on replay (stripe_events)", async () => {
    mark = outbox.length;
    expect((await processStripeEvent(checkout, deps())).outcome).toBe("duplicate");
    const replayed = await deliver(checkout);
    expect(replayed).toMatchObject({ status: 200, body: { outcome: "duplicate" } });
    expect(mailSince(mark)).toHaveLength(0);
    expect(await q("select id from employers where name = 'Example New Org'")).toHaveLength(1);
    expect(await q("select id from memberships where stripe_subscription_id = 'sub_test_new'")).toHaveLength(1);
    const [row] = await q<{ processed_at: string | null }>("select processed_at from stripe_events where id = 'evt_test_new_checkout'");
    expect(row?.processed_at).not.toBeNull();
  });
});

describe("signature verification", () => {
  const evt = event("evt_test_signature", "customer.subscription.updated", subscription({ id: "sub_test_none", customer: "cus_x", status: "active", items: [] }));
  const payload = JSON.stringify(evt);

  it("rejects a bad, missing or stale signature and a tampered body", async () => {
    const wrongSecret = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_someone_else" });
    expect((await handleStripeWebhook({ rawBody: payload, signature: wrongSecret, webhookSecret: SECRET, verify }, () => deps())).status).toBe(400);
    expect((await handleStripeWebhook({ rawBody: payload, signature: null, webhookSecret: SECRET, verify }, () => deps())).status).toBe(400);
    const good = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect((await handleStripeWebhook({ rawBody: payload.replace("active", "canceled"), signature: good, webhookSecret: SECRET, verify }, () => deps())).status).toBe(400);
    const stale = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET, timestamp: T - 3600 });
    expect((await handleStripeWebhook({ rawBody: payload, signature: stale, webhookSecret: SECRET, verify }, () => deps())).status).toBe(400);
    // Nothing was recorded for a rejected delivery.
    expect(await q("select id from stripe_events where id = 'evt_test_signature'")).toHaveLength(0);
  });

  it("answers 503 without a webhook secret, and accepts a good signature", async () => {
    const good = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect((await handleStripeWebhook({ rawBody: payload, signature: good, webhookSecret: undefined, verify }, () => deps())).status).toBe(503);
    const ok = await handleStripeWebhook({ rawBody: payload, signature: good, webhookSecret: SECRET, verify }, () => deps());
    expect(ok).toMatchObject({ status: 200, body: { outcome: "ignored" } }); // unknown subscription
  });
});

describe("a claim with a matching email domain", () => {
  const start = T - DAY;
  const end = T + 364 * DAY;
  const sub = subscription({
    id: "sub_test_works",
    customer: "cus_test_works",
    status: "active",
    items: [
      { id: "si_test_works_tier", priceId: TEST_PRICES.tiers.quarterly!, start, end },
      { id: "si_test_works_featured", priceId: TEST_PRICES.featured.yearly!, start, end },
    ],
  });

  it("attaches at once: member, claimed, owner, featured placement active, no admin review", async () => {
    stripe.set(sub);
    const mark = outbox.length;
    const res = await deliver(
      event(
        "evt_test_works_checkout",
        "checkout.session.completed",
        checkoutSession({ id: "cs_test_works", subscription: sub.id, clientReferenceId: "example-works", email: "hr@works.example", metadata: { tier: "quarterly", employer_slug: "example-works", featured: "1" } }),
      ),
    );
    expect(res).toMatchObject({ status: 200, body: { outcome: "processed" } });

    const [employer] = await q<{ status: string; claimed_at: string | null; claim_pending: boolean; claim_requested_email: string | null; published: boolean }>(
      "select status, claimed_at, claim_pending, claim_requested_email, published from employers where id = $1",
      [EMP.works],
    );
    expect(employer).toMatchObject({ status: "member", claim_pending: false, claim_requested_email: null, published: true });
    expect(employer!.claimed_at).not.toBeNull();

    const [link] = await q<{ role: string; accepted_at: string | null; email: string }>(
      "select eu.role, eu.accepted_at, u.email from employer_users eu join auth.users u on u.id = eu.user_id where eu.employer_id = $1",
      [EMP.works],
    );
    expect(link).toMatchObject({ role: "owner", email: "hr@works.example" });
    expect(link!.accepted_at).not.toBeNull();

    const placements = await q<{ status: string; stripe_subscription_item_id: string }>("select status, stripe_subscription_item_id from featured_placements where employer_id = $1", [EMP.works]);
    expect(placements).toEqual([{ status: "active", stripe_subscription_item_id: "si_test_works_featured" }]);

    const [membership] = await q<{ tier: string; status: string }>("select tier, status from memberships where stripe_subscription_id = 'sub_test_works'");
    expect(membership).toEqual({ tier: "quarterly", status: "active" });

    const mail = mailSince(mark);
    expect(mail.map((m) => recipients(m))).toEqual([["hr@works.example"]]);
    expect(mail[0]!.text).toContain("The Example Works listing is now yours to edit.");
  });
});

describe("a claim with a different email domain", () => {
  const sub = subscription({
    id: "sub_test_shop",
    customer: "cus_test_shop",
    status: "active",
    items: [
      { id: "si_test_shop_tier", priceId: TEST_PRICES.tiers.monthly!, start: T - DAY, end: T + 364 * DAY },
      { id: "si_test_shop_featured", priceId: TEST_PRICES.featured.monthly!, start: T - DAY, end: T + 29 * DAY },
    ],
  });

  it("creates the membership, sets claim_pending, lets the purchaser onboard and notifies admin", async () => {
    stripe.set(sub);
    const mark = outbox.length;
    const res = await deliver(
      event(
        "evt_test_shop_checkout",
        "checkout.session.completed",
        checkoutSession({ id: "cs_test_shop", subscription: sub.id, clientReferenceId: "example-shop", email: "someone@gmail.com" }),
      ),
    );
    expect(res.status).toBe(200);

    const [employer] = await q<{ status: string; claim_pending: boolean; claim_requested_email: string; claimed_at: string | null }>(
      "select status, claim_pending, claim_requested_email, claimed_at from employers where id = $1",
      [EMP.shop],
    );
    expect(employer).toEqual({ status: "basic", claim_pending: true, claim_requested_email: "someone@gmail.com", claimed_at: null });
    expect(await q("select status from memberships where stripe_subscription_id = 'sub_test_shop' and employer_id = $1", [EMP.shop])).toEqual([{ status: "active" }]);

    const [link] = await q<{ accepted_at: string | null }>(
      "select eu.accepted_at from employer_users eu join auth.users u on u.id = eu.user_id where eu.employer_id = $1 and u.email = 'someone@gmail.com'",
      [EMP.shop],
    );
    expect(link?.accepted_at).not.toBeNull();

    // The featured placement waits for approval.
    expect(await q("select status, notes from featured_placements where employer_id = $1", [EMP.shop])).toEqual([{ status: "paused", notes: HELD_PLACEMENT_NOTE }]);

    const mail = mailSince(mark);
    const admin = mail.find((m) => recipients(m).includes("admin-notify@example.com"));
    expect(admin?.subject).toBe("Claim to review: Example Shop");
    expect(admin?.text).toContain("someone@gmail.com");
    const welcome = mail.find((m) => recipients(m).includes("someone@gmail.com"));
    expect(welcome?.text).toContain("we confirm the claim by hand");
  });

  it("keeps the claimant's posts off the public site until admin approves", async () => {
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'shop-post'")).toHaveLength(0);
    await db.query("update employers set claim_pending = false, status = 'member', claimed_at = now() where id = $1", [EMP.shop]);
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'shop-post'")).toHaveLength(1);
  });
});

describe("a pending claimant who pays again", () => {
  const TWICE = id(20);
  const HELD = id(21);
  const sub = (n: number) =>
    subscription({
      id: `sub_test_twice_${n}`,
      customer: "cus_test_twice",
      status: "active",
      items: [{ id: `si_test_twice_${n}`, priceId: TEST_PRICES.tiers.monthly!, start: T - DAY, end: T + 364 * DAY }],
    });
  const checkout = (n: number, email: string, slug = "example-twice") =>
    event(
      `evt_test_twice_${n}`,
      "checkout.session.completed",
      checkoutSession({ id: `cs_test_twice_${n}`, subscription: `sub_test_twice_${n}`, clientReferenceId: slug, email }),
    );

  beforeAll(async () => {
    await db.exec(`
      insert into public.employers (id, slug, name, status, published, website, email_domain) values
        ('${TWICE}', 'example-twice', 'Example Twice Co', 'basic', true, 'https://twice.example', 'twice.example'),
        ('${HELD}', 'example-held', 'Example Held Co', 'member', true, 'https://held.example', 'held.example');
      insert into public.news_posts (employer_id, slug, type, title, excerpt, status, published_at) values
        ('${TWICE}', 'twice-post', 'update', 'Twice post', 'Test.', 'published', now() - interval '1 day');
    `);
  });

  it("stays pending after two checkouts from a free mail address (no self-approval)", async () => {
    stripe.set(sub(1));
    expect((await deliver(checkout(1, "attacker@gmail.com"))).status).toBe(200);
    stripe.set(sub(2));
    const mark = outbox.length;
    expect(await deliver(checkout(2, "attacker@gmail.com"))).toMatchObject({ status: 200, body: { reason: "checkout for example-twice: claim review" } });

    const [employer] = await q<{ status: string; claim_pending: boolean; claimed_at: string | null }>(
      "select status, claim_pending, claimed_at from employers where id = $1",
      [TWICE],
    );
    expect(employer).toEqual({ status: "basic", claim_pending: true, claimed_at: null });
    // The first purchase's owner row still lets them draft; nothing more was granted.
    const links = await q<{ role: string; accepted: boolean }>(
      "select eu.role, eu.accepted_at is not null as accepted from employer_users eu join auth.users u on u.id = eu.user_id where eu.employer_id = $1",
      [TWICE],
    );
    expect(links).toEqual([{ role: "owner", accepted: true }]);
    // Their posts stay off the public site, and admin hears about a second unverified purchase.
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'twice-post'")).toHaveLength(0);
    const admin = mailSince(mark).find((m) => recipients(m).includes("admin-notify@example.com"));
    expect(admin?.text).toContain("attacker@gmail.com");
    expect(mailSince(mark).some((m) => /verified by email domain/.test(m.text))).toBe(false);
    // The second welcome carries no one-time sign-in link.
    const welcome = mailSince(mark).find((m) => recipients(m).includes("attacker@gmail.com"));
    expect(welcome?.text).not.toContain("/auth/callback");
  });

  it("gives a purchase of a member's listing no access until admin approves", async () => {
    stripe.set(sub(3));
    expect((await deliver(checkout(3, "someone@other.example", "example-held"))).status).toBe(200);
    const [held] = await q<{ user_id: string; role: string; accepted_at: string | null }>(
      "select eu.user_id, eu.role, eu.accepted_at from employer_users eu join auth.users u on u.id = eu.user_id where eu.employer_id = $1 and u.email = 'someone@other.example'",
      [HELD],
    );
    expect(held).toMatchObject({ role: "owner", accepted_at: null });
    // Signing in or following an invite link leaves it unaccepted: supabase/tests/phase5-auth.test.ts.
    // RLS: the held purchaser is not an employer user of the listing.
    expect(await rowsAs(db, { role: "authenticated", userId: held!.user_id }, "select public.is_employer_user($1) as ok", [HELD])).toEqual([{ ok: false }]);
  });
});

describe("customer.subscription.updated and .deleted", () => {
  const base = { id: "sub_test_works", customer: "cus_test_works" } as const;
  const renewedStart = T + 364 * DAY;
  const renewedEnd = T + 729 * DAY;
  const items = (withFeatured: boolean) => [
    { id: "si_test_works_tier", priceId: TEST_PRICES.tiers.quarterly!, start: renewedStart, end: renewedEnd },
    ...(withFeatured ? [{ id: "si_test_works_featured", priceId: TEST_PRICES.featured.yearly!, start: renewedStart, end: renewedEnd }] : []),
  ];

  async function membership() {
    const [row] = await q<{ status: string; period_end: string; cancel_at: string | null; grace_days: number }>(
      `select status, extract(epoch from current_period_end)::bigint as period_end, extract(epoch from cancel_at)::bigint as cancel_at,
              extract(epoch from grace_until - current_period_end) / 86400 as grace_days
         from memberships where stripe_subscription_id = 'sub_test_works'`,
    );
    return row!;
  }

  it("moves the period and grace_until on renewal", async () => {
    stripe.set(subscription({ ...base, status: "active", items: items(true) }));
    await deliver(event("evt_test_works_renewed", "customer.subscription.updated", stripe.subscriptions.get(base.id)));
    const m = await membership();
    expect(Number(m.period_end)).toBe(renewedEnd);
    expect(Number(m.grace_days)).toBe(14);
    expect(m.status).toBe("active");
  });

  it("ends the featured placement when the add-on item is removed", async () => {
    stripe.set(subscription({ ...base, status: "active", items: items(false) }));
    await deliver(
      event("evt_test_works_addon_removed", "customer.subscription.updated", stripe.subscriptions.get(base.id), {
        items: { object: "list", data: [{ id: "si_test_works_tier" }, { id: "si_test_works_featured" }] },
      }),
    );
    const [placement] = await q<{ status: string; ends_at: string | null }>("select status, ends_at from featured_placements where stripe_subscription_item_id = 'si_test_works_featured'");
    expect(placement?.status).toBe("ended");
    expect(placement?.ends_at).not.toBeNull();
  });

  it("records cancel_at when the subscription is set to end", async () => {
    stripe.set(subscription({ ...base, status: "active", items: items(false), cancelAtPeriodEnd: true, cancelAt: renewedEnd }));
    await deliver(event("evt_test_works_cancel_scheduled", "customer.subscription.updated", stripe.subscriptions.get(base.id)));
    const m = await membership();
    expect(m.status).toBe("active");
    expect(Number(m.cancel_at)).toBe(renewedEnd);
    expect(Number(m.grace_days)).toBe(14);
  });

  it("sets canceled with grace from the end date when the subscription is deleted", async () => {
    stripe.set(
      subscription({ ...base, status: "canceled", items: items(false), cancelAt: renewedEnd, endedAt: renewedEnd, canceledAt: T, cancellationReason: "cancellation_requested" }),
    );
    const res = await deliver(event("evt_test_works_deleted", "customer.subscription.deleted", stripe.subscriptions.get(base.id)));
    expect(res.body.outcome).toBe("processed");
    const m = await membership();
    expect(m.status).toBe("canceled");
    expect(Number(m.cancel_at)).toBe(renewedEnd);
    expect(Number(m.grace_days)).toBe(14);
    // Replay is a no-op.
    expect((await deliver(event("evt_test_works_deleted", "customer.subscription.deleted", stripe.subscriptions.get(base.id)))).body.outcome).toBe("duplicate");
  });
});

describe("invoice.payment_failed", () => {
  it("sets past_due with grace from the last paid date and emails the owner", async () => {
    await db.query(
      `insert into memberships (employer_id, tier, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end)
       values ($1, 'monthly', 'cus_test_late', 'sub_test_late', 'active', now() - interval '364 days', now() - interval '1 day')`,
      [EMP.late],
    );
    // Stripe moved the period forward at renewal; the renewal invoice failed.
    stripe.set(
      subscription({
        id: "sub_test_late",
        customer: "cus_test_late",
        status: "past_due",
        items: [{ id: "si_test_late_tier", priceId: TEST_PRICES.tiers.monthly!, start: T - DAY, end: T + 364 * DAY }],
      }),
    );
    const mark = outbox.length;
    const evt = event("evt_test_late_failed", "invoice.payment_failed", invoice({ id: "in_test_late", subscription: "sub_test_late", customer: "cus_test_late" }));
    expect((await deliver(evt)).body.outcome).toBe("processed");

    const [m] = await q<{ status: string; grace_from_start: number }>(
      "select status, extract(epoch from grace_until - current_period_start) / 86400 as grace_from_start from memberships where stripe_subscription_id = 'sub_test_late'",
    );
    expect(m?.status).toBe("past_due");
    expect(Number(m?.grace_from_start)).toBe(14);

    const mail = mailSince(mark);
    expect(mail).toHaveLength(1);
    expect(recipients(mail[0]!)).toEqual(["owner@late.example"]);
    expect(mail[0]!.subject).toBe("Payment failed for your VC Careers membership");
    expect(mail[0]!.text).toContain(`${SITE}/dashboard`);

    // Inside grace the posts stay up.
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'late-post'")).toHaveLength(1);

    // Replay sends nothing.
    const again = outbox.length;
    expect((await deliver(evt)).body.outcome).toBe("duplicate");
    expect(outbox.length).toBe(again);
  });
});

describe("the lapse job (frozen time)", () => {
  beforeAll(async () => {
    // Canceled on request; the paid period ended 3 days ago, so grace runs 11 more days.
    await db.query(
      `insert into memberships (employer_id, tier, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end, cancel_at)
       values ($1, 'quarterly', 'cus_test_lapse', 'sub_test_lapse', 'canceled', now() - interval '368 days', now() - interval '3 days', now() - interval '3 days')`,
      [EMP.lapse],
    );
    await db.query(
      `insert into featured_placements (employer_id, stripe_subscription_item_id, status, starts_at) values ($1, 'si_test_lapse_featured', 'active', now() - interval '300 days')`,
      [EMP.lapse],
    );
    // An admin-made placement (no Stripe item) on an employer that is not lapsing.
    await db.query(`insert into featured_placements (employer_id, status, notes) values ($1, 'active', 'test admin placement')`, [EMP.manual]);
  });

  it("does nothing while the membership is inside grace", async () => {
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'lapse-post'")).toHaveLength(1);
    const result = await runBillingCron({ store: createBillingStore(service as unknown as Db), mail: { send: sendEmail, notifyAdmin }, siteUrl: SITE }, days(5));
    expect(result.lapsed).toBe(0);
    expect(await q("select status from memberships where stripe_subscription_id = 'sub_test_lapse'")).toEqual([{ status: "canceled" }]);
  });

  it("lapses to basic after grace: posts hidden by RLS, placement ended, owner emailed", async () => {
    const mark = outbox.length;
    const result = await runBillingCron({ store: createBillingStore(service as unknown as Db), mail: { send: sendEmail, notifyAdmin }, siteUrl: SITE }, days(12));
    // sub_test_lapse only: sub_test_late (past due, grace 13 days) is still inside grace.
    expect(result).toMatchObject({ lapsed: 1, employersLapsed: 1, placementsEnded: 1 });

    expect(await q("select status from memberships where stripe_subscription_id = 'sub_test_lapse'")).toEqual([{ status: "lapsed" }]);
    expect(await q("select status from employers where id = $1", [EMP.lapse])).toEqual([{ status: "lapsed" }]);
    expect(await q("select status from featured_placements where stripe_subscription_item_id = 'si_test_lapse_featured'")).toEqual([{ status: "ended" }]);
    expect(await q("select status from featured_placements where employer_id = $1", [EMP.manual])).toEqual([{ status: "active" }]);

    expect(await q("select public.employer_has_active_membership($1) as live", [EMP.lapse])).toEqual([{ live: false }]);
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'lapse-post'")).toHaveLength(0);
    // The listing still shows, as a lapsed (basic-looking) listing.
    expect(await rowsAs(db, anon, "select status from employers_public where slug = 'example-lapse'")).toEqual([{ status: "lapsed" }]);

    const lapsed = mailSince(mark).filter((m) => m.subject === "Your VC Careers membership has ended");
    expect(lapsed.map(recipients)).toEqual([["owner@lapse.example"]]);
  });

  it("runs again without lapsing or emailing twice", async () => {
    const mark = outbox.length;
    const result = await runBillingCron({ store: createBillingStore(service as unknown as Db), mail: { send: sendEmail, notifyAdmin }, siteUrl: SITE }, days(12));
    expect(result.lapsed).toBe(0);
    expect(mailSince(mark).filter((m) => m.subject === "Your VC Careers membership has ended")).toHaveLength(0);
  });

  it("lapses a past due membership once its grace has passed too", async () => {
    const result = await runBillingCron({ store: createBillingStore(service as unknown as Db), mail: { send: sendEmail, notifyAdmin }, siteUrl: SITE }, days(14));
    expect(result.lapsed).toBe(1);
    expect(await q("select status from memberships where stripe_subscription_id = 'sub_test_late'")).toEqual([{ status: "lapsed" }]);
    expect(await rowsAs(db, anon, "select slug from news_posts where slug = 'late-post'")).toHaveLength(0);
  });
});

describe("the 14-days-before email", () => {
  beforeAll(async () => {
    await db.query(
      `insert into memberships (employer_id, tier, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end) values
         ($1, 'annual', 'cus_test_renew', 'sub_test_renew', 'active', now() - interval '355 days', now() + interval '10 days'),
         ($2, 'weekly', 'cus_test_ending', 'sub_test_ending', 'active', now() - interval '358 days', now() + interval '7 days')`,
      [EMP.renew, EMP.ending],
    );
    await db.query("update memberships set cancel_at = current_period_end where stripe_subscription_id = 'sub_test_ending'");
    // A seeded membership with no Stripe subscription never gets a renewal email.
    await db.query(
      `insert into memberships (employer_id, tier, status, current_period_end) values ($1, 'monthly', 'active', now() + interval '5 days')`,
      [EMP.manual],
    );
  });

  const run = (at: Date) => runBillingCron({ store: createBillingStore(service as unknown as Db), mail: { send: sendEmail, notifyAdmin }, siteUrl: SITE }, at);
  const reminders = (mail: EmailMessage[]) => mail.filter((m) => /^Your VC Careers membership (renews|ends) on /.test(m.subject));

  it("sends once per period, renewal or ending", async () => {
    const mark = outbox.length;
    await run(NOW);
    const first = reminders(mailSince(mark));
    expect(first.map((m) => recipients(m)[0]).sort()).toEqual(["owner@ending.example", "owner@renew.example"]);
    expect(first.find((m) => recipients(m)[0] === "owner@renew.example")?.subject).toMatch(/renews on/);
    expect(first.find((m) => recipients(m)[0] === "owner@ending.example")?.subject).toMatch(/ends on/);

    const mark2 = outbox.length;
    await run(days(1));
    await run(days(2));
    expect(reminders(mailSince(mark2))).toHaveLength(0);
  });

  it("does not remind outside the window", async () => {
    const mark = outbox.length;
    // 30 days before: neither period end is within 14 days, and both were already sent for this period.
    await run(new Date(NOW.getTime() - 30 * DAY * 1000));
    expect(reminders(mailSince(mark))).toHaveLength(0);
  });
});

describe("the event ledger", () => {
  it("takes over an abandoned claim and holds a recent one", async () => {
    const store = createBillingStore(service as unknown as Db);
    await db.query("insert into stripe_events (id, type, received_at) values ('evt_test_abandoned', 'x', now() - interval '1 hour'), ('evt_test_recent', 'x', now())");
    expect(await store.claimEvent("evt_test_abandoned", "x", new Date())).toBe("claimed");
    expect(await store.claimEvent("evt_test_recent", "x", new Date())).toBe("in_flight");
    await store.releaseEvent("evt_test_recent");
    expect(await store.claimEvent("evt_test_recent", "x", new Date())).toBe("claimed");
    await store.finishEvent("evt_test_recent", new Date());
    expect(await store.claimEvent("evt_test_recent", "x", new Date())).toBe("duplicate");
  });
});

describe("dashboard reads", () => {
  const owner = () => emulateSupabase(db, { role: "authenticated", userId: USER.stats }) as unknown as Db;
  const stranger = () => emulateSupabase(db, { role: "authenticated", userId: USER.stranger }) as unknown as Db;

  beforeAll(async () => {
    const twoDaysAgo = shiftDate(countyDate(NOW), -2);
    await db.query(
      `insert into employer_stats_daily (employer_id, date, profile_views, featured_appearances, featured_clicks, outbound_clicks) values ($1, $2, 3, 4, 1, 2)`,
      [EMP.stats, twoDaysAgo],
    );
    await db.query(
      `insert into employer_events (employer_id, kind, created_at) values
         ($1, 'profile_view', now()), ($1, 'featured_appearance', now()), ($1, 'post_view', now()),
         ($1, 'profile_view', now() - interval '2 days')`,
      [EMP.stats],
    );
    await db.query(
      `insert into memberships (employer_id, tier, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end) values
         ($1, 'monthly', 'cus_test_stats_old', 'sub_test_stats_old', 'lapsed', now() - interval '800 days', now() - interval '435 days'),
         ($1, 'weekly', 'cus_test_stats', 'sub_test_stats', 'active', now() - interval '10 days', now() + interval '355 days')`,
      [EMP.stats],
    );
    await db.query(`insert into featured_placements (employer_id, stripe_subscription_item_id, status) values ($1, 'si_test_stats_old', 'ended'), ($1, 'si_test_stats', 'active')`, [EMP.stats]);
    await db.query(`insert into quiz_sessions (quiz_version, answers, scores) values (1, '{}', '{}'), (1, '{}', '{}')`);
  });

  it("sums rolled-up days and counts later raw events for the owner", async () => {
    const stats = await getEmployerStats(EMP.stats, 30, { userDb: owner(), now: NOW });
    // Day rows: 3 views, 4 appearances, 1 click, 2 outbound. Raw events after the last rollup: 1 view, 1 appearance, 1 post view.
    expect(stats).toMatchObject({ profileViews: 4, featuredAppearances: 5, featuredClicks: 1, outboundClicks: 2, postViews: 1, demo: false, source: "daily+events" });
    expect(stats.clickThroughRate).toBeCloseTo(0.2);
  });

  it("gives another user nothing: RLS hides the rows and employer_event_counts answers empty", async () => {
    const stats = await getEmployerStats(EMP.stats, 30, { userDb: stranger(), now: NOW });
    expect(stats).toMatchObject({ profileViews: 0, featuredAppearances: 0, clickThroughRate: null, source: "none" });
  });

  it("is zeros labeled demo without Supabase", async () => {
    expect(await getEmployerStats(EMP.stats)).toMatchObject({ profileViews: 0, clickThroughRate: null, demo: true, source: "demo" });
  });

  it("picks the current membership and placement", async () => {
    expect(await getMembershipForEmployer(EMP.stats, owner())).toMatchObject({ tier: "weekly", status: "active", stripeSubscriptionId: "sub_test_stats" });
    expect(await getMembershipForEmployer(EMP.stats, stranger())).toBeNull();
    expect(await getFeaturedPlacementForEmployer(EMP.stats, owner())).toMatchObject({ status: "active", stripeSubscriptionItemId: "si_test_stats", heldForClaim: false });
  });

  it("counts quiz sessions with the anon client (quiz_session_count), and is null without a client", async () => {
    expect(await getQuizSessionCount(emulateSupabase(db, { role: "anon" }) as unknown as Db)).toBe(2);
    expect(await getQuizSessionCount(null)).toBeNull();
    // The table itself stays closed to anon: only the bare count comes out.
    expect(await emulateSupabase(db, { role: "anon" }).from("quiz_sessions").select("id")).toMatchObject({ data: null, error: expect.objectContaining({ message: expect.stringMatching(/permission denied/) }) });
  });
});
