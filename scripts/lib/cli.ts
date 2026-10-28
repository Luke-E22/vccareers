/**
 * Shared CLI plumbing for scripts/seed.ts and scripts/import-sweep.ts: env loading and the
 * service-role client. Kept out of lib/ because lib/supabase/admin.ts is server-only (Next).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Loads .env.local, then .env, from the repo root (variables already set are kept). */
export function loadLocalEnv(root: string = process.cwd()): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(root, name);
    if (!existsSync(file)) continue;
    const before = { ...process.env };
    process.loadEnvFile(file);
    for (const [k, v] of Object.entries(before)) process.env[k] = v;
  }
}

export function serviceClientFromEnv(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example in .env.local), or run with --dry-run.",
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function flags(argv: readonly string[] = process.argv.slice(2)): Set<string> {
  return new Set(argv.filter((a) => a.startsWith("--")));
}
