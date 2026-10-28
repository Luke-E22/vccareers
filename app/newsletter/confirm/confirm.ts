import "server-only";

import { env, hasSupabase } from "@/lib/env";
import { serviceDbOrNull } from "@/lib/data/supabase";
import { verifyConfirmToken } from "@/lib/newsletter";

/**
 * The second step of the newsletter double opt-in (SPEC 13.6). Opening the emailed link only
 * checks the token (checkConfirmToken); the address is confirmed when the person presses the
 * Confirm button, which posts the token to confirmSubscription. Email link scanners open links
 * with GET, so a GET never confirms anyone. The token never reaches logs.
 */

/** What /newsletter/confirmed explains. */
export type ConfirmStatus = "confirmed" | "expired" | "invalid" | "unavailable";

/** The secret and the service role client, or null when confirming is impossible here (seed mode). */
function confirmDeps() {
  const secret = env.NEWSLETTER_SECRET;
  const db = hasSupabase ? serviceDbOrNull() : null;
  return secret && db ? { secret, db } : null;
}

/**
 * Checks a token's signature and expiry without writing anything. "valid" means the page can show
 * the Confirm button.
 */
export async function checkConfirmToken(token: unknown): Promise<"valid" | Exclude<ConfirmStatus, "confirmed">> {
  const deps = confirmDeps();
  if (!deps) {
    console.info("[newsletter] confirm link opened without Supabase or NEWSLETTER_SECRET; nothing to confirm");
    return "unavailable";
  }
  const result = await verifyConfirmToken(typeof token === "string" ? token : null, deps.secret);
  if (result.ok) return "valid";
  return result.reason === "expired" ? "expired" : "invalid";
}

/**
 * Verifies the token again and sets subscribers.confirmed with the service role. A row that was
 * deleted or unsubscribed is not confirmed.
 */
export async function confirmSubscription(token: unknown): Promise<ConfirmStatus> {
  const deps = confirmDeps();
  if (!deps) {
    console.info("[newsletter] confirm posted without Supabase or NEWSLETTER_SECRET; nothing to confirm");
    return "unavailable";
  }
  const result = await verifyConfirmToken(typeof token === "string" ? token : null, deps.secret);
  if (!result.ok) return result.reason === "expired" ? "expired" : "invalid";

  const { data, error } = await deps.db
    .from("subscribers")
    .update({ confirmed: true })
    .eq("id", result.subscriberId)
    .is("unsubscribed_at", null)
    .select("id");
  if (error) {
    console.error("[newsletter] confirm failed", error.message);
    return "unavailable";
  }
  return data.length > 0 ? "confirmed" : "invalid";
}

/** Where each outcome lands. */
export function confirmedPath(status: ConfirmStatus): string {
  return `/newsletter/confirmed?status=${status}`;
}
