import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@supabase/supabase-js";
import { hasSupabase } from "@/lib/env";
import {
  ADMIN_HOME,
  EMPLOYER_HINT_COOKIE,
  SIGN_IN_PATH,
  employerHintCookieOptions,
  isAdminEmail,
  isAuthLinkType,
  safeNextPath,
  signInPath,
} from "@/lib/auth/config";
import { acceptPendingInvites, managesAListing, userDb } from "@/lib/auth/supabase-source";

/**
 * Where every emailed sign-in link lands (AUTH contract).
 * - `?code=` (PKCE, from signInWithOtp on /sign-in): exchanged for a session. Works in the
 *   browser that asked for the link.
 * - `?token_hash=&type=` (links the app emails itself, built with authCallbackUrl): verified with
 *   verifyOtp. Works on any device.
 * Then pending team invitations are accepted, the `vcc_employer` hint is set for users who manage
 * a listing, and the user goes to `next` (default /dashboard). A failed or expired link goes back
 * to /sign-in with `error=link`.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const back = (error: string) => NextResponse.redirect(new URL(signInPath(next, { error }), request.url));

  if (!hasSupabase) return back("unavailable");
  // Supabase redirects here with error params when a link is expired or already used.
  if (params.get("error") || params.get("error_code")) return back("link");

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");

  let user: User | null = null;
  try {
    const supabase = await userDb();
    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return back("link");
      user = data.user;
    } else if (tokenHash && isAuthLinkType(type)) {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error) return back("link");
      user = data.user;
    } else {
      return back("link");
    }
    if (!user) return back("link");

    await acceptPendingInvites(user.id);
    const employer = await managesAListing(supabase, user.id);
    const admin = isAdminEmail(user.email);

    let destination = next;
    if (!employer) {
      // An admin without a listing goes to admin; anyone else to /sign-in, which says the account
      // manages no listing and offers sign-out.
      const wantsDashboard = next === "/dashboard" || next.startsWith("/dashboard/") || next.startsWith("/dashboard?");
      if (admin && wantsDashboard) destination = ADMIN_HOME;
      else if (!admin) destination = SIGN_IN_PATH;
    }

    const response = NextResponse.redirect(new URL(destination, request.url));
    if (employer) response.cookies.set(EMPLOYER_HINT_COOKIE, "1", employerHintCookieOptions());
    else response.cookies.set(EMPLOYER_HINT_COOKIE, "", { ...employerHintCookieOptions(), maxAge: 0 });
    return response;
  } catch (err) {
    console.error(`[auth] callback failed: ${err instanceof Error ? err.message : String(err)}`);
    return back("link");
  }
}
