import { NextResponse, type NextRequest } from "next/server";
import { hasSupabase } from "@/lib/env";
import { EMPLOYER_HINT_COOKIE, SIGN_IN_PATH, employerHintCookieOptions } from "@/lib/auth/config";
import { userDb } from "@/lib/auth/supabase-source";

/**
 * POST /auth/sign-out (the SignOutButton form). Ends the Supabase session on this device, clears
 * the `vcc_employer` hint and lands on /sign-in with a confirmation. Cross-site posts are refused.
 * Other methods get 405 from Next.
 */
export const dynamic = "force-dynamic";

function isCrossSite(request: NextRequest): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return new NextResponse(null, { status: 403 });

  if (hasSupabase) {
    try {
      const supabase = await userDb();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) console.error(`[auth] sign-out failed: ${error.message}`);
    } catch (err) {
      console.error(`[auth] sign-out threw: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 303 so the browser follows with GET.
  const response = NextResponse.redirect(new URL(`${SIGN_IN_PATH}?signed_out=1`, request.url), 303);
  response.cookies.set(EMPLOYER_HINT_COOKIE, "", { ...employerHintCookieOptions(), maxAge: 0 });
  return response;
}
