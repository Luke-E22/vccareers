import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { env, hasSupabase } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePublicClient } from "@/lib/supabase/server";
import type { Database } from "./database.types";

/** The Supabase client typed with the schema in lib/data/database.types.ts. */
export type Db = SupabaseClient<Database>;

let publicClient: Db | null = null;

/** Cookieless anon client for public reads (RLS applies). One per server process. */
export function publicDb(): Db {
  publicClient ??= createSupabasePublicClient() as unknown as Db;
  return publicClient;
}

/**
 * Service-role client, or null unless the project is fully configured: the URL and anon key
 * (hasSupabase, the same test demo mode and sign-in use) and SUPABASE_SERVICE_ROLE_KEY. A
 * deployment with the service key but no anon key has no sign-in, so it must not read with the
 * service role either. Callers verify the user first (admin pages: requireAdmin, then this).
 */
export function serviceDbOrNull(): Db | null {
  if (!hasSupabase || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createSupabaseAdminClient() as unknown as Db;
}

/** Turns a PostgREST error into an Error that names the lib/data function. */
export function dbError(where: string, error: { message: string; code?: string }): Error {
  return new Error(`lib/data ${where}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
}
