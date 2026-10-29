import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { resolveOrigin } from "@/lib/auth/config";
import { joinRedirect, startCheckout, type CheckoutDeps } from "@/lib/billing/checkout";
import { priceIdConfig } from "@/lib/billing/prices";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { getEmployer } from "@/lib/data/employers";
import { pinnedSiteUrl, siteUrl } from "@/lib/env";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";

/**
 * GET /join/checkout?tier=&employer=&featured=1&cadence=monthly|yearly (SPEC 10.2 step 2).
 * Creates a Stripe Checkout Session and redirects to it. Without Stripe keys or the Price id it
 * redirects to /join?checkout=unavailable; see lib/billing/checkout.ts for the other outcomes.
 */
export const dynamic = "force-dynamic";

function requestOrigin(request: NextRequest): string {
  return resolveOrigin({
    host: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
    fallbackUrl: siteUrl,
    // Production pins Stripe's return URLs to the site URL; elsewhere the request's host (lib/env pinnedSiteUrl).
    siteUrl: pinnedSiteUrl,
  });
}

function sessionCreator(): CheckoutDeps["createSession"] {
  if (!hasStripe) return null;
  try {
    const stripe = getStripe();
    return (params: Stripe.Checkout.SessionCreateParams) => stripe.checkout.sessions.create(params);
  } catch (err) {
    console.error(`[billing] checkout unavailable: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

function redirect(url: string) {
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const ip = clientIp(request.headers);
  if (!(await allowRequest(`checkout:${await hashKeyPart(ip)}`, 20, 600))) {
    return redirect(joinRedirect(origin, "error"));
  }
  const url = await startCheckout(request.nextUrl.searchParams, {
    prices: priceIdConfig(),
    origin,
    createSession: sessionCreator(),
    findEmployer: async (slug) => {
      const employer = await getEmployer(slug);
      return employer ? { slug: employer.slug, name: employer.name, status: employer.status } : null;
    },
  });
  return redirect(url);
}
