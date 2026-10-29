import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import {
  EMPLOYER_HINT_COOKIE,
  PATHNAME_HEADER,
  employerHintCookieOptions,
  anySupabaseEnv,
  isDemoMode,
  requiresSignIn,
  signInPath,
  supabaseEnvConfigured,
} from "@/lib/auth/config";
import { deployTarget } from "@/lib/deploy";

/**
 * Session upkeep for the signed-in parts of the site only (AUTH contract, Phase 5):
 * - refreshes the Supabase session cookies on /dashboard, /admin, /auth and /join/welcome;
 * - sends signed-out visitors of /dashboard and /admin to /sign-in?next=<path> (skipped in demo
 *   mode, where the dashboard shows the read-only Curri demo);
 * - records the path in a request header so requireEmployer() can build `next`;
 * - keeps the `vcc_employer` header hint in step with the session.
 *
 * The matcher is deliberately narrow: public ISR pages, /api routes and static files never run
 * middleware, so their caching is untouched. /sign-in reads the session itself.
 *
 * On Netlify this runs as an Edge Function. The deploy context comes from lib/deploy.ts, whose
 * values next.config.ts writes in at build time (Netlify's CONTEXT is not set at runtime), as are
 * the NEXT_PUBLIC_ Supabase values. VCC_DEMO_MODE and SUPABASE_SERVICE_ROLE_KEY are read at
 * runtime, so they belong in the Netlify UI with a scope that includes Functions (variables in
 * netlify.toml never reach edge functions).
 */
/** Public pages with slugs, matched only when the path has an uppercase letter (see config). */
const CASE_FOLDED = /^\/(?:directory|quiz\/careers|news)\//;

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Slugs are lowercase. Redirect here, before the page, so a non-canonical path never gets an ISR
  // cache entry of its own (on a case-insensitive disk that entry replaced the lowercase page).
  if (CASE_FOLDED.test(pathname) && pathname !== pathname.toLowerCase()) {
    const target = request.nextUrl.clone();
    target.pathname = pathname.toLowerCase();
    return NextResponse.redirect(target, 308);
  }

  const path = `${pathname}${search}`;

  const forward = () => {
    // Built at call time so cookies Supabase refreshed on `request` are forwarded too.
    const headers = new Headers(request.headers);
    headers.set(PATHNAME_HEADER, path);
    return NextResponse.next({ request: { headers } });
  };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || !supabaseEnvConfigured(url, anonKey)) {
    // Demo mode only when no Supabase value is set at all (lib/auth/session.ts isDemo, same rule).
    const demo = isDemoMode({
      supabaseConfigured: anySupabaseEnv(url, anonKey, process.env.SUPABASE_SERVICE_ROLE_KEY),
      deploy: deployTarget(),
      demoFlag: process.env.VCC_DEMO_MODE,
    });
    if (demo || !requiresSignIn(pathname)) {
      return forward();
    }
    // Production without an account system: nobody can be signed in.
    return NextResponse.redirect(new URL(signInPath(path), request.url));
  }

  let response = forward();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = forward();
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // getUser() asks the Auth server, so a revoked session counts as signed out. Do not put code
  // between createServerClient and this call (Supabase SSR guidance).
  let signedIn = false;
  try {
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  } catch {
    signedIn = false;
  }

  const hint = request.cookies.get(EMPLOYER_HINT_COOKIE)?.value === "1";

  if (!signedIn && requiresSignIn(pathname)) {
    const redirect = NextResponse.redirect(new URL(signInPath(path), request.url));
    // Keep whatever Supabase cleared or refreshed.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    if (hint) redirect.cookies.set(EMPLOYER_HINT_COOKIE, "", { ...employerHintCookieOptions(), maxAge: 0 });
    return redirect;
  }

  if (!signedIn && hint) {
    response.cookies.set(EMPLOYER_HINT_COOKIE, "", { ...employerHintCookieOptions(), maxAge: 0 });
  } else if (signedIn && hint) {
    // Renew the 30-day hint while the session lasts.
    response.cookies.set(EMPLOYER_HINT_COOKIE, "1", employerHintCookieOptions());
  }
  return response;
}

export const config = {
  matcher: [
    "/dashboard",
    "/dashboard/:path*",
    "/admin",
    "/admin/:path*",
    "/auth/:path*",
    "/join/welcome",
    // Only paths with an uppercase letter, so lowercase public pages still skip middleware.
    "/((?:directory|quiz/careers|news)/.*[A-Z].*)",
  ],
};
