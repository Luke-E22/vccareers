import "server-only";

import Stripe from "stripe";
import { isProductionDeployment } from "@/lib/deploy";
import { env } from "@/lib/env";

let client: Stripe | null = null;

/**
 * Lazily created Stripe client. Test mode until launch: the key must start with sk_test_ anywhere but
 * the production deployment (lib/deploy.ts isProductionDeployment: Netlify CONTEXT=production, or
 * VERCEL_ENV=production). Deploy previews, branch deploys and a local next start refuse a live key.
 */
export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new Error("Stripe is not configured (STRIPE_SECRET_KEY).");
  if (!isProductionDeployment() && !env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    throw new Error("Refusing a live Stripe key outside production. Use a sk_test_ key.");
  }
  client ??= new Stripe(env.STRIPE_SECRET_KEY, { appInfo: { name: "venturacountycareers.com" } });
  return client;
}

export const hasStripe = Boolean(env.STRIPE_SECRET_KEY);
