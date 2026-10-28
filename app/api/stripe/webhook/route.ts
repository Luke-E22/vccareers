import { NextResponse } from "next/server";
import Stripe from "stripe";
import { priceIdConfig } from "@/lib/billing/prices";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { handleStripeWebhook, type BillingDeps } from "@/lib/billing/webhooks";
import { billingSiteUrl, serviceBillingStore } from "@/lib/data/memberships";
import { notifyAdmin, sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";

/**
 * POST /api/stripe/webhook (SPEC 10.2 steps 3 and 5). Reads the raw body, verifies the
 * Stripe-Signature header with STRIPE_WEBHOOK_SECRET, then lib/billing/webhooks.ts records the
 * event id (a replay is a 200 no-op), plans the change and applies it with the service role.
 * Events: checkout.session.completed, customer.subscription.updated, customer.subscription.deleted,
 * invoice.payment_failed. [CONFIRM: subscribe the Stripe webhook endpoint to exactly these four]
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function deps(): BillingDeps | null {
  const service = serviceBillingStore();
  if (!service || !hasStripe) return null;
  let stripe: Stripe;
  try {
    stripe = getStripe();
  } catch (err) {
    console.error(`[billing] webhook: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
  return {
    store: service.store,
    auth: service.auth,
    mail: { send: sendEmail, notifyAdmin },
    stripe: { retrieveSubscription: (id) => stripe.subscriptions.retrieve(id) },
    prices: priceIdConfig(),
    siteUrl: billingSiteUrl(),
  };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const result = await handleStripeWebhook(
    {
      rawBody,
      signature: request.headers.get("stripe-signature"),
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      verify: (body, signature, secret) => Stripe.webhooks.constructEvent(body, signature, secret),
    },
    deps,
  );
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
