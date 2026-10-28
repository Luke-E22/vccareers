/**
 * Phase 5 database guards against the real migrations (PGlite):
 * - 20261028000200_claim_guard.sql: a pending, unverified claimant cannot change the public
 *   listing, its career types or its logo folder; employer users write only http(s) links and a
 *   logo URL in their own folder.
 * - 20261028000300_news_quota_guard.sql: publishing sets period_key and published_at from the
 *   membership tier, so a second post in the period fails whatever the caller sends.
 * - 20261028000400_private_reads.sql: the narrow reads that replaced service-role page reads.
 *
 * Fixture employers and people are fictional (example domains).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { periodKey } from "@/lib/billing/quotas";
import type { Tier } from "@/lib/billing/tiers";
import { asAnon, asService, asUser, createTestDb, rowsAs } from "./db";

const id = (n: number) => `71000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EMP = { pending: id(1), settled: id(2), weekly: id(3), lapsed: id(4), pastDue: id(5), canceled: id(6), quarterly: id(7), annual: id(8) } as const;
const USER = {
  claimant: id(101),
  owner: id(102),
  weekly: id(103),
  lapsed: id(104),
  pastDue: id(105),
  canceled: id(106),
  quarterly: id(107),
  annual: id(108),
  stranger: id(109),
} as const;
const CT = { a: id(201), b: id(202) } as const;
const INDUSTRY = id(301);

const PERMISSION = /permission denied|needs an active membership|row-level security/i;
const STORAGE_URL = "https://abcdefgh.supabase.co/storage/v1/object/public/employer-logos";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`
    insert into public.industries (id, slug, name) values ('${INDUSTRY}', 'example-industry', 'Example industry');
    insert into public.career_types (id, slug, title, industry_id) values
      ('${CT.a}', 'example-type-a', 'Example type A', '${INDUSTRY}'),
      ('${CT.b}', 'example-type-b', 'Example type B', '${INDUSTRY}');

    insert into auth.users (id, email) values
      ('${USER.claimant}', 'claimant@gmail.example'),
      ('${USER.owner}', 'owner@settled.example'),
      ('${USER.weekly}', 'owner@weekly.example'),
      ('${USER.lapsed}', 'owner@lapsed.example'),
      ('${USER.pastDue}', 'owner@pastdue.example'),
      ('${USER.canceled}', 'owner@canceled.example'),
      ('${USER.quarterly}', 'owner@quarterly.example'),
      ('${USER.annual}', 'owner@annual.example'),
      ('${USER.stranger}', 'someone@elsewhere.example');

    insert into public.employers (id, slug, name, status, published, website, summary, email_domain, claim_pending, claim_requested_email) values
      ('${EMP.pending}', 'example-pending', 'Example Pending Co', 'basic', true, 'https://pending.example', 'Original summary.', 'pending.example', true, 'claimant@gmail.example'),
      ('${EMP.settled}', 'example-settled', 'Example Settled Co', 'member', true, 'https://settled.example', 'Settled summary.', 'settled.example', false, null),
      ('${EMP.weekly}', 'example-weekly', 'Example Weekly Co', 'member', true, null, null, null, false, null),
      ('${EMP.lapsed}', 'example-lapsed', 'Example Lapsed Co', 'lapsed', true, null, null, null, false, null),
      ('${EMP.pastDue}', 'example-pastdue', 'Example Past Due Co', 'member', true, null, null, null, false, null),
      ('${EMP.canceled}', 'example-canceled', 'Example Canceled Co', 'member', true, null, null, null, false, null),
      ('${EMP.quarterly}', 'example-quarterly', 'Example Quarterly Co', 'member', true, null, null, null, false, null),
      ('${EMP.annual}', 'example-annual', 'Example Annual Co', 'member', true, null, null, null, false, null);

    insert into public.employer_career_types (employer_id, career_type_id) values ('${EMP.pending}', '${CT.a}');

    insert into public.employer_users (employer_id, user_id, role, accepted_at) values
      ('${EMP.pending}', '${USER.claimant}', 'owner', now()),
      ('${EMP.settled}', '${USER.owner}', 'owner', now()),
      ('${EMP.weekly}', '${USER.weekly}', 'owner', now()),
      ('${EMP.lapsed}', '${USER.lapsed}', 'owner', now()),
      ('${EMP.pastDue}', '${USER.pastDue}', 'owner', now()),
      ('${EMP.canceled}', '${USER.canceled}', 'owner', now()),
      ('${EMP.quarterly}', '${USER.quarterly}', 'owner', now()),
      ('${EMP.annual}', '${USER.annual}', 'owner', now());

    insert into public.memberships (employer_id, tier, stripe_subscription_id, status, current_period_start, current_period_end, grace_until) values
      ('${EMP.pending}', 'monthly', 'sub_test_g_pending', 'active', now() - interval '1 day', now() + interval '364 days', null),
      ('${EMP.settled}', 'monthly', 'sub_test_g_settled', 'active', now() - interval '1 day', now() + interval '364 days', null),
      ('${EMP.weekly}', 'weekly', 'sub_test_g_weekly', 'active', now() - interval '1 day', now() + interval '364 days', null),
      ('${EMP.lapsed}', 'monthly', 'sub_test_g_lapsed', 'lapsed', now() - interval '400 days', now() - interval '35 days', now() - interval '21 days'),
      ('${EMP.pastDue}', 'monthly', 'sub_test_g_pastdue', 'past_due', now() - interval '3 days', now() + interval '362 days', now() + interval '11 days'),
      ('${EMP.canceled}', 'monthly', 'sub_test_g_canceled', 'canceled', now() - interval '300 days', now() - interval '2 days', now() + interval '12 days'),
      ('${EMP.quarterly}', 'quarterly', 'sub_test_g_quarterly', 'active', now() - interval '1 day', now() + interval '364 days', null),
      ('${EMP.annual}', 'annual', 'sub_test_g_annual', 'active', now() - interval '1 day', now() + interval '364 days', null);

    insert into public.employer_events (employer_id, kind, created_at) values
      ('${EMP.settled}', 'profile_view', now()),
      ('${EMP.settled}', 'profile_view', now() - interval '1 hour'),
      ('${EMP.settled}', 'outbound_click', now()),
      ('${EMP.settled}', 'profile_view', now() - interval '40 days');

    insert into public.quiz_sessions (quiz_version, answers, scores) values (1, '{}', '{}'), (1, '{}', '{}'), (1, '{}', '{}');
  `);
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

function asOwner<T>(userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return asUser(db, userId, fn);
}

describe("a pending claim cannot change the public listing", () => {
  it("refuses listing edits from the unverified claimant, and allows them once the claim is settled", async () => {
    const before = await asOwner(USER.claimant, (tx) =>
      tx.query("update employers set summary = 'Rewritten by claimant' where id = $1", [EMP.pending]),
    );
    expect(before.affectedRows).toBe(0);
    expect((await q<{ summary: string }>("select summary from employers where id = $1", [EMP.pending]))[0]?.summary).toBe("Original summary.");

    // The claimant still reads their own listing (dashboard, onboarding preview).
    const own = await rowsAs<{ id: string }>(db, { role: "authenticated", userId: USER.claimant }, "select id from employers where id = $1", [EMP.pending]);
    expect(own).toHaveLength(1);

    // Admin approves the claim (Phase 6): the same update now goes through.
    await asService(db, (tx) => tx.query("update employers set claim_pending = false where id = $1", [EMP.pending]));
    const after = await asOwner(USER.claimant, (tx) => tx.query("update employers set summary = 'Approved edit' where id = $1", [EMP.pending]));
    expect(after.affectedRows).toBe(1);
    await asService(db, (tx) => tx.query("update employers set claim_pending = true, summary = 'Original summary.' where id = $1", [EMP.pending]));
  });

  it("refuses career type changes from the claimant", async () => {
    await expect(
      asOwner(USER.claimant, (tx) => tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [EMP.pending, CT.b])),
    ).rejects.toThrow(/row-level security/);
    const removed = await asOwner(USER.claimant, (tx) => tx.query("delete from employer_career_types where employer_id = $1", [EMP.pending]));
    expect(removed.affectedRows).toBe(0);
    const edited = await asOwner(USER.claimant, (tx) => tx.query("update employer_career_types set note = 'x' where employer_id = $1", [EMP.pending]));
    expect(edited.affectedRows).toBe(0);
    // A settled owner manages their own.
    await asOwner(USER.owner, (tx) => tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [EMP.settled, CT.b]));
    const mine = await asOwner(USER.owner, (tx) => tx.query("delete from employer_career_types where employer_id = $1", [EMP.settled]));
    expect(mine.affectedRows).toBe(1);
  });

  it("answers can_edit_listing false for the claimant, so the app never uploads their logo", async () => {
    // uploadLogo (lib/data/dashboard.ts) asks this as the user before it writes with the service role.
    expect(await rowsAs(db, { role: "authenticated", userId: USER.claimant }, "select public.can_edit_listing($1) as ok", [EMP.pending])).toEqual([{ ok: false }]);
    expect(await rowsAs(db, { role: "authenticated", userId: USER.owner }, "select public.can_edit_listing($1) as ok", [EMP.settled])).toEqual([{ ok: true }]);
    expect(await rowsAs(db, { role: "authenticated", userId: USER.stranger }, "select public.can_edit_listing($1) as ok", [EMP.settled])).toEqual([{ ok: false }]);
  });

  it("refuses direct logo uploads from employer users (20261028000500_logo_uploads.sql)", async () => {
    const insert = (name: string) => `insert into storage.objects (bucket_id, name) values ('employer-logos', '${name}')`;
    await expect(asOwner(USER.claimant, (tx) => tx.exec(insert(`${EMP.pending}/logo.png`)))).rejects.toThrow(/row-level security/);
    await expect(asOwner(USER.owner, (tx) => tx.exec(insert(`${EMP.settled}/script.svg`)))).rejects.toThrow(/row-level security/);
    await asService(db, (tx) => tx.exec(insert(`${EMP.settled}/logo.png`)));
    expect(await q("select name from storage.objects where name = $1", [`${EMP.settled}/logo.png`])).toHaveLength(1);
  });

  it("still lets the claimant draft news (posts stay off the public site until approval)", async () => {
    await asOwner(USER.claimant, (tx) =>
      tx.query("insert into news_posts (employer_id, slug, type, title, status) values ($1, 'pending-draft', 'update', 'Draft', 'draft')", [EMP.pending]),
    );
    expect(await rowsAs(db, { role: "anon" }, "select id from news_posts where slug = 'pending-draft'")).toHaveLength(0);
  });
});

describe("employer users write only safe link and logo values", () => {
  const update = (set: string, params: unknown[] = []) =>
    asOwner(USER.owner, (tx) => tx.query(`update employers set ${set} where id = $1`, [EMP.settled, ...params]));

  it("refuses non-http website and careers links", async () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,hi", "ftp://settled.example", "settled.example", "https://"]) {
      await expect(update("website = $2", [bad]), bad).rejects.toThrow(/website must be/);
      await expect(update("careers_url = $2", [bad]), bad).rejects.toThrow(/careers_url must be/);
    }
    await update("website = $2, careers_url = $3", ["https://www.settled.example/", "https://jobs.settled.example/openings?team=all"]);
    await update("website = null");
    expect((await q<{ website: string | null }>("select website from employers where id = $1", [EMP.settled]))[0]?.website).toBeNull();
  });

  it("accepts a logo_url only in the employer's own folder of the logo bucket", async () => {
    for (const bad of [
      "https://tracker.example/pixel.png",
      `${STORAGE_URL}/${EMP.pending}/logo.png`,
      `${STORAGE_URL}/${EMP.settled}/../${EMP.pending}/logo.png`,
      "javascript:alert(1)",
    ]) {
      await expect(update("logo_url = $2", [bad]), bad).rejects.toThrow(/logo_url must point/);
    }
    await update("logo_url = $2", [`${STORAGE_URL}/${EMP.settled}/logo-1761600000000.png`]);
  });

  it("does not restrict admin (service role)", async () => {
    const result = await asService(db, (tx) => tx.query("update employers set logo_url = 'https://cdn.example/curri.svg' where id = $1", [EMP.settled]));
    expect(result.affectedRows).toBe(1);
  });
});

describe("the database enforces the posting quota", () => {
  const publish = (userId: string, employerId: string, slug: string, extra = "") =>
    asOwner(userId, (tx) =>
      tx.query(
        `insert into news_posts (employer_id, slug, type, title, status, published_at, period_key${extra ? ", link_url" : ""})
         values ($1, $2, 'update', 'Test post', 'published', now() + interval '30 days', '1999-01'${extra ? ", $3" : ""})
         returning period_key, published_at`,
        extra ? [employerId, slug, extra] : [employerId, slug],
      ),
    );
  const current = async (tier: Tier) => {
    const [row] = await q<{ now: Date }>("select now() as now");
    return periodKey(tier, new Date(row!.now));
  };

  it("sets period_key from the tier and published_at to now, whatever the caller sent", async () => {
    const result = await publish(USER.owner, EMP.settled, "settled-first");
    const row = result.rows[0] as { period_key: string; published_at: Date };
    expect(row.period_key).toBe(await current("monthly"));
    expect(new Date(row.published_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(await rowsAs(db, { role: "anon" }, "select slug from news_posts where slug = 'settled-first'")).toHaveLength(1);
  });

  it("blocks a second Monthly post in the same month, insert or draft -> published", async () => {
    await expect(publish(USER.owner, EMP.settled, "settled-second")).rejects.toThrow(/news_posts_one_per_period_idx/);
    await asOwner(USER.owner, (tx) =>
      tx.query("insert into news_posts (employer_id, slug, type, title, status, period_key) values ($1, 'settled-draft', 'update', 'Draft', 'draft', '2099-12')", [EMP.settled]),
    );
    const [draft] = await q<{ period_key: string | null; published_at: string | null }>("select period_key, published_at from news_posts where slug = 'settled-draft'");
    expect(draft).toEqual({ period_key: null, published_at: null });
    await expect(
      asOwner(USER.owner, (tx) => tx.query("update news_posts set status = 'published', published_at = now(), period_key = '2099-12' where slug = 'settled-draft'")),
    ).rejects.toThrow(/news_posts_one_per_period_idx/);
  });

  it("keeps period_key and published_at when a published post is edited, and refuses unpublishing", async () => {
    const [before] = await q<{ period_key: string; published_at: Date }>("select period_key, published_at from news_posts where slug = 'settled-first'");
    await asOwner(USER.owner, (tx) =>
      tx.query("update news_posts set title = 'Edited', period_key = '2099-12', published_at = now() + interval '9 days' where slug = 'settled-first'"),
    );
    const [after] = await q<{ title: string; period_key: string; published_at: Date }>("select title, period_key, published_at from news_posts where slug = 'settled-first'");
    expect(after?.title).toBe("Edited");
    expect(after?.period_key).toBe(before?.period_key);
    expect(new Date(after!.published_at).getTime()).toBe(new Date(before!.published_at).getTime());
    await expect(
      asOwner(USER.owner, (tx) => tx.query("update news_posts set status = 'draft' where slug = 'settled-first'")),
    ).rejects.toThrow(/cannot go back to a draft/);
  });

  it("uses each tier's period key (weekly, quarterly, annual) in Pacific time", async () => {
    const weekly = (await publish(USER.weekly, EMP.weekly, "weekly-first")).rows[0] as { period_key: string };
    expect(weekly.period_key).toBe(await current("weekly"));
    expect(weekly.period_key).toMatch(/^\d{4}-W\d{2}$/);
    const quarterly = (await publish(USER.quarterly, EMP.quarterly, "quarterly-first")).rows[0] as { period_key: string };
    expect(quarterly.period_key).toBe(await current("quarterly"));
    const annual = (await publish(USER.annual, EMP.annual, "annual-first")).rows[0] as { period_key: string };
    expect(annual.period_key).toBe(await current("annual"));
  });

  it("matches lib/billing/quotas periodKey on boundary instants (SQL formula vs JS)", async () => {
    const instants = [
      "2026-10-31T23:59:59-07:00", // last second of October in Pacific time
      "2026-11-01T07:00:00Z", // midnight Nov 1 Pacific (PDT)
      "2026-12-31T23:30:00-08:00",
      "2027-01-01T08:00:00Z",
      "2026-12-28T08:00:00Z", // ISO week 53 of 2026
      "2027-01-03T12:00:00Z", // still 2026-W53
      "2027-01-04T08:00:00Z", // 2027-W01
      "2026-03-31T23:00:00-07:00",
    ];
    for (const at of instants) {
      const [row] = await q<Record<string, string>>(
        `select to_char(d, 'YYYY') as annual, to_char(d, 'YYYY-"Q"Q') as quarterly, to_char(d, 'YYYY-MM') as monthly, to_char(d, 'IYYY-"W"IW') as weekly
         from (select ($1::timestamptz at time zone 'America/Los_Angeles')::date as d) as x`,
        [at],
      );
      for (const tier of ["annual", "quarterly", "monthly", "weekly"] as const) {
        expect(row?.[tier], `${tier} at ${at}`).toBe(periodKey(tier, new Date(at)));
      }
    }
  });

  it("allows past_due inside grace, refuses lapsed, canceled and no membership", async () => {
    const pastDue = (await publish(USER.pastDue, EMP.pastDue, "pastdue-post")).rows[0] as { period_key: string };
    expect(pastDue.period_key).toBe(await current("monthly"));
    await expect(publish(USER.lapsed, EMP.lapsed, "lapsed-post")).rejects.toThrow(/needs an active membership/);
    await expect(publish(USER.canceled, EMP.canceled, "canceled-post")).rejects.toThrow(/needs an active membership/);
    await expect(publish(USER.stranger, EMP.settled, "stranger-post")).rejects.toThrow(PERMISSION);
  });

  it("refuses a non-http link_url", async () => {
    await expect(publish(USER.weekly, EMP.weekly, "bad-link", "javascript:alert(1)")).rejects.toThrow(/link_url must be/);
    await expect(
      asOwner(USER.weekly, (tx) =>
        tx.query("insert into news_posts (employer_id, slug, type, title, status, link_url) values ($1, 'link-draft', 'update', 'Draft', 'draft', 'https://weekly.example/apply')", [EMP.weekly]),
      ),
    ).resolves.toBeDefined();
  });

  it("leaves admin (service role) free to set keys", async () => {
    await asService(db, (tx) =>
      tx.query("insert into news_posts (employer_id, slug, type, title, status, published_at, period_key) values ($1, 'admin-post', 'update', 'Admin', 'published', now(), '2025-01')", [EMP.settled]),
    );
    expect((await q<{ period_key: string }>("select period_key from news_posts where slug = 'admin-post'"))[0]?.period_key).toBe("2025-01");
  });
});

describe("narrow reads for pages (no service role)", () => {
  it("employer_private_state returns the caller's own claim fields only", async () => {
    const own = await rowsAs<{ claim_pending: boolean; email_domain: string }>(
      db,
      { role: "authenticated", userId: USER.claimant },
      "select * from employer_private_state($1)",
      [EMP.pending],
    );
    expect(own).toEqual([{ claim_pending: true, email_domain: "pending.example" }]);
    expect(await rowsAs(db, { role: "authenticated", userId: USER.stranger }, "select * from employer_private_state($1)", [EMP.pending])).toHaveLength(0);
    await expect(rowsAs(db, { role: "anon" }, "select * from employer_private_state($1)", [EMP.pending])).rejects.toThrow(/permission denied/);
  });

  it("employer_event_counts counts the caller's own events since a date", async () => {
    const rows = await rowsAs<{ kind: string; count: number }>(
      db,
      { role: "authenticated", userId: USER.owner },
      "select kind::text as kind, count from employer_event_counts($1, now() - interval '1 day') order by kind",
      [EMP.settled],
    );
    expect(rows).toEqual([
      { kind: "outbound_click", count: 1 },
      { kind: "profile_view", count: 2 },
    ]);
    expect(
      await rowsAs(db, { role: "authenticated", userId: USER.stranger }, "select * from employer_event_counts($1, now() - interval '1 day')", [EMP.settled]),
    ).toHaveLength(0);
  });

  it("quiz_session_count is a bare count anon may read, while the table stays closed", async () => {
    const [row] = await rowsAs<{ n: number }>(db, { role: "anon" }, "select quiz_session_count() as n");
    expect(row?.n).toBe(3);
    await expect(asAnon(db, (tx) => tx.query("select id from quiz_sessions"))).rejects.toThrow(/permission denied/);
  });
});
