/**
 * Auth constants and pure helpers (SPEC 5 "Supabase Auth (magic link) for employer users and
 * admins only", SPEC 10.5). Shared by middleware (edge runtime), route handlers, Server Actions
 * and client components, so this file has no server-only imports and parses no env at import.
 */
import type { DeployTarget } from "@/lib/deploy";

/** Non-HttpOnly hint cookie: "1" while an employer user is signed in. The header reads it on the client. */
export const EMPLOYER_HINT_COOKIE = "vcc_employer";
/** 30 days. Middleware renews it on dashboard visits while the Supabase session lasts. */
export const EMPLOYER_HINT_MAX_AGE = 60 * 60 * 24 * 30;

/** Request header middleware sets to the path being served, so requireEmployer() can build `next`. */
export const PATHNAME_HEADER = "x-vcc-pathname";

export const SIGN_IN_PATH = "/sign-in";
export const AUTH_CALLBACK_PATH = "/auth/callback";
export const SIGN_OUT_PATH = "/auth/sign-out";
/** Where a signed-in employer goes when no (safe) `next` was given. */
export const DEFAULT_NEXT = "/dashboard";
export const ADMIN_HOME = "/admin";

/** What every write action returns in demo mode (the AUTH contract wording, exactly). */
export const DEMO_WRITE_ERROR = "Demo mode: no account system is connected, so nothing is saved.";

/**
 * What a listing write (edit, logo, career types, team invite) returns while the employer's claim
 * waits for admin review (SPEC 10.2 step 3; RLS refuses the write too).
 */
export const CLAIM_PENDING_WRITE_ERROR = "Your claim is waiting for review. You can edit the listing once we confirm it.";

/** Paths that need a signed-in user. /join/welcome and /auth only refresh the session. */
const PROTECTED_PREFIXES = ["/dashboard", "/admin"] as const;

/** True when both public Supabase values are present (blank counts as missing, like lib/env). */
export function supabaseEnvConfigured(url: string | undefined, anonKey: string | undefined): boolean {
  return Boolean(url && url.trim() && anonKey && anonKey.trim());
}

/**
 * True when any of the Supabase values is set (blank counts as missing). Demo mode needs all of
 * them missing: a half-configured deployment (say the URL and the service role key without the
 * anon key) is never a demo, so the demo admin can never meet a working service role client.
 */
export function anySupabaseEnv(...values: ReadonlyArray<string | undefined>): boolean {
  return values.some((v) => Boolean(v && v.trim()));
}

/**
 * Demo mode: no Supabase value is set at all, and this is development, a preview, or a server
 * started with VCC_DEMO_MODE=1. Never on the production deployment (Netlify CONTEXT=production, or
 * VERCEL_ENV=production), even with the flag. A production build with no host context (next start,
 * CI e2e) is a demo only with the flag. The dashboard then shows a read-only demo context for the
 * seeded member Curri, and every write returns DEMO_WRITE_ERROR.
 */
export function isDemoMode({
  supabaseConfigured,
  deploy,
  demoFlag,
}: {
  supabaseConfigured: boolean;
  /** lib/deploy.ts deployTarget(). */
  deploy: DeployTarget;
  /** process.env.VCC_DEMO_MODE: "1" opts a production-mode server into demo mode (local e2e, CI). */
  demoFlag?: string | undefined;
}): boolean {
  if (supabaseConfigured) return false;
  if (deploy.context === "production" && deploy.host !== null) return false;
  // Secure by default: a production build without a host context (next start, Docker) needs the
  // explicit flag. next dev and Netlify deploy previews and branch deploys are demos without it.
  return deploy.context === "development" || deploy.context === "preview" || demoFlag === "1";
}

function pathOf(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** /dashboard and /admin (and everything under them) need a signed-in user. */
export function requiresSignIn(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathOf(pathname, prefix));
}

function isAuthFlowPath(pathname: string): boolean {
  return pathOf(pathname, SIGN_IN_PATH) || pathOf(pathname, "/auth");
}

const PROBE_ORIGIN = "http://vcc.invalid";

/**
 * A same-site path to send someone after sign-in, or `fallback`. Rejects absolute and
 * protocol-relative URLs (`//evil.com`, `/\evil.com`), control characters, very long values and
 * the sign-in and /auth paths themselves (which would loop).
 */
export function safeNextPath(raw: unknown, fallback: string = DEFAULT_NEXT): string {
  if (typeof raw !== "string") return fallback;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.length > 512) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== PROBE_ORIGIN) return fallback;
  if (isAuthFlowPath(url.pathname)) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `/sign-in?next=<path>` (the path made safe first). */
export function signInPath(next?: string, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ next: safeNextPath(next), ...extra });
  return `${SIGN_IN_PATH}?${params.toString()}`;
}

/**
 * The ADMIN_EMAILS list: comma, semicolon or whitespace separated, trimmed, lowercased, and only
 * entries that look like an address. Duplicates are dropped.
 */
export function parseAdminEmails(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const out = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) out.add(email);
  }
  return [...out];
}

/**
 * True when the email is on ADMIN_EMAILS (read at call time, server only: the variable is not
 * public, so this is always false in a client bundle). Matching ignores case and surrounding
 * space and never matches a blank email.
 */
export function isAdminEmail(email: string | null | undefined, raw: string | undefined = process.env.ADMIN_EMAILS): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return parseAdminEmails(raw).includes(normalized);
}

/** True when a `document.cookie` string carries the employer hint cookie set to "1". */
export function hasEmployerHint(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(";").some((part) => part.trim() === `${EMPLOYER_HINT_COOKIE}=1`);
}

/** Cookie options for the hint. Not HttpOnly on purpose: it holds no secret, only "1". */
export function employerHintCookieOptions(production: boolean = process.env.NODE_ENV === "production") {
  return {
    path: "/",
    sameSite: "lax" as const,
    secure: production,
    httpOnly: false,
    maxAge: EMPLOYER_HINT_MAX_AGE,
  };
}

/** Email link types /auth/callback accepts with a `token_hash` (Supabase verifyOtp). */
export const AUTH_LINK_TYPES = ["email", "magiclink", "invite", "signup", "email_change"] as const;
export type AuthLinkType = (typeof AUTH_LINK_TYPES)[number];

export function isAuthLinkType(value: unknown): value is AuthLinkType {
  return typeof value === "string" && (AUTH_LINK_TYPES as readonly string[]).includes(value);
}

/**
 * The /auth/callback URL for an email link.
 *
 * - Without `tokenHash`: the `emailRedirectTo` for signInWithOtp. Supabase appends `?code=` (PKCE),
 *   which only works in the browser that asked for the link.
 * - With `tokenHash`: a link that works on any device, for emails the app sends itself. Build it
 *   from `auth.admin.generateLink()`'s `properties.hashed_token` (the webhook's new-owner email,
 *   team invites). Do not email generateLink's `action_link`: it lands with the session in the URL
 *   fragment, which a server route cannot read.
 */
export function authCallbackUrl(
  origin: string,
  { next, tokenHash, type }: { next?: string; tokenHash?: string; type?: AuthLinkType } = {},
): string {
  const url = new URL(AUTH_CALLBACK_PATH, origin);
  if (tokenHash) {
    url.searchParams.set("token_hash", tokenHash);
    url.searchParams.set("type", type ?? "magiclink");
  }
  url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}

/**
 * The origin for links in auth emails and Stripe return URLs. `siteUrl` wins when the caller
 * passes it (lib/env pinnedSiteUrl: the checked site URL on a host's production deployment,
 * undefined elsewhere). Otherwise the request's own host (local dev on any port, Netlify deploy
 * previews), then `fallbackUrl` (lib/env siteUrl: the deploy's own address, or
 * https://venturacountycareers.com in production), then the dev default. Supabase only redirects to URLs on its
 * Redirect URLs allowlist, so a forged Host header cannot send a magic link elsewhere. [CONFIRM: add
 * <origin>/auth/callback for production, Netlify deploy previews (https://deploy-preview-*--<site>.netlify.app)
 * and branch deploys to the Supabase Auth Redirect URLs allowlist]
 */
export function resolveOrigin({
  siteUrl,
  host,
  forwardedHost,
  forwardedProto,
  fallbackUrl,
}: {
  siteUrl?: string;
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
  fallbackUrl?: string;
}): string {
  if (siteUrl) return new URL(siteUrl).origin;
  const requestHost = (forwardedHost ?? host ?? "").split(",")[0]?.trim();
  if (requestHost && /^[a-z0-9.-]+(:\d+)?$/i.test(requestHost)) {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(requestHost);
    const proto = forwardedProto?.split(",")[0]?.trim() || (local ? "http" : "https");
    return `${proto === "http" ? "http" : "https"}://${requestHost}`;
  }
  if (fallbackUrl) {
    try {
      return new URL(fallbackUrl).origin;
    } catch {
      // Not a URL: use the dev default.
    }
  }
  return "http://localhost:3400";
}
