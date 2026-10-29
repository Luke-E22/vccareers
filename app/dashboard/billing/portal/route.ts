import { NextResponse, type NextRequest } from "next/server";
import { resolveOrigin } from "@/lib/auth/config";
import { DEMO_WRITE_ERROR, OWNER_ONLY_ERROR, employerForWrite } from "@/lib/auth/session";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { siteUrl } from "@/lib/env";

/**
 * POST /dashboard/billing/portal: the Stripe Customer Portal for the signed-in owner (card
 * changes, cancellation, invoices). A form posts here; the response is a 303 to Stripe, or back to
 * /dashboard?billing=<reason> (signed-out, demo, owner-only, unavailable, error).
 */
export const dynamic = "force-dynamic";

function back(origin: string, reason: string) {
  const url = new URL("/dashboard", origin);
  url.searchParams.set("billing", reason);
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

  const customer = check.context.membership?.stripeCustomerId;
  if (!customer || !hasStripe) return back(origin, "unavailable");
  try {
    const session = await getStripe().billingPortal.sessions.create({ customer, return_url: new URL("/dashboard", origin).toString() });
    return NextResponse.redirect(session.url, 303);
  } catch (err) {
    console.error(`[billing] portal session failed: ${err instanceof Error ? err.message : String(err)}`);
    return back(origin, "error");
  }
}
