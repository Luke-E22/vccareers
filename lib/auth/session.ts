import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { hasSupabase } from "@/lib/env";
import { ADMIN_HOME, DEFAULT_NEXT, DEMO_WRITE_ERROR, PATHNAME_HEADER, isAdminEmail, isDemoMode, safeNextPath, signInPath } from "./config";
import { buildEmployerContext } from "./context";
import { demoEmployerContext } from "./demo";
import { supabaseContextSource, userDb } from "./supabase-source";
import type { EmployerContext, EmployerRole, SessionUser } from "./types";

/**
 * Server-side session API (AUTH contract, Phase 5). Employer users and admins sign in with a
 * magic link (app/sign-in); students never do. Service-role work happens only in Server Actions
 * and route handlers, after one of these has verified the caller.
 */

export type { EmployerContext, EmployerRole, EmployerSummary, MembershipSummary, SessionUser } from "./types";
export { DEMO_WRITE_ERROR, isAdminEmail } from "./config";

/** Demo mode: no Supabase configured and not the production deployment (see lib/auth/config.ts). */
export function isDemo(): boolean {
  return isDemoMode({ supabaseConfigured: hasSupabase, vercelEnv: process.env.VERCEL_ENV });
}

function isMissingSession(error: { name?: string; message?: string }): boolean {
  return error.name === "AuthSessionMissingError" || /session missing/i.test(error.message ?? "");
}

/**
 * The signed-in Supabase user, verified with the Auth server (getUser, not the unverified cookie
 * session). Null when signed out, in demo mode, or when Supabase is not configured. Cached per
 * request.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (!hasSupabase) return null;
  try {
    const supabase = await userDb();
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      if (!isMissingSession(error)) console.error(`[auth] getUser failed: ${error.message}`);
      return null;
    }
    if (!data.user) return null;
    return { id: data.user.id, email: (data.user.email ?? "").trim().toLowerCase() };
  } catch (err) {
    console.error(`[auth] getUser threw: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
});

/**
 * The signed-in user's employer, role and membership, or null (signed out, or the user manages no
 * listing). In demo mode: the read-only Curri context with `demo: true`. Cached per request.
 */
export const getEmployerContext = cache(async (): Promise<EmployerContext | null> => {
  if (isDemo()) return demoEmployerContext();
  const user = await getSessionUser();
  if (!user) return null;
  return buildEmployerContext(user, supabaseContextSource(await userDb()));
});

/** The path being served, from the header middleware sets (a safe relative path, or `fallback`). */
export async function currentPath(fallback: string = DEFAULT_NEXT): Promise<string> {
  const value = (await headers()).get(PATHNAME_HEADER);
  return safeNextPath(value, fallback);
}

/**
 * The employer context, or a redirect to `/sign-in?next=<path>`. `next` defaults to the path
 * middleware recorded for this request, so a page can call `await requireEmployer()` bare.
 * A signed-in user with no listing is sent to /sign-in too, which explains that and offers
 * sign-out instead of redirecting back (no loop).
 */
export async function requireEmployer(next?: string): Promise<EmployerContext> {
  const context = await getEmployerContext();
  if (context) return context;
  redirect(signInPath(next ?? (await currentPath())));
}

/** The admin user when the signed-in email is on ADMIN_EMAILS, otherwise null. For Server Actions and route handlers. */
export async function getAdminUser(): Promise<SessionUser | null> {
  const user = await getSessionUser();
  return user && isAdminEmail(user.email) ? user : null;
}

/**
 * The admin user (SPEC 10.5: Supabase Auth plus ADMIN_EMAILS). Signed out: redirect to sign-in
 * with `next`. Signed in but not on the list: 404, so /admin does not advertise itself.
 * Admins also need a Supabase Auth account, since sign-in never creates one.
 * [CONFIRM: invite each ADMIN_EMAILS address in Supabase Auth once the project exists]
 */
export async function requireAdmin(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(signInPath(next ?? (await currentPath(ADMIN_HOME))));
  if (!isAdminEmail(user.email)) notFound();
  return user;
}

export type EmployerWriteCheck = { ok: true; context: EmployerContext } | { ok: false; error: string };

/** Message when a write comes from someone who is no longer signed in. */
export const SIGNED_OUT_WRITE_ERROR = "Your session has ended. Sign in again, then save your changes.";
/** Message when an editor tries an owner-only action (billing, team). */
export const OWNER_ONLY_ERROR = "Only the account owner can do this. Ask them to make the change.";

/**
 * The guard every employer write (Server Action or route handler) starts with: a verified,
 * non-demo context, and the owner role when `role: "owner"` is asked for. In demo mode it returns
 * DEMO_WRITE_ERROR, so nothing is saved.
 */
export async function employerForWrite({ role }: { role?: EmployerRole } = {}): Promise<EmployerWriteCheck> {
  const context = await getEmployerContext();
  if (!context) return { ok: false, error: SIGNED_OUT_WRITE_ERROR };
  if (context.demo) return { ok: false, error: DEMO_WRITE_ERROR };
  if (role === "owner" && context.role !== "owner") return { ok: false, error: OWNER_ONLY_ERROR };
  return { ok: true, context };
}
