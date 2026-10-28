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

/**
 * Keyed hash of a value (an IP or email) so rate limit keys never store it in the clear. HMAC with a
 * server secret, so the short IPv4 space cannot be reversed by hashing every address. Falls back to
 * a plain SHA-256 only when no secret is configured (local development).
 */
export async function hashKeyPart(value: string): Promise<string> {
  const secret = env.RATE_LIMIT_SECRET;
  const data = new TextEncoder().encode(value);
  let bytes: ArrayBuffer;
  if (secret) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    bytes = await crypto.subtle.sign("HMAC", key, data);
  } else {
    bytes = await crypto.subtle.digest("SHA-256", data);
  }
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
