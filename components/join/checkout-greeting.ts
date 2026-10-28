import "server-only";

import type Stripe from "stripe";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { isTier, type Tier } from "@/lib/billing/tiers";

export interface CheckoutGreeting {
  sessionId: string;
  /** Checkout finished (Stripe session status `complete`). */
  complete: boolean;
  tier: Tier | null;
  /** The organization name typed at checkout for a new employer, when there is one. */
  organization: string | null;
  /** The listing slug for a claim (client_reference_id or metadata), when there is one. */
  employerSlug: string | null;
}

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,250}$/;

/** Pure: the greeting fields from a retrieved Checkout Session. */
export function greetingFromSession(session: Pick<Stripe.Checkout.Session, "id" | "status" | "metadata" | "client_reference_id" | "custom_fields">): CheckoutGreeting {
  const tier = session.metadata?.tier;
  const slug = session.metadata?.employer_slug || session.client_reference_id || null;
  const organization =
    (session.custom_fields ?? [])
      .map((f) => f.text?.value?.trim())
      .find((v): v is string => Boolean(v)) ?? null;
  return {
    sessionId: session.id,
    complete: session.status === "complete",
    tier: isTier(tier) ? tier : null,
    organization: organization ? organization.slice(0, 120) : null,
    employerSlug: slug && slug !== "new" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null,
  };
}

/**
 * Reads the Checkout Session named in /join/welcome?session_id= so the page can greet the
 * employer. Returns null without Stripe keys, for a malformed id, or when Stripe has no such
 * session. Shows nothing personal: no email, no amounts.
 */
export async function getCheckoutGreeting(sessionId: string | undefined): Promise<CheckoutGreeting | null> {
  if (!sessionId || !hasStripe || !SESSION_ID.test(sessionId)) return null;
  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    return greetingFromSession(session);
  } catch (error) {
    console.warn("[join/welcome] could not read the Checkout session", error instanceof Error ? error.message : error);
    return null;
  }
}
