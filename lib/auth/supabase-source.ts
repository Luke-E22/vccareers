import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { dbError, serviceDbOrNull, type Db } from "@/lib/data/supabase";
import type { ContextSource, EmployerSelfRow } from "./context";

/** The employer columns the authenticated role is granted (never select("*") on employers). */
const EMPLOYER_SELF_COLUMNS =
  "id, slug, name, status, published, summary, description, logo_url, website, careers_url, cities, hq_city, size, industries(slug)";

/** The cookie-bound client, typed. Runs as the signed-in user, so RLS applies. */
export async function userDb(): Promise<Db> {
  return (await createSupabaseServerClient()) as unknown as Db;
}

/**
 * ContextSource over Supabase. Everything is read as the signed-in user (RLS). The two admin-only
 * claim columns, which the authenticated role has no grant for, come from the
 * employer_private_state() function (20261028000400_private_reads.sql), which answers only for an
 * employer the caller manages. No service role in this path (SPEC 5).
 */
export function supabaseContextSource(db: Db): ContextSource {
  return {
    async employerLinks(userId) {
      const { data, error } = await db
        .from("employer_users")
        .select("employer_id, role, accepted_at, created_at")
        .eq("user_id", userId);
      if (error) throw dbError("auth employer_users", error);
      return data;
    },
    async employer(employerId) {
      const { data, error } = await db.from("employers").select(EMPLOYER_SELF_COLUMNS).eq("id", employerId).maybeSingle();
      if (error) throw dbError("auth employers", error);
      if (!data) return null;
      const { industries, ...row } = data as typeof data & { industries: { slug: string } | null };
      const out: EmployerSelfRow = { ...row, industry_slug: industries?.slug ?? null };
      return out;
    },
    async memberships(employerId) {
      const { data, error } = await db
        .from("memberships")
        .select(
          "tier, status, current_period_start, current_period_end, grace_until, cancel_at, stripe_customer_id, stripe_subscription_id, created_at",
        )
        .eq("employer_id", employerId);
      if (error) throw dbError("auth memberships", error);
      return data;
    },
    async privateFields(employerId) {
      const { data, error } = await db.rpc("employer_private_state", { p_employer_id: employerId });
      if (error) throw dbError("auth employer_private_state", error);
      const row = Array.isArray(data) ? data[0] : null;
      return row ? { claim_pending: row.claim_pending, email_domain: row.email_domain } : null;
    },
  };
}

/**
 * Marks the user's pending team invitations accepted (SPEC 10.4 Team): following the emailed link
 * is the acceptance. Editor rows only: only dashboard invites create editor rows, while an owner
 * row with no accepted_at is a purchase held for admin review (lib/billing/webhooks.ts) and must
 * grant nothing until admin approves it. Service role, called only from /auth/callback after the
 * code exchange has verified the user. A no-op without the service role.
 */
export async function acceptPendingInvites(userId: string): Promise<void> {
  const service = serviceDbOrNull();
  if (!service) return;
  const { error } = await service
    .from("employer_users")
    .update({ accepted_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("role", "editor")
    .is("accepted_at", null);
  if (error) console.error(`[auth] accepting invitations failed: ${error.message}`);
}

/** True when the user has an accepted employer_users row (read as the user, RLS). */
export async function managesAListing(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("employer_users")
    .select("employer_id")
    .eq("user_id", userId)
    .not("accepted_at", "is", null)
    .limit(1);
  if (error) {
    console.error(`[auth] reading employer_users failed: ${error.message}`);
    return false;
  }
  return data.length > 0;
}

/**
 * True when the user bought a membership that waits for admin review: an owner row with no
 * accepted_at (read as the user; employer_users_select_own shows a user their own rows).
 */
export async function awaitingOwnerReview(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("employer_users")
    .select("employer_id")
    .eq("user_id", userId)
    .eq("role", "owner")
    .is("accepted_at", null)
    .limit(1);
  if (error) {
    console.error(`[auth] reading employer_users failed: ${error.message}`);
    return false;
  }
  return data.length > 0;
}
