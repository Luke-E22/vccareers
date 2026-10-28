import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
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
 * Service-role client, or null when SUPABASE_SERVICE_ROLE_KEY is not set. Used by lib/data only
 * for the featured placement list, which RLS keeps from anon (see getActiveFeaturedPlacements).
 */
export function serviceDbOrNull(): Db | null {
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createSupabaseAdminClient() as unknown as Db;
}

/** Turns a PostgREST error into an Error that names the lib/data function. */
export function dbError(where: string, error: { message: string; code?: string }): Error {
  return new Error(`lib/data ${where}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
}
