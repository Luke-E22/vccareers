import type Stripe from "stripe";
import type { MembershipStatus } from "./quotas";
import type { FeaturedCadence, PriceIdConfig } from "./prices";
import { tierInfo, type Tier } from "./tiers";

/**
 * "Add featured placement" from the dashboard (SPEC 10.4) for a member who already has a
 * subscription. A second Checkout would start a second membership, so the add-on is added to the
 * existing subscription as one more item. The customer.subscription.updated webhook then sees the
 * new featured item and creates the placement (lib/billing/webhooks.ts placementOps), the same way
 * an add-on bought at checkout does.
 *
 * Every tier bills yearly. A monthly add-on Price on a yearly subscription needs Stripe's
 * mixed-interval subscriptions; without them Stripe refuses the item (and the Checkout line item)
 * and the dashboard shows featured-failed. [CONFIRM: offer only a yearly add-on, or enable
 * mixed-interval billing in Stripe for the monthly one]
 *
 * Pure apart from the injected Stripe calls; unit-tested in featured.test.ts.
 */

export type FeaturedAddRefusal =
  /** No Stripe subscription to add to (admin-made membership, or none). */
  | "no-subscription"
  /** The tier does not offer the add-on (Annual). */
  | "tier"
  /** The membership is not active or trialing. */
  | "inactive"
  /** A claim waits for admin review: the placement would only be held. */
  | "claim-pending"
  /** The subscription already has a featured item, or the employer has a live placement. */
  | "already"
  /** Stripe or the add-on Price id for that cadence is not configured. */
  | "unavailable";

export interface FeaturedAddInput {
  membership: { tier: Tier; status: MembershipStatus; stripeSubscriptionId: string | null } | null;
  claimPending: boolean;
  /** The employer's current placement status, if any. */
  placementStatus: "active" | "paused" | "ended" | null;
  cadence: FeaturedCadence;
  prices: PriceIdConfig;
  stripeConfigured: boolean;
}

export type FeaturedAddDecision = { ok: true; subscriptionId: string; priceId: string } | { ok: false; reason: FeaturedAddRefusal };

export function decideFeaturedAddOn(input: FeaturedAddInput): FeaturedAddDecision {
  const m = input.membership;
  if (!m || !m.stripeSubscriptionId) return { ok: false, reason: "no-subscription" };
  if (!tierInfo(m.tier).featuredAddOn) return { ok: false, reason: "tier" };
  if (m.status !== "active" && m.status !== "trialing") return { ok: false, reason: "inactive" };
  if (input.claimPending) return { ok: false, reason: "claim-pending" };
  if (input.placementStatus === "active" || input.placementStatus === "paused") return { ok: false, reason: "already" };
  const priceId = input.prices.featured[input.cadence];
  if (!input.stripeConfigured || !priceId) return { ok: false, reason: "unavailable" };
  return { ok: true, subscriptionId: m.stripeSubscriptionId, priceId };
}

/** The add-on cadence a form sent; anything else is null. */
export function parseCadence(value: unknown): FeaturedCadence | null {
  return value === "monthly" || value === "yearly" ? value : null;
}

export interface FeaturedStripe {
  retrieveSubscription(id: string): Promise<Pick<Stripe.Subscription, "id" | "status" | "items">>;
  createItem(params: Stripe.SubscriptionItemCreateParams, options: { idempotencyKey: string }): Promise<{ id: string }>;
}

export type FeaturedAddOutcome = { kind: "added"; itemId: string } | { kind: "refused"; reason: FeaturedAddRefusal } | { kind: "failed" };

/**
 * Adds the featured Price to the subscription. Checks the live subscription first (a second click,
 * or an add-on bought in another tab, finds the item already there). The prorated charge is
 * invoiced at once and the item is only added when that payment succeeds (error_if_incomplete), so
 * a declined card adds nothing. [CONFIRM: charge the prorated add-on now, or on the next invoice]
 */
export async function addFeaturedAddOn(
  stripe: FeaturedStripe,
  decision: Extract<FeaturedAddDecision, { ok: true }>,
  prices: PriceIdConfig,
  now: Date = new Date(),
): Promise<FeaturedAddOutcome> {
  try {
    const subscription = await stripe.retrieveSubscription(decision.subscriptionId);
    if (subscription.status !== "active" && subscription.status !== "trialing") return { kind: "refused", reason: "inactive" };
    const featuredIds = new Set([prices.featured.monthly, prices.featured.yearly].filter((id): id is string => Boolean(id)));
    const has = (subscription.items?.data ?? []).some((item) => featuredIds.has(item.price?.id ?? "") || item.price?.metadata?.kind === "featured");
    if (has) return { kind: "refused", reason: "already" };
    // One add per subscription and Price per ten minutes: a double submit cannot add two items.
    const bucket = Math.floor(now.getTime() / 600_000);
    const item = await stripe.createItem(
      {
        subscription: decision.subscriptionId,
        price: decision.priceId,
        quantity: 1,
        proration_behavior: "always_invoice",
        payment_behavior: "error_if_incomplete",
        metadata: { kind: "featured" },
      },
      { idempotencyKey: `featured-add-${decision.subscriptionId}-${decision.priceId}-${bucket}` },
    );
    return { kind: "added", itemId: item.id };
  } catch (err) {
    console.error(`[billing] adding the featured add-on failed: ${err instanceof Error ? err.message : String(err)}`);
    return { kind: "failed" };
  }
}

/** The ?billing= value the dashboard shows for each outcome. */
export function featuredResultParam(outcome: FeaturedAddOutcome | { kind: "refused"; reason: FeaturedAddRefusal }): string {
  if (outcome.kind === "added") return "featured-added";
  if (outcome.kind === "failed") return "featured-failed";
  return `featured-${outcome.reason}`;
}
