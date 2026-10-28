/**
 * Test-only Stripe objects, shaped like API version 2026-09-30 payloads (periods live on
 * subscription items; an invoice names its subscription under parent.subscription_details). Ids,
 * emails and organizations are fictional (example domains). No amounts: the webhook never reads
 * one.
 */
import type Stripe from "stripe";
import type { PriceIdConfig } from "../prices";

export const TEST_PRICES: PriceIdConfig = {
  tiers: {
    annual: "price_test_annual",
    quarterly: "price_test_quarterly",
    monthly: "price_test_monthly",
    weekly: "price_test_weekly",
  },
  featured: { monthly: "price_test_featured_monthly", yearly: "price_test_featured_yearly" },
};

export const DAY = 86_400;

/** Unix seconds for a Date. */
export function unix(at: Date): number {
  return Math.floor(at.getTime() / 1000);
}

export interface ItemSpec {
  id: string;
  priceId: string;
  start: number;
  end: number;
  priceMetadata?: Record<string, string>;
}

export function item(spec: ItemSpec): Stripe.SubscriptionItem {
  return {
    id: spec.id,
    object: "subscription_item",
    created: spec.start,
    current_period_start: spec.start,
    current_period_end: spec.end,
    metadata: {},
    price: {
      id: spec.priceId,
      object: "price",
      active: true,
      currency: "usd",
      metadata: spec.priceMetadata ?? {},
      recurring: { interval: "year", interval_count: 1 },
    },
    quantity: 1,
    subscription: "",
  } as unknown as Stripe.SubscriptionItem;
}

export interface SubscriptionSpec {
  id: string;
  customer: string;
  status: Stripe.Subscription.Status;
  items: ItemSpec[];
  cancelAt?: number | null;
  cancelAtPeriodEnd?: boolean;
  canceledAt?: number | null;
  endedAt?: number | null;
  cancellationReason?: "cancellation_requested" | "payment_disputed" | "payment_failed" | null;
  metadata?: Record<string, string>;
}

export function subscription(spec: SubscriptionSpec): Stripe.Subscription {
  return {
    id: spec.id,
    object: "subscription",
    customer: spec.customer,
    status: spec.status,
    items: { object: "list", data: spec.items.map((i) => ({ ...item(i), subscription: spec.id })), has_more: false, url: "" },
    cancel_at: spec.cancelAt ?? null,
    cancel_at_period_end: spec.cancelAtPeriodEnd ?? false,
    canceled_at: spec.canceledAt ?? null,
    ended_at: spec.endedAt ?? null,
    cancellation_details: { reason: spec.cancellationReason ?? null, comment: null, feedback: null },
    metadata: spec.metadata ?? {},
    livemode: false,
  } as unknown as Stripe.Subscription;
}

export interface SessionSpec {
  id: string;
  subscription: string;
  clientReferenceId: string;
  email: string | null;
  organization?: string | null;
  metadata?: Record<string, string>;
  mode?: "subscription" | "payment";
}

export function checkoutSession(spec: SessionSpec): Stripe.Checkout.Session {
  return {
    id: spec.id,
    object: "checkout.session",
    mode: spec.mode ?? "subscription",
    status: "complete",
    payment_status: "paid",
    subscription: spec.subscription,
    customer: "cus_from_session",
    client_reference_id: spec.clientReferenceId,
    customer_email: null,
    customer_details: spec.email ? { email: spec.email, name: "Test Purchaser", business_name: null } : null,
    custom_fields:
      spec.organization === undefined || spec.organization === null
        ? []
        : [{ key: "organization", label: { type: "custom", custom: "Organization name" }, optional: false, type: "text", text: { value: spec.organization } }],
    metadata: spec.metadata ?? {},
    livemode: false,
  } as unknown as Stripe.Checkout.Session;
}

export function invoice(spec: { id: string; subscription: string; customer: string }): Stripe.Invoice {
  return {
    id: spec.id,
    object: "invoice",
    customer: spec.customer,
    status: "open",
    parent: { type: "subscription_details", quote_details: null, subscription_details: { subscription: spec.subscription, metadata: {} } },
    livemode: false,
  } as unknown as Stripe.Invoice;
}

export function event(id: string, type: string, object: unknown, previousAttributes?: unknown): Stripe.Event {
  return {
    id,
    object: "event",
    type,
    api_version: "2026-09-30.endive",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    data: previousAttributes === undefined ? { object } : { object, previous_attributes: previousAttributes },
  } as unknown as Stripe.Event;
}

/** A fake Stripe reader: tests set what Stripe "currently" holds for each subscription. */
export function fakeStripe() {
  const subscriptions = new Map<string, Stripe.Subscription>();
  return {
    subscriptions,
    set(sub: Stripe.Subscription) {
      subscriptions.set(sub.id, sub);
    },
    async retrieveSubscription(id: string): Promise<Stripe.Subscription> {
      const sub = subscriptions.get(id);
      if (!sub) throw new Error(`No such subscription: ${id}`);
      return sub;
    },
  };
}
