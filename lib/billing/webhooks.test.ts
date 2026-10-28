import { describe, expect, it, vi } from "vitest";
import { DAY, TEST_PRICES, checkoutSession, event, subscription } from "./__fixtures__/stripe";
import {
  HELD_PLACEMENT_NOTE,
  classifyItems,
  handleStripeWebhook,
  isAuthorizedCron,
  mapStripeStatus,
  membershipFromSubscription,
  nextMembershipStatus,
  paidThrough,
  planBillingCron,
  planCheckoutCompleted,
  planSubscriptionChange,
  reminderKey,
  renewPath,
  type BillingDeps,
  type BillingStore,
  type CheckoutPlanInput,
  type EmployerSnapshot,
  type MembershipSnapshot,
  type PlacementSnapshot,
  type SubscriptionPlanInput,
} from "./webhooks";

const NOW = new Date("2026-10-28T19:00:00Z");
const T = Math.floor(NOW.getTime() / 1000);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

const monthlySub = (over: Partial<Parameters<typeof subscription>[0]> = {}) =>
  subscription({
    id: "sub_test_1",
    customer: "cus_test_1",
    status: "active",
    items: [{ id: "si_tier", priceId: TEST_PRICES.tiers.monthly!, start: T - DAY, end: T + 364 * DAY }],
    ...over,
  });

const employer = (over: Partial<EmployerSnapshot> = {}): EmployerSnapshot => ({
  id: "emp-1",
  slug: "example-co",
  name: "Example Co",
  status: "basic",
  published: true,
  claimedAt: null,
  claimPending: false,
  emailDomain: "example.com",
  ...over,
});

const membership = (over: Partial<MembershipSnapshot> = {}): MembershipSnapshot => ({
  id: "mem-1",
  employerId: "emp-1",
  tier: "monthly",
  status: "active",
  stripeCustomerId: "cus_test_1",
  stripeSubscriptionId: "sub_test_1",
  currentPeriodStart: iso(T - DAY),
  currentPeriodEnd: iso(T + 364 * DAY),
  cancelAt: null,
  graceUntil: iso(T + 378 * DAY),
  ...over,
});

const evt = { id: "evt_test_1", type: "checkout.session.completed" };

function checkoutInput(over: Partial<CheckoutPlanInput> & { email?: string | null; ref?: string; organization?: string | null } = {}): CheckoutPlanInput {
  const { email = "owner@example.com", ref = "new", organization = "Example New Org", ...rest } = over;
  return {
    event: evt,
    session: checkoutSession({ id: "cs_test_1", subscription: "sub_test_1", clientReferenceId: ref, email, organization }),
    subscription: monthlySub(),
    claimed: null,
    existingMembership: null,
    purchaserLink: null,
    placements: [],
    prices: TEST_PRICES,
    now: NOW,
    ...rest,
  };
}

describe("status mapping", () => {
  it("maps every Stripe status onto the membership enum", () => {
    expect(mapStripeStatus("active")).toBe("active");
    expect(mapStripeStatus("trialing")).toBe("trialing");
    expect(mapStripeStatus("past_due")).toBe("past_due");
    expect(mapStripeStatus("unpaid")).toBe("past_due");
    expect(mapStripeStatus("incomplete")).toBe("past_due");
    expect(mapStripeStatus("paused")).toBe("past_due");
    expect(mapStripeStatus("canceled")).toBe("canceled");
    expect(mapStripeStatus("incomplete_expired")).toBe("canceled");
  });

  it("keeps lapsed (ours) against a later canceled or past_due, but not against active", () => {
    expect(nextMembershipStatus("canceled", "lapsed")).toBe("lapsed");
    expect(nextMembershipStatus("past_due", "lapsed")).toBe("lapsed");
    expect(nextMembershipStatus("active", "lapsed")).toBe("active");
    expect(nextMembershipStatus("canceled", "active")).toBe("canceled");
  });
});

describe("grace_until", () => {
  const start = iso(T - DAY);
  const end = iso(T + 364 * DAY);
  const none = { ended_at: null, cancellation_details: null };

  it("runs from the period end while paid, and from the period start when the renewal is unpaid", () => {
    expect(paidThrough(none, "active", start, end)).toBe(end);
    expect(paidThrough(none, "past_due", start, end)).toBe(start);
  });

  it("runs from the end date when canceled on request and from the period start when canceled for non-payment", () => {
    const endedEarly = T + 10 * DAY;
    expect(paidThrough({ ended_at: endedEarly, cancellation_details: { reason: "cancellation_requested" } } as never, "canceled", start, end)).toBe(iso(endedEarly));
    expect(paidThrough({ ended_at: T + 400 * DAY, cancellation_details: null } as never, "canceled", start, end)).toBe(end);
    expect(paidThrough({ ended_at: T + 20 * DAY, cancellation_details: { reason: "payment_failed" } } as never, "canceled", start, end)).toBe(start);
  });

  it("is written as paid-through + 14 days with cancel_at from cancel_at_period_end", () => {
    const sub = monthlySub({ cancelAtPeriodEnd: true });
    const write = membershipFromSubscription(sub, classifyItems(sub, TEST_PRICES), "monthly", "active");
    expect(write).toMatchObject({
      tier: "monthly",
      status: "active",
      stripe_customer_id: "cus_test_1",
      stripe_subscription_id: "sub_test_1",
      current_period_start: start,
      current_period_end: end,
      cancel_at: end,
      grace_until: iso(T + 378 * DAY),
    });
  });
});

describe("classifyItems", () => {
  it("tells the tier item from featured add-on items by Price id or Price metadata", () => {
    const sub = subscription({
      id: "sub_x",
      customer: "cus_x",
      status: "active",
      items: [
        { id: "si_feature", priceId: TEST_PRICES.featured.monthly!, start: T, end: T + 30 * DAY },
        { id: "si_meta_feature", priceId: "price_other", start: T, end: T + 30 * DAY, priceMetadata: { kind: "featured" } },
        { id: "si_tier", priceId: TEST_PRICES.tiers.weekly!, start: T, end: T + 365 * DAY },
      ],
    });
    const items = classifyItems(sub, TEST_PRICES);
    expect(items.tier).toBe("weekly");
    expect(items.tierItem?.id).toBe("si_tier");
    expect(items.featuredItems.map((i) => i.id)).toEqual(["si_feature", "si_meta_feature"]);
  });

  it("falls back to Price metadata, then subscription metadata, for an unknown Price id", () => {
    const byPrice = subscription({ id: "s", customer: "c", status: "active", items: [{ id: "si", priceId: "price_new", start: T, end: T, priceMetadata: { tier: "annual" } }] });
    expect(classifyItems(byPrice, TEST_PRICES).tier).toBe("annual");
    const bySub = subscription({ id: "s", customer: "c", status: "active", items: [{ id: "si", priceId: "price_new", start: T, end: T }], metadata: { tier: "quarterly" } });
    expect(classifyItems(bySub, TEST_PRICES).tier).toBe("quarterly");
  });
});

describe("planCheckoutCompleted", () => {
  it("ignores a one-time payment checkout", () => {
    const input = checkoutInput();
    input.session = { ...input.session, mode: "payment" };
    expect(planCheckoutCompleted(input)).toMatchObject({ action: "ignore" });
  });

  it("ignores a checkout with no email or no recognizable tier, and tells admin", () => {
    const noEmail = planCheckoutCompleted(checkoutInput({ email: null }));
    expect(noEmail.action).toBe("ignore");
    expect(noEmail.notices.map((n) => n.kind)).toEqual(["admin_problem"]);
    const unknownTier = planCheckoutCompleted(
      checkoutInput({ subscription: subscription({ id: "sub_test_1", customer: "c", status: "active", items: [{ id: "si", priceId: "price_unknown", start: T, end: T }] }) }),
    );
    expect(unknownTier.action).toBe("ignore");
  });

  it("creates an unpublished member listing for a new employer", () => {
    const plan = planCheckoutCompleted(checkoutInput({ email: "Owner@NewOrg.example", organization: "Example New Org, Inc." }));
    expect(plan.action).toBe("apply");
    expect(plan.purchaserEmail).toBe("owner@neworg.example");
    expect(plan.createEmployer).toEqual({
      name: "Example New Org, Inc.",
      slugBase: "example-new-org-inc",
      emailDomain: "neworg.example",
      status: "member",
      published: false,
      claimedAt: NOW.toISOString(),
    });
    expect(plan.employer).toEqual({ created: true });
    expect(plan.owner).toEqual({ role: "owner", accepted: true });
    expect(plan.membership).toMatchObject({ tier: "monthly", status: "active", stripe_subscription_id: "sub_test_1" });
    expect(plan.notices).toEqual([{ kind: "welcome", to: "owner@neworg.example", employerName: "Example New Org, Inc.", tier: "monthly", claim: "new" }]);
  });

  it("never stores a free mail domain for a new employer", () => {
    expect(planCheckoutCompleted(checkoutInput({ email: "owner@gmail.com" })).createEmployer?.emailDomain).toBeNull();
  });

  it("attaches a claim at once when the email domain matches", () => {
    const plan = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "hr@example.com", organization: null, claimed: employer() }));
    expect(plan.employer).toEqual({ id: "emp-1" });
    expect(plan.createEmployer).toBeNull();
    expect(plan.employerPatch).toEqual({ status: "member", claimed_at: NOW.toISOString(), claim_pending: false, claim_requested_email: null });
    expect(plan.owner).toEqual({ role: "owner", accepted: true });
    expect(plan.notices.map((n) => n.kind)).toEqual(["welcome"]);
  });

  it("tells admin when a verified claim clears someone else's pending claim", () => {
    const plan = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "hr@example.com", claimed: employer({ claimPending: true }) }));
    expect(plan.employerPatch).toMatchObject({ claim_pending: false, claim_requested_email: null });
    expect(plan.notices.map((n) => n.kind)).toEqual(["welcome", "admin_problem"]);
  });

  it("attaches a re-join by someone who already manages the listing, whatever their domain", () => {
    const plan = planCheckoutCompleted(
      checkoutInput({ ref: "example-co", email: "owner@gmail.com", claimed: employer({ status: "lapsed", claimedAt: "2025-01-01T00:00:00.000Z" }), purchaserLink: { role: "owner", acceptedAt: "2025-01-01T00:00:00Z" } }),
    );
    expect(plan.employerPatch).toMatchObject({ status: "member", claimed_at: "2025-01-01T00:00:00.000Z" });
    expect(plan.notices.map((n) => n.kind)).toEqual(["welcome"]);
  });

  it("sets claim_pending on a mismatch, holds the featured placement and tells admin", () => {
    const sub = subscription({
      id: "sub_test_1",
      customer: "c",
      status: "active",
      items: [
        { id: "si_tier", priceId: TEST_PRICES.tiers.quarterly!, start: T, end: T + 365 * DAY },
        { id: "si_feat", priceId: TEST_PRICES.featured.yearly!, start: T, end: T + 365 * DAY },
      ],
    });
    const plan = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "someone@gmail.com", claimed: employer(), subscription: sub }));
    expect(plan.employerPatch).toEqual({ claim_pending: true, claim_requested_email: "someone@gmail.com" });
    expect(plan.owner).toEqual({ role: "owner", accepted: true });
    expect(plan.placements).toEqual([{ kind: "create", itemId: "si_feat", status: "paused", startsAt: NOW.toISOString(), notes: HELD_PLACEMENT_NOTE }]);
    expect(plan.notices).toContainEqual(expect.objectContaining({ kind: "welcome", claim: "pending" }));
    expect(plan.notices).toContainEqual(expect.objectContaining({ kind: "admin_claim_review", reason: "domain_mismatch", employerDomain: "example.com" }));
  });

  it("never lets a pending claimant approve their own claim by paying again", () => {
    // First checkout from a free mail address: claim pending, an accepted owner row for drafting.
    const first = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "attacker@gmail.com", claimed: employer() }));
    expect(first.employerPatch).toEqual({ claim_pending: true, claim_requested_email: "attacker@gmail.com" });
    expect(first.owner).toEqual({ role: "owner", accepted: true });

    // Second checkout on the same, still basic, listing: the accepted owner row must not count.
    const second = planCheckoutCompleted(
      checkoutInput({
        ref: "example-co",
        email: "attacker@gmail.com",
        claimed: employer({ claimPending: true, claimRequestedEmail: "attacker@gmail.com" }),
        purchaserLink: { role: "owner", acceptedAt: NOW.toISOString() },
      }),
    );
    expect(second.employerPatch).toBeNull();
    expect(second.removeOtherMembers).toBe(false);
    expect(second.owner).toEqual({ role: "owner", accepted: false });
    expect(second.reason).toBe("checkout for example-co: claim review");
    expect(second.notices).toContainEqual(expect.objectContaining({ kind: "welcome", claim: "review" }));
    expect(second.notices).toContainEqual(expect.objectContaining({ kind: "admin_claim_review", reason: "claim_already_pending" }));
    // No "verified by email domain" notice for an unverified purchaser.
    expect(second.notices.some((n) => n.kind === "admin_problem")).toBe(false);
  });

  it("removes a pending claimant's team only when a verified claim replaces theirs", () => {
    const verified = planCheckoutCompleted(
      checkoutInput({ ref: "example-co", email: "hr@example.com", claimed: employer({ claimPending: true, claimRequestedEmail: "attacker@gmail.com" }) }),
    );
    expect(verified.removeOtherMembers).toBe(true);
    expect(verified.employerPatch).toMatchObject({ status: "member", claim_pending: false });
    const notice = verified.notices.find((n) => n.kind === "admin_problem");
    expect(notice && "details" in notice ? notice.details.join(" ") : "").toContain("hr@example.com verified by email domain");
  });

  it("sends a purchase for a listing that already has a member, or a hidden one, to hand review with no access", () => {
    const member = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "x@other.example", claimed: employer({ status: "member" }) }));
    expect(member.employerPatch).toBeNull();
    expect(member.owner).toEqual({ role: "owner", accepted: false });
    expect(member.notices).toContainEqual(expect.objectContaining({ kind: "admin_claim_review", reason: "listing_has_member" }));

    const hidden = planCheckoutCompleted(checkoutInput({ ref: "example-co", email: "hr@example.com", claimed: employer({ status: "hidden" }) }));
    expect(hidden.employerPatch).toBeNull();
    expect(hidden.owner?.accepted).toBe(false);
    expect(hidden.notices).toContainEqual(expect.objectContaining({ kind: "admin_claim_review", reason: "listing_hidden" }));
  });

  it("makes a new listing when the claimed listing is gone, and says so to admin", () => {
    const plan = planCheckoutCompleted(checkoutInput({ ref: "vanished-co", organization: null, claimed: null }));
    expect(plan.createEmployer?.name).toBe("New employer (example.com)");
    expect(plan.notices).toContainEqual(expect.objectContaining({ kind: "admin_problem" }));
  });

  it("only refreshes the membership when it was already written (replay after a partial run)", () => {
    const plan = planCheckoutCompleted(checkoutInput({ existingMembership: membership({ employerId: "emp-9" }) }));
    expect(plan).toMatchObject({ action: "apply", employer: { id: "emp-9" }, createEmployer: null, owner: null, placements: [], notices: [] });
    expect(plan.membership?.stripe_subscription_id).toBe("sub_test_1");
  });
});

function subInput(over: Partial<SubscriptionPlanInput> = {}): SubscriptionPlanInput {
  return {
    event: { id: "evt_test_2", type: "customer.subscription.updated" },
    kind: "updated",
    subscription: monthlySub(),
    previousItemIds: [],
    membership: membership(),
    employer: employer({ status: "member" }),
    placements: [],
    prices: TEST_PRICES,
    now: NOW,
    ...over,
  };
}

const placement = (over: Partial<PlacementSnapshot> = {}): PlacementSnapshot => ({ id: "fp-1", employerId: "emp-1", stripeSubscriptionItemId: "si_feat", status: "active", ...over });

const withFeature = (status: Parameters<typeof subscription>[0]["status"] = "active") =>
  subscription({
    id: "sub_test_1",
    customer: "cus_test_1",
    status,
    items: [
      { id: "si_tier", priceId: TEST_PRICES.tiers.monthly!, start: T, end: T + 365 * DAY },
      { id: "si_feat", priceId: TEST_PRICES.featured.monthly!, start: T, end: T + 30 * DAY },
    ],
  });

describe("planSubscriptionChange", () => {
  it("ignores a subscription with no membership", () => {
    expect(planSubscriptionChange(subInput({ membership: null })).action).toBe("ignore");
  });

  it("sets past_due on a failed payment and queues the email", () => {
    const plan = planSubscriptionChange(subInput({ kind: "payment_failed" }));
    expect(plan.membership?.status).toBe("past_due");
    expect(plan.membership?.grace_until).toBe(iso(T - DAY + 14 * DAY));
    expect(plan.notices).toEqual([{ kind: "payment_failed", employerName: "Example Co", graceUntil: iso(T - DAY + 14 * DAY) }]);
  });

  it("cancels on deleted and ends the subscription's placements", () => {
    const plan = planSubscriptionChange(subInput({ kind: "deleted", subscription: withFeature("canceled"), placements: [placement()] }));
    expect(plan.membership?.status).toBe("canceled");
    expect(plan.placements).toEqual([{ kind: "update", placementId: "fp-1", status: "ended", endsAt: NOW.toISOString() }]);
  });

  it("keeps lapsed against a late canceled event", () => {
    expect(planSubscriptionChange(subInput({ kind: "deleted", subscription: monthlySub({ status: "canceled" }), membership: membership({ status: "lapsed" }) })).membership?.status).toBe("lapsed");
  });

  it("brings a lapsed employer back to member when the subscription is active again", () => {
    const plan = planSubscriptionChange(
      subInput({ membership: membership({ status: "lapsed" }), employer: employer({ status: "lapsed" }), subscription: withFeature(), placements: [placement({ status: "ended" })] }),
    );
    expect(plan.membership?.status).toBe("active");
    expect(plan.employerPatch).toEqual({ status: "member" });
    expect(plan.placements).toEqual([{ kind: "update", placementId: "fp-1", status: "active", endsAt: null }]);
  });

  it("never un-pauses a placement, and reactivates an ended one as paused while a claim is pending", () => {
    expect(planSubscriptionChange(subInput({ subscription: withFeature(), placements: [placement({ status: "paused" })] })).placements).toEqual([]);
    const pending = planSubscriptionChange(
      subInput({ subscription: withFeature(), employer: employer({ claimPending: true }), placements: [placement({ status: "ended" })] }),
    );
    expect(pending.placements).toEqual([{ kind: "update", placementId: "fp-1", status: "paused", endsAt: null }]);
    expect(pending.employerPatch).toBeNull();
  });

  it("ends the placement of a featured item that was removed", () => {
    const plan = planSubscriptionChange(subInput({ previousItemIds: ["si_tier", "si_feat"], placements: [placement()] }));
    expect(plan.placements).toEqual([{ kind: "update", placementId: "fp-1", status: "ended", endsAt: NOW.toISOString() }]);
  });

  it("follows a tier change made in the Customer Portal", () => {
    const sub = subscription({ id: "sub_test_1", customer: "c", status: "active", items: [{ id: "si_tier", priceId: TEST_PRICES.tiers.weekly!, start: T, end: T + 365 * DAY }] });
    expect(planSubscriptionChange(subInput({ subscription: sub })).membership?.tier).toBe("weekly");
  });
});

describe("planBillingCron", () => {
  const past = iso(T - DAY);
  const employers = new Map([["emp-1", employer({ status: "member" })]]);

  it("lapses a membership past grace, the employer and its Stripe-billed placements", () => {
    const candidate = membership({ status: "canceled", graceUntil: past });
    const plan = planBillingCron({
      now: NOW,
      lapseCandidates: [candidate],
      renewalCandidates: [],
      employers,
      memberships: [candidate],
      placements: [placement(), placement({ id: "fp-admin", stripeSubscriptionItemId: null }), placement({ id: "fp-old", status: "ended" })],
    });
    expect(plan.lapse).toEqual([
      { membershipId: "mem-1", employerId: "emp-1", employerName: "Example Co", employerSlug: "example-co", lapseEmployer: true, endPlacementIds: ["fp-1"] },
    ]);
  });

  it("leaves the employer and placements alone when another membership is live", () => {
    const old = membership({ status: "canceled", graceUntil: past });
    const current = membership({ id: "mem-2", stripeSubscriptionId: "sub_test_2", status: "active" });
    const plan = planBillingCron({ now: NOW, lapseCandidates: [old], renewalCandidates: [], employers, memberships: [old, current], placements: [placement()] });
    expect(plan.lapse[0]).toMatchObject({ lapseEmployer: false, endPlacementIds: [] });
  });

  it("does not lapse inside grace or touch a hidden employer's status", () => {
    const inGrace = membership({ status: "past_due", graceUntil: iso(T + DAY) });
    expect(planBillingCron({ now: NOW, lapseCandidates: [inGrace], renewalCandidates: [], employers, memberships: [inGrace], placements: [] }).lapse).toEqual([]);
    const hidden = new Map([["emp-1", employer({ status: "hidden" })]]);
    const gone = membership({ status: "canceled", graceUntil: past });
    expect(planBillingCron({ now: NOW, lapseCandidates: [gone], renewalCandidates: [], employers: hidden, memberships: [gone], placements: [] }).lapse[0]?.lapseEmployer).toBe(false);
  });

  it("reminds within 14 days of the period end, once per period, and says when it ends instead", () => {
    const renewing = membership({ currentPeriodEnd: iso(T + 10 * DAY) });
    const ending = membership({ id: "mem-3", currentPeriodEnd: iso(T + 5 * DAY), cancelAt: iso(T + 5 * DAY) });
    const far = membership({ id: "mem-4", currentPeriodEnd: iso(T + 40 * DAY) });
    const seeded = membership({ id: "mem-5", stripeSubscriptionId: null, currentPeriodEnd: iso(T + 3 * DAY) });
    const plan = planBillingCron({ now: NOW, lapseCandidates: [], renewalCandidates: [renewing, ending, far, seeded], employers, memberships: [], placements: [] });
    expect(plan.reminders.map((r) => [r.membershipId, r.ending])).toEqual([
      ["mem-1", false],
      ["mem-3", true],
    ]);
    expect(plan.reminders[0]?.key).toBe(reminderKey("mem-1", iso(T + 10 * DAY)));
  });
});

describe("renewPath", () => {
  it("renews the lapsed listing itself, so checkout attaches instead of making a second listing", () => {
    expect(renewPath("example-co")).toBe("/join?employer=example-co#tiers");
    expect(renewPath(null)).toBe("/join#tiers");
  });
});

describe("isAuthorizedCron", () => {
  const secret = "test-cron-secret-0123456789";
  it("accepts only the exact bearer token", () => {
    expect(isAuthorizedCron(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedCron(null, secret)).toBe(false);
    expect(isAuthorizedCron(secret, secret)).toBe(false);
    expect(isAuthorizedCron(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedCron(`Bearer ${secret.replace("0", "1")}`, secret)).toBe(false);
    expect(isAuthorizedCron("Bearer ", undefined)).toBe(false);
  });
});

describe("handleStripeWebhook failure handling", () => {
  it("answers 500 and releases the event when applying the plan fails, so Stripe retries", async () => {
    const release = vi.fn(async () => undefined);
    const store = {
      claimEvent: vi.fn(async () => "claimed" as const),
      finishEvent: vi.fn(async () => undefined),
      releaseEvent: release,
      getMembershipBySubscription: vi.fn(async () => membership()),
      getEmployersByIds: vi.fn(async () => [employer({ status: "member" })]),
      getPlacementsForEmployers: vi.fn(async () => []),
      upsertMembership: vi.fn(async () => {
        throw new Error("database is down");
      }),
    } as unknown as BillingStore;
    const deps = {
      store,
      auth: { prepareSignIn: vi.fn() },
      mail: { send: vi.fn(), notifyAdmin: vi.fn() },
      stripe: { retrieveSubscription: async () => monthlySub() },
      prices: TEST_PRICES,
      siteUrl: "https://vccareer.test",
    } as unknown as BillingDeps;
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await handleStripeWebhook(
      { rawBody: "{}", signature: "t=1,v1=x", webhookSecret: "whsec_test", verify: () => event("evt_test_fail", "customer.subscription.updated", monthlySub()) },
      () => deps,
    );
    error.mockRestore();
    expect(res).toEqual({ status: 500, body: { error: "processing failed" } });
    expect(release).toHaveBeenCalledWith("evt_test_fail");
    expect(store.finishEvent).not.toHaveBeenCalled();
  });
});
