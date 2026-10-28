import type Stripe from "stripe";
import { z } from "zod";
import type { EmployerStatus } from "@/lib/data/types";
import type { FeaturedCadence, PriceIdConfig } from "./prices";
import { isTier, tierInfo, type Tier } from "./tiers";

/**
 * Stripe Checkout for memberships (SPEC 10.2 step 2). GET /join/checkout?tier=&employer=&featured=1
 * &cadence=monthly|yearly makes a subscription-mode Checkout Session with the tier's Price and, for
 * Quarterly and above, the featured add-on, then redirects to Stripe. No amounts here: Checkout
 * shows Stripe's Prices.
 *
 * Pure apart from the injected deps, so the route handler (app/join/checkout/route.ts) stays thin
 * and this is unit-tested without Stripe.
 */

export const NEW_EMPLOYER_REF = "new";
/** The Checkout custom field that carries a new employer's name. */
export const ORGANIZATION_FIELD_KEY = "organization";

export interface CheckoutRequest {
  tier: Tier;
  /** The basic listing being claimed, or null for a new employer. */
  employerSlug: string | null;
  /** The featured add-on was asked for (honored only for tiers that offer it). */
  featured: boolean;
  /** Billing cadence for the add-on. Defaults to yearly, like every tier. */
  cadence: FeaturedCadence;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const querySchema = z.object({
  tier: z.enum(["annual", "quarterly", "monthly", "weekly"]),
  employer: z.string().max(120).optional(),
  featured: z.enum(["1", "true", "0", "false"]).optional(),
  cadence: z.enum(["monthly", "yearly"]).optional(),
});

/** The checkout request from the query string, or null when it is malformed. */
export function parseCheckoutQuery(params: URLSearchParams): CheckoutRequest | null {
  const raw = Object.fromEntries(
    ["tier", "employer", "featured", "cadence"].flatMap((k) => {
      const v = params.get(k);
      return v === null ? [] : [[k, v]];
    }),
  );
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) return null;
  const { tier, featured, cadence } = parsed.data;
  if (!isTier(tier)) return null;
  const employer = (parsed.data.employer ?? "").trim().toLowerCase();
  if (employer && employer !== NEW_EMPLOYER_REF && !SLUG.test(employer)) return null;
  return {
    tier,
    employerSlug: employer && employer !== NEW_EMPLOYER_REF ? employer : null,
    featured: featured === "1" || featured === "true",
    cadence: cadence ?? "yearly",
  };
}

/** True when this request will carry the featured add-on line item (Quarterly and above). */
export function includesFeatured(request: CheckoutRequest): boolean {
  return request.featured && tierInfo(request.tier).featuredAddOn;
}

export interface CheckoutEmployer {
  slug: string;
  name: string;
  status: EmployerStatus;
}

/** Metadata on the Checkout Session and its subscription; the webhook reads it back. */
export interface CheckoutMetadata {
  tier: Tier;
  employer_slug: string;
  featured: "1" | "0";
  featured_cadence: FeaturedCadence;
}

export function checkoutMetadata(request: CheckoutRequest): CheckoutMetadata {
  return {
    tier: request.tier,
    employer_slug: request.employerSlug ?? NEW_EMPLOYER_REF,
    featured: includesFeatured(request) ? "1" : "0",
    featured_cadence: request.cadence,
  };
}

/** The Checkout Session parameters (subscription mode). Checkout collects the customer's email. */
export function buildCheckoutSessionParams(input: {
  request: CheckoutRequest;
  employer: CheckoutEmployer | null;
  tierPriceId: string;
  featuredPriceId: string | null;
  origin: string;
}): Stripe.Checkout.SessionCreateParams {
  const { request, employer, tierPriceId, featuredPriceId } = input;
  const origin = input.origin.replace(/\/+$/, "");
  const metadata = checkoutMetadata(request);
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [{ price: tierPriceId, quantity: 1 }];
  if (includesFeatured(request) && featuredPriceId) lineItems.push({ price: featuredPriceId, quantity: 1 });

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    line_items: lineItems,
    client_reference_id: employer ? employer.slug : NEW_EMPLOYER_REF,
    // Cards only: Checkout then completes paid, so checkout.session.completed always means a paid
    // membership. Delayed methods (ACH debit) complete unpaid and would give 14 days of member
    // visibility before the payment clears; they need checkout.session.async_payment_succeeded
    // handling first. [CONFIRM: cards only at launch, or add ACH for agencies and nonprofits]
    // (stripe v23 names the filter allowed_payment_method_types.)
    allowed_payment_method_types: ["card"],
    metadata: { ...metadata },
    subscription_data: { metadata: { ...metadata } },
    billing_address_collection: "auto",
    success_url: `${origin}/join/welcome?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/join`,
    custom_text: {
      submit: {
        message: employer
          ? `You are claiming the ${employer.name} listing. When your email address is at the listing's website domain, it is yours right away. Otherwise we confirm the claim within one business day.`
          : "We create your listing from the organization name above. You finish it in your dashboard after you pay.",
      },
    },
  };
  if (!employer) {
    params.custom_fields = [
      {
        key: ORGANIZATION_FIELD_KEY,
        label: { type: "custom", custom: "Organization name" },
        type: "text",
        text: { minimum_length: 2, maximum_length: 120 },
        optional: false,
      },
    ];
  }
  return params;
}

export type CheckoutRedirectReason = "unavailable" | "invalid" | "member" | "error";

export interface CheckoutDeps {
  prices: PriceIdConfig;
  /** Absolute site origin for success and cancel URLs. */
  origin: string;
  /** Creates the Checkout Session; null when Stripe is not configured. */
  createSession: ((params: Stripe.Checkout.SessionCreateParams) => Promise<{ url: string | null }>) | null;
  /** A public listing by slug (seed or Supabase), or null. */
  findEmployer: (slug: string) => Promise<CheckoutEmployer | null>;
}

export function joinRedirect(origin: string, reason: CheckoutRedirectReason, employerSlug?: string | null): string {
  const url = new URL("/join", origin);
  if (employerSlug) url.searchParams.set("employer", employerSlug);
  url.searchParams.set("checkout", reason);
  return url.toString();
}

/**
 * Where to send the browser for this checkout request: Stripe Checkout, or back to /join with
 * ?checkout=unavailable (no Stripe key or Price id), invalid (bad tier or unknown listing),
 * member (the listing already has a member) or error (Stripe refused the session).
 */
export async function startCheckout(params: URLSearchParams, deps: CheckoutDeps): Promise<string> {
  const request = parseCheckoutQuery(params);
  if (!request) return joinRedirect(deps.origin, "invalid");

  const tierPriceId = deps.prices.tiers[request.tier];
  const featuredPriceId = includesFeatured(request) ? deps.prices.featured[request.cadence] : null;
  if (!deps.createSession || !tierPriceId || (includesFeatured(request) && !featuredPriceId)) {
    return joinRedirect(deps.origin, "unavailable", request.employerSlug);
  }

  let employer: CheckoutEmployer | null = null;
  if (request.employerSlug) {
    employer = await deps.findEmployer(request.employerSlug);
    if (!employer || employer.status === "hidden") return joinRedirect(deps.origin, "invalid");
    if (employer.status === "member") return joinRedirect(deps.origin, "member", employer.slug);
  }

  try {
    const session = await deps.createSession(
      buildCheckoutSessionParams({ request, employer, tierPriceId, featuredPriceId, origin: deps.origin }),
    );
    if (!session.url) throw new Error("Checkout Session has no url");
    return session.url;
  } catch (err) {
    console.error(`[billing] Checkout Session failed: ${err instanceof Error ? err.message : String(err)}`);
    return joinRedirect(deps.origin, "error", request.employerSlug);
  }
}

/** What /join/welcome can say about a finished Checkout Session (no Stripe call here). */
export interface CheckoutSummary {
  complete: boolean;
  tier: Tier | null;
  employerSlug: string | null;
  isNewEmployer: boolean;
  email: string | null;
  featured: boolean;
}

export function summarizeCheckoutSession(
  session: Pick<Stripe.Checkout.Session, "status" | "metadata" | "client_reference_id" | "customer_details" | "customer_email">,
): CheckoutSummary {
  const ref = session.client_reference_id ?? session.metadata?.employer_slug ?? NEW_EMPLOYER_REF;
  const tier = session.metadata?.tier;
  return {
    complete: session.status === "complete",
    tier: isTier(tier) ? tier : null,
    employerSlug: ref === NEW_EMPLOYER_REF ? null : ref,
    isNewEmployer: ref === NEW_EMPLOYER_REF,
    email: session.customer_details?.email ?? session.customer_email ?? null,
    featured: session.metadata?.featured === "1",
  };
}
