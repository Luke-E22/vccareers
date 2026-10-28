"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Browser client for employer and admin sign-in only. Students never authenticate. */
export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).");
  return createBrowserClient(url, anonKey);
}
