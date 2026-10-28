import "server-only";

import { hasSupabase, env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Fixed-window rate limit for forms and event endpoints (SPEC 5: honeypot + rate limit, no
 * CAPTCHA). Uses the rate_limit_hit RPC when Supabase is configured; otherwise an in-memory
 * window, which is enough for local development. Keys must not contain PII: hash anything
 * derived from a person (see hashKeyPart).
 */
const memory = new Map<string, { windowStart: number; count: number }>();

export async function allowRequest(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  if (hasSupabase && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const { data, error } = await createSupabaseAdminClient().rpc("rate_limit_hit", {
        p_key: key,
        p_window_seconds: windowSeconds,
        p_limit: limit,
      });
      if (!error && typeof data === "boolean") return data;
    } catch {
      // Fall through to the in-memory window rather than blocking a real user.
    }
  }
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000;
  const entry = memory.get(key);
  if (!entry || entry.windowStart !== windowStart) {
    memory.set(key, { windowStart, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

/** SHA-256 hex of a value (an IP or email) so rate limit keys never store it in the clear. */
export async function hashKeyPart(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
