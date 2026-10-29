import { NextResponse, type NextRequest } from "next/server";
import { resolveOrigin } from "@/lib/auth/config";
import { DEMO_WRITE_ERROR, OWNER_ONLY_ERROR, employerForWrite } from "@/lib/auth/session";
import { addFeaturedAddOn, decideFeaturedAddOn, featuredResultParam, parseCadence } from "@/lib/billing/featured";
import { priceIdConfig } from "@/lib/billing/prices";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { siteUrl } from "@/lib/env";
import { getFeaturedPlacementForEmployer } from "@/lib/data/memberships";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";

/**
 * POST /dashboard/billing/featured: adds the featured placement add-on to the signed-in owner's
 * existing Stripe subscription (SPEC 10.4 "Add featured placement"). A form on the dashboard posts
 * `cadence` (monthly or yearly); the response is a 303 back to /dashboard?billing=featured-<result>.
 * The placement itself is created by the customer.subscription.updated webhook.
 */
export const dynamic = "force-dynamic";

function back(origin: string, reason: string) {
  const url = new URL("/dashboard", origin);
  url.searchParams.set("billing", reason);
  url.hash = "billing";
  return NextResponse.redirect(url, 303);
}

export async function POST(request: NextRequest) {
  const origin = resolveOrigin({
    host: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
    fallbackUrl: siteUrl,
  });
  // Forms post from our own pages; refuse cross-site posts outright.
  const from = request.headers.get("origin");
  if (from && from !== origin) return new NextResponse(null, { status: 403 });

  const check = await employerForWrite({ role: "owner" });
  if (!check.ok) {
    if (check.error === DEMO_WRITE_ERROR) return back(origin, "demo");
    if (check.error === OWNER_ONLY_ERROR) return back(origin, "owner-only");
    const signIn = new URL("/sign-in", origin);
    signIn.searchParams.set("next", "/dashboard");
    return NextResponse.redirect(signIn, 303);
  }
  const ctx = check.context;

  let cadence: ReturnType<typeof parseCadence> = null;
  try {
    cadence = parseCadence((await request.formData()).get("cadence"));
  } catch {
    cadence = null;
  }
  if (!cadence) return back(origin, "featured-invalid");

  if (!(await allowRequest(`featured-add:${await hashKeyPart(ctx.user.id)}`, 5, 3600))) return back(origin, "featured-busy");

  const placement = await getFeaturedPlacementForEmployer(ctx.employer.id);
  const prices = priceIdConfig();
  const decision = decideFeaturedAddOn({
    membership: ctx.membership,
    claimPending: ctx.employer.claimPending,
    placementStatus: placement?.status ?? null,
    cadence,
    prices,
    stripeConfigured: hasStripe,
  });
  if (!decision.ok) return back(origin, featuredResultParam({ kind: "refused", reason: decision.reason }));

  const stripe = getStripe();
  const outcome = await addFeaturedAddOn(
    {
      retrieveSubscription: (id) => stripe.subscriptions.retrieve(id),
      createItem: (params, options) => stripe.subscriptionItems.create(params, options),
    },
    decision,
    prices,
  );
  return back(origin, featuredResultParam(outcome));
}
