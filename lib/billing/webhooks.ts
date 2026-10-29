import type Stripe from "stripe";
import { authCallbackUrl } from "@/lib/auth/config";
import { slugify } from "@/lib/data/sweep";
import type { EmployerStatus } from "@/lib/data/types";
import type { EmailMessage, SendResult } from "@/lib/email/send";
import {
  billingProblemAdminEmail,
  claimReviewAdminEmail,
  lapsedEmail,
  paymentFailedEmail,
  renewalReminderEmail,
  welcomeOwnerEmail,
  type AdminClaimReason,
  type WelcomeClaimState,
} from "@/lib/email/templates/billing";
import { NEW_EMPLOYER_REF, ORGANIZATION_FIELD_KEY } from "./checkout";
import { checkClaimDomain, employerDomainFromPurchaser } from "./claims";
import type { PriceIdConfig } from "./prices";
import type { MembershipStatus } from "./quotas";
import { isTier, tierInfo, type Tier } from "./tiers";

/**
 * Stripe webhooks and the daily lapse job (SPEC 10.2 steps 3 and 5).
 *
 * Two layers:
 * 1. Planners (pure): an event plus a snapshot of the rows it touches becomes a BillingPlan, a list
 *    of mutations and emails. Unit-tested with fixtures in lib/billing/__fixtures__.
 * 2. Runners (processStripeEvent, handleStripeWebhook, runBillingCron): read the snapshot, call
 *    the planner, apply the plan through an injected BillingStore (service role; implemented with
 *    supabase-js in lib/data/memberships.ts) and send the plan's emails. Executed against PGlite
 *    with the real migrations in supabase/tests/phase5-billing.test.ts.
 *
 * Idempotency: every event id goes into stripe_events first; a replay of a processed event is a
 * 200 no-op. Every mutation is also an upsert or a guarded update, so re-running a plan after a
 * partial failure converges.
 *
 * Nothing here imports server-only modules, so tests need no mocks.
 */

/** grace_until = paid-through date + 14 days (SPEC 7, 10.2 step 5). */
export const GRACE_DAYS = 14;
/** The renewal reminder goes out this many days before the period ends (SPEC 10.2 step 5). */
export const REMINDER_DAYS = 14;
/** A claimed-but-unfinished event older than this is treated as abandoned and processed again. */
export const EVENT_LEASE_MS = 10 * 60 * 1000;

const DAY_MS = 86_400_000;

/** Note on a featured placement held until admin approves the claim. */
export const HELD_PLACEMENT_NOTE = "Held until the listing claim is approved";

// ---------------------------------------------------------------------------------------------
// Snapshots: the rows a planner reads
// ---------------------------------------------------------------------------------------------

export type FeaturedStatus = "active" | "paused" | "ended";

export interface EmployerSnapshot {
  id: string;
  slug: string;
  name: string;
  status: EmployerStatus;
  published: boolean;
  claimedAt: string | null;
  claimPending: boolean;
  /** The address of the claim waiting for approval, when there is one. */
  claimRequestedEmail?: string | null;
  emailDomain: string | null;
}

export interface MembershipSnapshot {
  id: string;
  employerId: string;
  tier: Tier;
  status: MembershipStatus;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  graceUntil: string | null;
}

export interface PlacementSnapshot {
  id: string;
  employerId: string;
  stripeSubscriptionItemId: string | null;
  status: FeaturedStatus;
}

export interface EmployerUserSnapshot {
  role: "owner" | "editor";
  acceptedAt: string | null;
}

// ---------------------------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------------------------

/** Which employer a step applies to: an existing row, or the one this plan creates. */
export type EmployerRef = { id: string } | { created: true };

export interface NewEmployer {
  name: string;
  /** The executor appends -2, -3... when the slug is taken. */
  slugBase: string;
  emailDomain: string | null;
  status: "member";
  published: false;
  claimedAt: string;
}

export interface EmployerPatch {
  status?: EmployerStatus;
  claimed_at?: string | null;
  claim_pending?: boolean;
  claim_requested_email?: string | null;
}

/** A memberships row as the webhook writes it (upsert on stripe_subscription_id). */
export interface MembershipWrite {
  tier: Tier;
  status: MembershipStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at: string | null;
  grace_until: string | null;
}

export type PlacementOp =
  | { kind: "create"; itemId: string; status: "active" | "paused"; startsAt: string; notes: string | null }
  | { kind: "update"; placementId: string; status: FeaturedStatus; endsAt: string | null };

/** An employer_users row for the purchaser (checkout only). */
export interface OwnerLink {
  role: "owner";
  /** Accepted now (can sign in and manage the listing), or pending admin review. */
  accepted: boolean;
}

export type Notice =
  | { kind: "welcome"; to: string; employerName: string; tier: Tier; claim: WelcomeClaimState }
  | {
      kind: "admin_claim_review";
      employerName: string;
      employerSlug: string;
      requestedEmail: string;
      employerDomain: string | null;
      reason: AdminClaimReason;
      tier: Tier;
    }
  | { kind: "admin_problem"; title: string; details: string[] }
  | { kind: "payment_failed"; employerName: string; graceUntil: string | null };

export interface BillingPlan {
  event: { id: string; type: string };
  action: "apply" | "ignore";
  /** One line for logs and the webhook response. */
  reason: string;
  /** Checkout only: make sure a Supabase user exists for this email and mail them a sign-in link. */
  purchaserEmail: string | null;
  createEmployer: NewEmployer | null;
  employer: EmployerRef | null;
  employerPatch: EmployerPatch | null;
  owner: OwnerLink | null;
  /**
   * Checkout only: a verified claim replaced an unverified one, so every other employer_users row
   * on the listing (the earlier claimant and anyone they invited) is removed before the purchaser
   * is linked. Admin can add people back.
   */
  removeOtherMembers: boolean;
  placements: PlacementOp[];
  /** Applied last, so an existing membership row means the rest of a checkout plan already ran. */
  membership: MembershipWrite | null;
  notices: Notice[];
}

function emptyPlan(event: { id: string; type: string }, action: "apply" | "ignore", reason: string): BillingPlan {
  return {
    event: { id: event.id, type: event.type },
    action,
    reason,
    purchaserEmail: null,
    createEmployer: null,
    employer: null,
    employerPatch: null,
    owner: null,
    removeOtherMembers: false,
    placements: [],
    membership: null,
    notices: [],
  };
}

// ---------------------------------------------------------------------------------------------
// Stripe helpers (pure)
// ---------------------------------------------------------------------------------------------

type Expandable = string | { id: string } | null | undefined;

export function idOf(value: Expandable): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export function isoFromUnix(seconds: number | null | undefined): string | null {
  return typeof seconds === "number" && Number.isFinite(seconds) ? new Date(seconds * 1000).toISOString() : null;
}

function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}

type SubscriptionItem = Stripe.SubscriptionItem;

export interface ClassifiedItems {
  /** The membership item (its period is the membership's period). */
  tierItem: SubscriptionItem | null;
  tier: Tier | null;
  /** Featured placement add-on items. */
  featuredItems: SubscriptionItem[];
}

function priceMetadata(item: SubscriptionItem): Record<string, string> {
  return (item.price?.metadata ?? {}) as Record<string, string>;
}

/**
 * Splits a subscription's items into the tier item and featured add-on items. An item is featured
 * when its Price id is a STRIPE_PRICE_FEATURED_* id or its Price metadata says kind=featured; the
 * tier comes from the STRIPE_PRICE_* id, then Price metadata `tier`, then subscription metadata.
 */
export function classifyItems(subscription: Pick<Stripe.Subscription, "items" | "metadata">, prices: PriceIdConfig): ClassifiedItems {
  const featuredIds = new Set([prices.featured.monthly, prices.featured.yearly].filter((id): id is string => Boolean(id)));
  const tierById = new Map<string, Tier>();
  for (const [tier, id] of Object.entries(prices.tiers) as [Tier, string | null][]) if (id) tierById.set(id, tier);

  let tierItem: SubscriptionItem | null = null;
  let tier: Tier | null = null;
  const featuredItems: SubscriptionItem[] = [];
  for (const item of subscription.items?.data ?? []) {
    const priceId = item.price?.id ?? "";
    const meta = priceMetadata(item);
    if (featuredIds.has(priceId) || meta.kind === "featured") {
      featuredItems.push(item);
      continue;
    }
    const itemTier = tierById.get(priceId) ?? (isTier(meta.tier) ? meta.tier : null);
    if (!tierItem || (itemTier && !tier)) {
      tierItem = item;
      tier = itemTier;
    }
  }
  const metaTier = subscription.metadata?.tier;
  if (!tier && isTier(metaTier)) tier = metaTier;
  return { tierItem, tier, featuredItems };
}

/** Stripe subscription status -> memberships.status. Our enum has no unpaid or incomplete. */
export function mapStripeStatus(status: Stripe.Subscription.Status): MembershipStatus {
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "paused":
    default:
      return "past_due";
  }
}

/** Lapsed is ours (set by the lapse job), so a later canceled or past_due from Stripe keeps it. */
export function nextMembershipStatus(stripe: MembershipStatus, stored: MembershipStatus | null): MembershipStatus {
  if (stored === "lapsed" && (stripe === "canceled" || stripe === "past_due")) return "lapsed";
  return stripe;
}

/** A membership that still shows the listing and posts: live status, or not lapsed and inside grace. */
export function membershipIsLive(m: Pick<MembershipSnapshot, "status" | "graceUntil">, now: Date): boolean {
  if (m.status === "active" || m.status === "trialing") return true;
  if (m.status === "lapsed") return false;
  return m.graceUntil !== null && now.getTime() <= new Date(m.graceUntil).getTime();
}

/**
 * The end of the last period that was paid for. Normally the current period's end. When the
 * current period's invoice is unpaid (past_due, unpaid, incomplete) or Stripe canceled for
 * non-payment, it is the current period's start: Stripe has already moved the period forward, and
 * grace must run from what was paid, not from a year out. A subscription canceled on request ends
 * at ended_at (or the period end, whichever is first). [CONFIRM: grace runs from the paid-through
 * date; SPEC 7 says "period end + 14 days"]
 */
export function paidThrough(
  sub: Pick<Stripe.Subscription, "ended_at" | "cancellation_details">,
  effectiveStatus: MembershipStatus,
  periodStart: string | null,
  periodEnd: string | null,
): string | null {
  if (effectiveStatus === "past_due") return periodStart ?? periodEnd;
  if (effectiveStatus === "canceled" || effectiveStatus === "lapsed") {
    const reason = sub.cancellation_details?.reason;
    if (reason === "payment_failed" || reason === "payment_disputed") return periodStart ?? periodEnd;
    const ended = isoFromUnix(sub.ended_at);
    if (ended && periodEnd) return new Date(ended) < new Date(periodEnd) ? ended : periodEnd;
    return ended ?? periodEnd;
  }
  return periodEnd;
}

/** The memberships row for a subscription. */
export function membershipFromSubscription(
  sub: Stripe.Subscription,
  items: ClassifiedItems,
  tier: Tier,
  status: MembershipStatus,
): MembershipWrite {
  const item = items.tierItem ?? sub.items?.data?.[0] ?? null;
  const periodStart = isoFromUnix(item?.current_period_start);
  const periodEnd = isoFromUnix(item?.current_period_end);
  const through = paidThrough(sub, status, periodStart, periodEnd);
  const cancelAt =
    isoFromUnix(sub.cancel_at) ??
    (sub.cancel_at_period_end ? periodEnd : null) ??
    (status === "canceled" || status === "lapsed" ? (isoFromUnix(sub.ended_at) ?? isoFromUnix(sub.canceled_at)) : null);
  return {
    tier,
    status,
    stripe_customer_id: idOf(sub.customer as Expandable),
    stripe_subscription_id: sub.id,
    current_period_start: periodStart,
    current_period_end: periodEnd,
    cancel_at: cancelAt,
    grace_until: through ? addDays(through, GRACE_DAYS) : null,
  };
}

/** The organization name a new employer typed into Checkout, or a fallback from the customer. */
export function organizationName(session: Pick<Stripe.Checkout.Session, "custom_fields" | "customer_details">): string | null {
  const field = (session.custom_fields ?? []).find((f) => f.key === ORGANIZATION_FIELD_KEY);
  const typed = field?.text?.value?.trim();
  if (typed) return typed.slice(0, 120);
  const business = session.customer_details?.business_name?.trim();
  if (business) return business.slice(0, 120);
  return null;
}

/** Placement ops for a subscription's featured items. Never overrides a pause (admin or claim hold). */
export function placementOps(input: {
  featuredItems: readonly SubscriptionItem[];
  previousItemIds: readonly string[];
  placements: readonly PlacementSnapshot[];
  /** Hold new and reactivated placements as paused (claim pending or listing hidden). */
  held: boolean;
  /** The subscription is canceled or lapsed: end its placements. */
  ending: boolean;
  now: string;
}): PlacementOp[] {
  const byItem = new Map(input.placements.filter((p) => p.stripeSubscriptionItemId).map((p) => [p.stripeSubscriptionItemId!, p]));
  const currentIds = new Set(input.featuredItems.map((i) => i.id));
  const ops: PlacementOp[] = [];
  for (const item of input.featuredItems) {
    const existing = byItem.get(item.id);
    if (input.ending) {
      if (existing && existing.status !== "ended") ops.push({ kind: "update", placementId: existing.id, status: "ended", endsAt: input.now });
      continue;
    }
    if (!existing) {
      ops.push({
        kind: "create",
        itemId: item.id,
        status: input.held ? "paused" : "active",
        startsAt: input.now,
        notes: input.held ? HELD_PLACEMENT_NOTE : null,
      });
    } else if (existing.status === "ended") {
      ops.push({ kind: "update", placementId: existing.id, status: input.held ? "paused" : "active", endsAt: null });
    }
  }
  // Featured item removed from the subscription: its placement ends.
  for (const itemId of input.previousItemIds) {
    if (currentIds.has(itemId)) continue;
    const existing = byItem.get(itemId);
    if (existing && existing.status !== "ended") ops.push({ kind: "update", placementId: existing.id, status: "ended", endsAt: input.now });
  }
  return ops;
}

// ---------------------------------------------------------------------------------------------
// Planner: checkout.session.completed
// ---------------------------------------------------------------------------------------------

export interface CheckoutPlanInput {
  event: { id: string; type: string };
  session: Stripe.Checkout.Session;
  /** The session's subscription, fetched fresh from Stripe. */
  subscription: Stripe.Subscription | null;
  /** The listing named by client_reference_id, when it is not "new". */
  claimed: EmployerSnapshot | null;
  /** A membership already written for this subscription (a replay after a partial run). */
  existingMembership: MembershipSnapshot | null;
  /** The purchaser's employer_users row on the claimed listing, if any. */
  purchaserLink: EmployerUserSnapshot | null;
  /** Featured placements of the claimed listing. */
  placements: PlacementSnapshot[];
  prices: PriceIdConfig;
  now: Date;
}

export function purchaserEmailOf(session: Pick<Stripe.Checkout.Session, "customer_details" | "customer_email">): string | null {
  const email = (session.customer_details?.email ?? session.customer_email ?? "").trim().toLowerCase();
  return email || null;
}

export function employerRefOf(session: Pick<Stripe.Checkout.Session, "client_reference_id" | "metadata">): string {
  return (session.client_reference_id ?? session.metadata?.employer_slug ?? NEW_EMPLOYER_REF).trim().toLowerCase() || NEW_EMPLOYER_REF;
}

export function planCheckoutCompleted(input: CheckoutPlanInput): BillingPlan {
  const { event, session, subscription, now } = input;
  const nowIso = now.toISOString();
  if (session.mode !== "subscription" || !subscription) return emptyPlan(event, "ignore", "not a subscription checkout");

  const email = purchaserEmailOf(session);
  const items = classifyItems(subscription, input.prices);
  const metaTier = session.metadata?.tier;
  const tier = items.tier ?? (isTier(metaTier) ? metaTier : null);
  const ref = employerRefOf(session);

  if (session.payment_status === "unpaid") {
    // Checkout is cards only (checkout.ts), so this means a delayed payment method slipped in.
    // Nothing is granted before the money arrives; admin sorts it out by hand.
    const plan = emptyPlan(event, "ignore", "checkout completed unpaid");
    plan.notices.push({
      kind: "admin_problem",
      title: "a checkout completed without payment",
      details: [
        `Stripe event ${event.id}, Checkout Session ${session.id}, subscription ${subscription.id}.`,
        `Purchaser: ${email ?? "no email"}. Listing: ${ref}.`,
        "No membership was recorded. Once the payment clears in Stripe, set the membership up by hand or ask them to check out again.",
      ],
    });
    return plan;
  }

  if (!email || !tier) {
    const plan = emptyPlan(event, "ignore", !email ? "checkout has no customer email" : "checkout tier not recognized");
    plan.notices.push({
      kind: "admin_problem",
      title: "a checkout could not be applied",
      details: [
        `Stripe event ${event.id}, Checkout Session ${session.id}, subscription ${subscription.id}.`,
        !email ? "The session has no customer email." : "No item's Price matches a STRIPE_PRICE_* id or carries tier metadata.",
        `Listing: ${ref}.`,
      ],
    });
    return plan;
  }

  const stored = input.existingMembership;
  const status = nextMembershipStatus(mapStripeStatus(subscription.status), stored?.status ?? null);
  const membership = membershipFromSubscription(subscription, items, tier, status);

  // A replay after the membership was written: everything before it in the plan already ran.
  if (stored) {
    const plan = emptyPlan(event, "apply", "membership already recorded; refreshed");
    plan.employer = { id: stored.employerId };
    plan.membership = membership;
    return plan;
  }

  const plan = emptyPlan(event, "apply", "");
  plan.purchaserEmail = email;
  plan.membership = membership;
  const ending = status === "canceled" || status === "lapsed";

  const claimed = ref !== NEW_EMPLOYER_REF ? input.claimed : null;
  if (claimed) {
    const domain = checkClaimDomain(email, claimed.emailDomain);
    // An accepted row counts only on a listing whose claim is settled: the owner row an unverified
    // claimant got while their claim waits must never approve a second purchase of the same claim.
    const alreadyManages = Boolean(input.purchaserLink?.acceptedAt) && !claimed.claimPending;
    let claim: WelcomeClaimState;
    let adminReason: AdminClaimReason | null = null;
    if (claimed.status === "hidden") {
      claim = "review";
      adminReason = "listing_hidden";
    } else if (domain.match || alreadyManages) {
      claim = "attached";
    } else if (claimed.status === "member") {
      claim = "review";
      adminReason = "listing_has_member";
    } else if (claimed.claimPending) {
      // Another unverified claim (or this purchaser's own earlier one) is already waiting: admin
      // decides, and this purchase grants nothing until then.
      claim = "review";
      adminReason = "claim_already_pending";
    } else {
      claim = "pending";
      adminReason = "domain_mismatch";
    }

    plan.employer = { id: claimed.id };
    if (claim === "attached") {
      plan.employerPatch = {
        status: "member",
        claimed_at: claimed.claimedAt ?? nowIso,
        claim_pending: false,
        claim_requested_email: null,
      };
    } else if (claim === "pending") {
      plan.employerPatch = { claim_pending: true, claim_requested_email: email };
    }
    // An accepted owner can sign in right away (a pending claimant can draft news but not change the
    // listing, 20261028000200_claim_guard.sql); a hand review grants nothing until admin approves.
    plan.owner = { role: "owner", accepted: claim === "attached" || claim === "pending" };
    plan.placements = placementOps({
      featuredItems: items.featuredItems,
      previousItemIds: [],
      placements: input.placements,
      held: claim !== "attached",
      ending,
      now: nowIso,
    });
    plan.notices.push({ kind: "welcome", to: email, employerName: claimed.name, tier, claim });
    if (claim === "attached" && claimed.claimPending && domain.match) {
      // Someone else's unverified claim was waiting with an accepted owner row. Once claim_pending
      // clears that row would grant full access to the verified listing, so it goes.
      plan.removeOtherMembers = true;
      plan.notices.push({
        kind: "admin_problem",
        title: `verified claim for ${claimed.name} replaced a pending one`,
        details: [
          `${email} verified by email domain and now owns ${claimed.slug}.`,
          `Another claim (${claimed.claimRequestedEmail ?? "address not on file"}) was waiting for approval. We removed that claimant and anyone they invited from the listing's team. Their membership is still billed: refund or cancel it in Stripe if it should not stand.`,
        ],
      });
    }
    if (adminReason) {
      plan.notices.push({
        kind: "admin_claim_review",
        employerName: claimed.name,
        employerSlug: claimed.slug,
        requestedEmail: email,
        employerDomain: domain.employerDomain,
        reason: adminReason,
        tier,
      });
    }
    plan.reason = `checkout for ${claimed.slug}: claim ${claim}`;
    return plan;
  }

  // A new employer: an unpublished listing with the name typed at checkout.
  const typedName = organizationName(session);
  const name = typedName ?? `New employer (${email.split("@")[1] ?? "unknown"})`;
  plan.createEmployer = {
    name,
    slugBase: slugify(name).slice(0, 60).replace(/-+$/, "") || "employer",
    emailDomain: employerDomainFromPurchaser(email),
    status: "member",
    published: false,
    claimedAt: nowIso,
  };
  plan.employer = { created: true };
  plan.owner = { role: "owner", accepted: true };
  plan.placements = placementOps({
    featuredItems: items.featuredItems,
    previousItemIds: [],
    placements: [],
    held: false,
    ending,
    now: nowIso,
  });
  plan.notices.push({ kind: "welcome", to: email, employerName: name, tier, claim: "new" });
  if (ref !== NEW_EMPLOYER_REF || !typedName) {
    plan.notices.push({
      kind: "admin_problem",
      title: `new listing ${name}`,
      details: [
        ref !== NEW_EMPLOYER_REF
          ? `Checkout named the listing "${ref}", which no longer exists, so a new unpublished listing was made.`
          : "Checkout had no organization name, so the listing has a placeholder name.",
        `Purchaser: ${email}. Subscription ${subscription.id}.`,
      ],
    });
  }
  plan.reason = `checkout for a new employer`;
  return plan;
}

// ---------------------------------------------------------------------------------------------
// Planner: customer.subscription.updated / .deleted, invoice.payment_failed
// ---------------------------------------------------------------------------------------------

export type SubscriptionEventKind = "updated" | "deleted" | "payment_failed";

export interface SubscriptionPlanInput {
  event: { id: string; type: string };
  kind: SubscriptionEventKind;
  /** The subscription, fetched fresh from Stripe (falls back to the event payload). */
  subscription: Stripe.Subscription;
  /** Item ids from the event's previous_attributes (updated only), to spot a removed add-on. */
  previousItemIds: string[];
  membership: MembershipSnapshot | null;
  employer: EmployerSnapshot | null;
  placements: PlacementSnapshot[];
  prices: PriceIdConfig;
  now: Date;
}

export function previousItemIdsOf(event: Pick<Stripe.Event, "data">): string[] {
  const previous = (event.data as { previous_attributes?: { items?: { data?: { id?: string }[] } } }).previous_attributes;
  return (previous?.items?.data ?? []).map((i) => i.id).filter((id): id is string => typeof id === "string");
}

export function planSubscriptionChange(input: SubscriptionPlanInput): BillingPlan {
  const { event, subscription, membership, employer, now } = input;
  const nowIso = now.toISOString();
  if (!membership) return emptyPlan(event, "ignore", `no membership for subscription ${subscription.id}`);

  const items = classifyItems(subscription, input.prices);
  const tier = items.tier ?? membership.tier;
  let status = nextMembershipStatus(mapStripeStatus(subscription.status), membership.status);
  if (input.kind === "deleted" && status !== "lapsed") status = "canceled";
  if (input.kind === "payment_failed" && (status === "active" || status === "trialing")) status = "past_due";

  const plan = emptyPlan(event, "apply", `subscription ${subscription.id}: ${membership.status} -> ${status}`);
  plan.employer = { id: membership.employerId };
  plan.membership = membershipFromSubscription(subscription, items, tier, status);

  const live = status === "active" || status === "trialing" || status === "past_due";
  if (employer && live && employer.status === "lapsed" && !employer.claimPending) {
    plan.employerPatch = { status: "member" };
  }
  const held = employer ? employer.claimPending || employer.status === "hidden" : false;
  plan.placements = placementOps({
    featuredItems: items.featuredItems,
    previousItemIds: input.previousItemIds,
    placements: input.placements,
    held,
    ending: status === "canceled" || status === "lapsed",
    now: nowIso,
  });
  if (input.kind === "payment_failed") {
    plan.notices.push({ kind: "payment_failed", employerName: employer?.name ?? "your listing", graceUntil: plan.membership.grace_until });
  }
  return plan;
}

// ---------------------------------------------------------------------------------------------
// Planner: the daily lapse job
// ---------------------------------------------------------------------------------------------

export interface LapseStep {
  membershipId: string;
  employerId: string;
  employerName: string;
  /** For the renewal link: /join?employer=<slug> renews this listing instead of making a new one. */
  employerSlug: string | null;
  /** Set the employer to lapsed (listing shows as basic). False when another membership is live. */
  lapseEmployer: boolean;
  /** Stripe-billed placements to end. Admin-made placements (no subscription item) are left alone. */
  endPlacementIds: string[];
}

export interface ReminderStep {
  membershipId: string;
  employerId: string;
  employerName: string;
  tier: Tier;
  /** Ledger key: one reminder per membership per period end. */
  key: string;
  date: string;
  ending: boolean;
}

export interface CronPlan {
  lapse: LapseStep[];
  reminders: ReminderStep[];
}

export interface CronPlanInput {
  now: Date;
  /** canceled or past_due memberships whose grace_until has passed. */
  lapseCandidates: MembershipSnapshot[];
  /** active or trialing memberships whose period ends within REMINDER_DAYS. */
  renewalCandidates: MembershipSnapshot[];
  employers: ReadonlyMap<string, EmployerSnapshot>;
  /** Every membership of the employers above. */
  memberships: readonly MembershipSnapshot[];
  /** Every placement of the lapse candidates' employers. */
  placements: readonly PlacementSnapshot[];
}

export function reminderKey(membershipId: string, date: string): string {
  return `notice:renewal_reminder:${membershipId}:${new Date(date).toISOString()}`;
}

export function planBillingCron(input: CronPlanInput): CronPlan {
  const { now } = input;
  const lapse: LapseStep[] = [];
  const lapsingIds = new Set(input.lapseCandidates.map((m) => m.id));
  for (const m of input.lapseCandidates) {
    if (m.status !== "canceled" && m.status !== "past_due") continue;
    if (!m.graceUntil || new Date(m.graceUntil).getTime() >= now.getTime()) continue;
    const employer = input.employers.get(m.employerId);
    const otherLive = input.memberships.some((o) => o.employerId === m.employerId && !lapsingIds.has(o.id) && membershipIsLive(o, now));
    lapse.push({
      membershipId: m.id,
      employerId: m.employerId,
      employerName: employer?.name ?? "your listing",
      employerSlug: employer?.slug ?? null,
      lapseEmployer: !otherLive && employer?.status === "member",
      endPlacementIds: otherLive
        ? []
        : input.placements
            .filter((p) => p.employerId === m.employerId && p.stripeSubscriptionItemId && p.status !== "ended")
            .map((p) => p.id),
    });
  }

  const reminders: ReminderStep[] = [];
  const horizon = now.getTime() + REMINDER_DAYS * DAY_MS;
  for (const m of input.renewalCandidates) {
    if (m.status !== "active" && m.status !== "trialing") continue;
    if (!m.stripeSubscriptionId || !m.currentPeriodEnd) continue;
    const periodEnd = new Date(m.currentPeriodEnd).getTime();
    const cancelAt = m.cancelAt ? new Date(m.cancelAt).getTime() : null;
    const ending = cancelAt !== null && cancelAt <= periodEnd;
    const date = ending ? cancelAt! : periodEnd;
    if (date <= now.getTime() || date > horizon) continue;
    const iso = new Date(date).toISOString();
    reminders.push({
      membershipId: m.id,
      employerId: m.employerId,
      employerName: input.employers.get(m.employerId)?.name ?? "your listing",
      tier: m.tier,
      key: reminderKey(m.id, iso),
      date: iso,
      ending,
    });
  }
  return { lapse, reminders };
}

// ---------------------------------------------------------------------------------------------
// Runners
// ---------------------------------------------------------------------------------------------

/** Service-role data access the runners need (lib/data/memberships.ts: createBillingStore). */
export interface BillingStore {
  /** Inserts the event id. "duplicate" when it was processed before, "in_flight" while another run holds it. */
  claimEvent(id: string, type: string, now: Date): Promise<"claimed" | "duplicate" | "in_flight">;
  finishEvent(id: string, now: Date): Promise<void>;
  /** Frees a claimed event after a failure so Stripe's retry processes it. */
  releaseEvent(id: string): Promise<void>;
  /** One-time notice ledger (stripe_events rows keyed notice:...). True the first time only. */
  claimNotice(key: string, now: Date): Promise<boolean>;

  getEmployerBySlug(slug: string): Promise<EmployerSnapshot | null>;
  getEmployersByIds(ids: readonly string[]): Promise<EmployerSnapshot[]>;
  getMembershipBySubscription(subscriptionId: string): Promise<MembershipSnapshot | null>;
  getMembershipsForEmployers(employerIds: readonly string[]): Promise<MembershipSnapshot[]>;
  getPlacementsForEmployers(employerIds: readonly string[]): Promise<PlacementSnapshot[]>;
  getEmployerUser(employerId: string, userId: string): Promise<EmployerUserSnapshot | null>;
  /** Emails of the accepted owners (billing notices go to them). */
  ownerEmails(employerId: string): Promise<string[]>;

  createEmployer(input: NewEmployer): Promise<{ id: string; slug: string }>;
  updateEmployer(id: string, patch: EmployerPatch): Promise<void>;
  upsertMembership(employerId: string, write: MembershipWrite): Promise<{ id: string }>;
  upsertEmployerUser(input: { employerId: string; userId: string; role: "owner"; acceptedAt: string | null; invitedAt: string }): Promise<void>;
  /** Deletes every employer_users row of the employer except this user's. */
  removeOtherMembers(employerId: string, keepUserId: string): Promise<void>;
  createPlacement(employerId: string, op: Extract<PlacementOp, { kind: "create" }>): Promise<void>;
  updatePlacement(op: Extract<PlacementOp, { kind: "update" }>): Promise<void>;

  listLapseCandidates(now: Date): Promise<MembershipSnapshot[]>;
  listRenewalCandidates(now: Date, until: Date): Promise<MembershipSnapshot[]>;
  /** Sets a canceled or past_due membership to lapsed; false when it changed meanwhile. */
  lapseMembership(id: string): Promise<boolean>;
}

/** Supabase Auth admin, for the purchaser's account and sign-in link. */
export interface BillingAuth {
  /** Creates the user when new (generateLink magiclink does) and returns the link's hashed token. */
  prepareSignIn(email: string): Promise<{ userId: string; tokenHash: string | null }>;
}

export interface BillingMailer {
  send(message: EmailMessage): Promise<SendResult>;
  notifyAdmin(subject: string, text: string): Promise<SendResult>;
}

export interface StripeReader {
  retrieveSubscription(id: string): Promise<Stripe.Subscription>;
}

export interface BillingDeps {
  store: BillingStore;
  auth: BillingAuth;
  mail: BillingMailer;
  stripe: StripeReader;
  prices: PriceIdConfig;
  /** Absolute origin for links in emails. */
  siteUrl: string;
  now?: () => Date;
}

export interface ProcessResult {
  outcome: "processed" | "ignored" | "duplicate" | "in_flight";
  reason: string;
  employerId?: string;
  emailsSent?: number;
}

function siteLink(siteUrl: string, path: string): string {
  return new URL(path, siteUrl).toString();
}

/**
 * Where a lapsed member renews: Join with their listing preselected, so checkout attaches the new
 * subscription to it (client_reference_id = slug) instead of creating a second listing.
 */
export function renewPath(employerSlug: string | null | undefined): string {
  return employerSlug ? `/join?employer=${encodeURIComponent(employerSlug)}#tiers` : "/join#tiers";
}

/** Applies a plan's mutations. Returns the employer id the plan resolved to. */
export async function applyPlan(plan: BillingPlan, store: BillingStore, ctx: { userId: string | null; now: Date }): Promise<string | null> {
  if (plan.action !== "apply") return null;
  const nowIso = ctx.now.toISOString();
  let employerId: string | null = plan.employer && "id" in plan.employer ? plan.employer.id : null;
  if (plan.createEmployer) employerId = (await store.createEmployer(plan.createEmployer)).id;
  if (!employerId) throw new Error(`plan for ${plan.event.id} has no employer`);

  if (plan.removeOtherMembers) {
    if (!ctx.userId) throw new Error(`plan for ${plan.event.id} needs the purchaser's user id`);
    await store.removeOtherMembers(employerId, ctx.userId);
  }
  if (plan.employerPatch && Object.keys(plan.employerPatch).length > 0) await store.updateEmployer(employerId, plan.employerPatch);
  if (plan.owner) {
    if (!ctx.userId) throw new Error(`plan for ${plan.event.id} needs the purchaser's user id`);
    await store.upsertEmployerUser({
      employerId,
      userId: ctx.userId,
      role: plan.owner.role,
      acceptedAt: plan.owner.accepted ? nowIso : null,
      invitedAt: nowIso,
    });
  }
  for (const op of plan.placements) {
    if (op.kind === "create") await store.createPlacement(employerId, op);
    else await store.updatePlacement(op);
  }
  if (plan.membership) await store.upsertMembership(employerId, plan.membership);
  return employerId;
}

async function sendNotices(
  plan: BillingPlan,
  deps: BillingDeps,
  ctx: { employerId: string | null; tokenHash: string | null },
): Promise<number> {
  let sent = 0;
  const dashboardUrl = siteLink(deps.siteUrl, "/dashboard");
  const signInPageUrl = siteLink(deps.siteUrl, "/sign-in");
  for (const notice of plan.notices) {
    switch (notice.kind) {
      case "welcome": {
        // Onboarding (and Publish listing) is on /join/welcome (SPEC 10.2 step 4). A purchase under
        // hand review gets no one-time link: signing in would show an account with no listing.
        const signInLink =
          ctx.tokenHash && notice.claim !== "review"
            ? authCallbackUrl(deps.siteUrl, { next: "/join/welcome", tokenHash: ctx.tokenHash, type: "magiclink" })
            : signInPageUrl;
        await deps.mail.send(
          welcomeOwnerEmail({
            to: notice.to,
            employerName: notice.employerName,
            tierName: tierInfo(notice.tier).name,
            signInLink,
            signInPageUrl,
            claim: notice.claim,
          }),
        );
        sent += 1;
        break;
      }
      case "admin_claim_review": {
        const message = claimReviewAdminEmail({
          employerName: notice.employerName,
          employerSlug: notice.employerSlug,
          requestedEmail: notice.requestedEmail,
          employerDomain: notice.employerDomain,
          reason: notice.reason,
          tierName: tierInfo(notice.tier).name,
          adminUrl: siteLink(deps.siteUrl, "/admin/claims"),
        });
        await deps.mail.notifyAdmin(message.subject, message.text);
        sent += 1;
        break;
      }
      case "admin_problem": {
        const message = billingProblemAdminEmail({ title: notice.title, details: notice.details });
        await deps.mail.notifyAdmin(message.subject, message.text);
        sent += 1;
        break;
      }
      case "payment_failed": {
        if (!ctx.employerId) break;
        const to = await deps.store.ownerEmails(ctx.employerId);
        if (to.length === 0) break;
        await deps.mail.send(paymentFailedEmail({ to, employerName: notice.employerName, graceUntil: notice.graceUntil, dashboardUrl }));
        sent += 1;
        break;
      }
    }
  }
  return sent;
}

/** Email failures are logged, never thrown: the data change already happened. */
async function sendNoticesSafely(
  plan: BillingPlan,
  deps: BillingDeps,
  ctx: { employerId: string | null; tokenHash: string | null },
): Promise<number> {
  try {
    return await sendNotices(plan, deps, ctx);
  } catch (err) {
    console.error(`[billing] emails for ${plan.event.id} failed: ${err instanceof Error ? err.message : String(err)}`);
    return 0;
  }
}

/** The snapshot and plan for one event (no writes). */
export async function planStripeEvent(
  event: Stripe.Event,
  deps: Pick<BillingDeps, "store" | "stripe" | "prices">,
  now: Date,
  purchaser: { userId: string | null } = { userId: null },
): Promise<BillingPlan> {
  const { store } = deps;
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const subscriptionId = idOf(session.subscription as Expandable);
      if (session.mode !== "subscription" || !subscriptionId) return emptyPlan(event, "ignore", "not a subscription checkout");
      const subscription = await deps.stripe.retrieveSubscription(subscriptionId);
      const ref = employerRefOf(session);
      const claimed = ref !== NEW_EMPLOYER_REF ? await store.getEmployerBySlug(ref) : null;
      const [existingMembership, placements, purchaserLink] = await Promise.all([
        store.getMembershipBySubscription(subscription.id),
        claimed ? store.getPlacementsForEmployers([claimed.id]) : Promise.resolve([]),
        claimed && purchaser.userId ? store.getEmployerUser(claimed.id, purchaser.userId) : Promise.resolve(null),
      ]);
      return planCheckoutCompleted({ event, session, subscription, claimed, existingMembership, purchaserLink, placements, prices: deps.prices, now });
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "invoice.payment_failed": {
      let subscription: Stripe.Subscription;
      let kind: SubscriptionEventKind;
      if (event.type === "invoice.payment_failed") {
        const invoice = event.data.object as Stripe.Invoice;
        // invoice.parent.subscription_details from API version 2025-03-31.basil on; invoice.subscription
        // before it. The payload follows the webhook endpoint's API version, so read both.
        // [CONFIRM: create the webhook endpoint pinned to the stripe package's API version]
        const legacy = (invoice as unknown as { subscription?: Expandable }).subscription;
        const subscriptionId = idOf((invoice.parent?.subscription_details?.subscription as Expandable) ?? legacy);
        if (!subscriptionId) return emptyPlan(event, "ignore", "invoice is not for a subscription");
        subscription = await deps.stripe.retrieveSubscription(subscriptionId);
        kind = "payment_failed";
      } else {
        const payload = event.data.object as Stripe.Subscription;
        kind = event.type === "customer.subscription.deleted" ? "deleted" : "updated";
        try {
          subscription = await deps.stripe.retrieveSubscription(payload.id);
        } catch {
          subscription = payload; // A deleted subscription may no longer be retrievable everywhere.
        }
      }
      const membership = await store.getMembershipBySubscription(subscription.id);
      const [employer] = membership ? await store.getEmployersByIds([membership.employerId]) : [];
      const placements = membership ? await store.getPlacementsForEmployers([membership.employerId]) : [];
      return planSubscriptionChange({
        event,
        kind,
        subscription,
        previousItemIds: kind === "updated" ? previousItemIdsOf(event) : [],
        membership,
        employer: employer ?? null,
        placements,
        prices: deps.prices,
        now,
      });
    }
    default:
      return emptyPlan(event, "ignore", `unhandled event type ${event.type}`);
  }
}

/**
 * Processes one verified Stripe event: claim its id, prepare the purchaser's account, plan, apply,
 * email, then mark processed. Throws after releasing the claim when anything fails, so the caller
 * answers 500 and Stripe retries.
 */
export async function processStripeEvent(event: Stripe.Event, deps: BillingDeps): Promise<ProcessResult> {
  const now = (deps.now ?? (() => new Date()))();
  const claim = await deps.store.claimEvent(event.id, event.type, now);
  if (claim === "duplicate") return { outcome: "duplicate", reason: "event already processed" };
  if (claim === "in_flight") return { outcome: "in_flight", reason: "event is being processed" };

  try {
    // The purchaser's account comes first: the plan links the listing to their user id.
    let userId: string | null = null;
    let tokenHash: string | null = null;
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const email = purchaserEmailOf(session);
      if (email && session.mode === "subscription") ({ userId, tokenHash } = await deps.auth.prepareSignIn(email));
    }
    const plan = await planStripeEvent(event, deps, now, { userId });
    const employerId = await applyPlan(plan, deps.store, { userId, now });
    // Emails go out before the event is marked processed: a retry after a partial run re-sends
    // nothing that went out (a recorded membership means the plan is a refresh with no emails).
    const emailsSent = await sendNoticesSafely(plan, deps, { employerId, tokenHash });
    await deps.store.finishEvent(event.id, now);
    return {
      outcome: plan.action === "ignore" ? "ignored" : "processed",
      reason: plan.reason,
      employerId: employerId ?? undefined,
      emailsSent,
    };
  } catch (err) {
    await deps.store.releaseEvent(event.id).catch(() => undefined);
    throw err;
  }
}

export interface WebhookRequest {
  rawBody: string;
  signature: string | null;
  webhookSecret: string | undefined;
  /** stripe.webhooks.constructEvent (throws on a bad signature). */
  verify: (rawBody: string, signature: string, secret: string) => Stripe.Event;
}

export interface WebhookResponse {
  status: number;
  body: Record<string, unknown>;
}

/**
 * The webhook route's logic: verify the signature, then process. `getDeps` runs only after the
 * signature checks out (null when the database or Stripe is not configured). Never leaks error
 * details in the response.
 */
export async function handleStripeWebhook(request: WebhookRequest, getDeps: () => BillingDeps | null): Promise<WebhookResponse> {
  if (!request.webhookSecret) return { status: 503, body: { error: "webhook not configured" } };
  if (!request.signature) return { status: 400, body: { error: "missing signature" } };
  let event: Stripe.Event;
  try {
    event = request.verify(request.rawBody, request.signature, request.webhookSecret);
  } catch {
    return { status: 400, body: { error: "invalid signature" } };
  }
  const deps = getDeps();
  if (!deps) return { status: 503, body: { error: "billing not configured" } };
  try {
    const result = await processStripeEvent(event, deps);
    if (result.outcome === "in_flight") return { status: 409, body: { received: true, outcome: result.outcome } };
    return { status: 200, body: { received: true, outcome: result.outcome, reason: result.reason } };
  } catch (err) {
    console.error(`[billing] webhook ${event.id} (${event.type}) failed: ${err instanceof Error ? err.message : String(err)}`);
    return { status: 500, body: { error: "processing failed" } };
  }
}

export interface CronDeps {
  store: BillingStore;
  mail: BillingMailer;
  siteUrl: string;
}

export interface CronResult {
  lapsed: number;
  employersLapsed: number;
  placementsEnded: number;
  reminders: number;
  emails: number;
}

/**
 * The daily job (netlify/functions/lapse-cron.mts calls /api/cron/lapse): memberships canceled or unpaid past grace_until become lapsed, their
 * employer lapses to a basic-looking listing (RLS then hides its posts) and Stripe-billed
 * placements end; owners get the lapse email, and the 14-days-before email once per period.
 */
export async function runBillingCron(deps: CronDeps, now: Date): Promise<CronResult> {
  const { store } = deps;
  const until = new Date(now.getTime() + REMINDER_DAYS * DAY_MS);
  const [lapseCandidates, renewalCandidates] = await Promise.all([store.listLapseCandidates(now), store.listRenewalCandidates(now, until)]);
  const employerIds = [...new Set([...lapseCandidates, ...renewalCandidates].map((m) => m.employerId))];
  const lapseEmployerIds = [...new Set(lapseCandidates.map((m) => m.employerId))];
  const [employers, memberships, placements] = await Promise.all([
    employerIds.length ? store.getEmployersByIds(employerIds) : Promise.resolve([]),
    lapseEmployerIds.length ? store.getMembershipsForEmployers(lapseEmployerIds) : Promise.resolve([]),
    lapseEmployerIds.length ? store.getPlacementsForEmployers(lapseEmployerIds) : Promise.resolve([]),
  ]);
  const plan = planBillingCron({
    now,
    lapseCandidates,
    renewalCandidates,
    employers: new Map(employers.map((e) => [e.id, e])),
    memberships,
    placements,
  });

  const result: CronResult = { lapsed: 0, employersLapsed: 0, placementsEnded: 0, reminders: 0, emails: 0 };
  const nowIso = now.toISOString();
  const dashboardUrl = siteLink(deps.siteUrl, "/dashboard");

  for (const step of plan.lapse) {
    if (!(await store.lapseMembership(step.membershipId))) continue;
    result.lapsed += 1;
    if (step.lapseEmployer) {
      await store.updateEmployer(step.employerId, { status: "lapsed" });
      result.employersLapsed += 1;
    }
    for (const placementId of step.endPlacementIds) {
      await store.updatePlacement({ kind: "update", placementId, status: "ended", endsAt: nowIso });
      result.placementsEnded += 1;
    }
    const to = await store.ownerEmails(step.employerId);
    if (to.length > 0) {
      await deps.mail.send(lapsedEmail({ to, employerName: step.employerName, joinUrl: siteLink(deps.siteUrl, renewPath(step.employerSlug)) }));
      result.emails += 1;
    }
  }

  for (const step of plan.reminders) {
    if (!(await store.claimNotice(step.key, now))) continue;
    const to = await store.ownerEmails(step.employerId);
    if (to.length === 0) continue;
    await deps.mail.send(
      renewalReminderEmail({
        to,
        employerName: step.employerName,
        tierName: tierInfo(step.tier).name,
        periodEnd: step.date,
        ending: step.ending,
        dashboardUrl,
      }),
    );
    result.reminders += 1;
    result.emails += 1;
  }
  return result;
}

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>`. False when no secret is set. */
export function isAuthorizedCron(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
