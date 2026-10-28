import "server-only";

import { hasSupabase, env } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Employer events: the raw input for employer_stats_daily (SPEC 7, 10.4). No PII: an employer, a
 * kind and optionally a news post. Writes use the service role (employer_events is service-only).
 * Without Supabase (seed mode) events are dropped. Logging never throws into a page.
 */
export const EMPLOYER_EVENT_KINDS = [
  "profile_view",
  "results_appearance",
  "featured_appearance",
  "featured_click",
  "outbound_click",
  "post_view",
  "post_click",
] as const;

export type EmployerEventKind = (typeof EMPLOYER_EVENT_KINDS)[number];

export interface EmployerEventInput {
  employerSlug: string;
  kind: EmployerEventKind;
  newsPostId?: string | null;
}

export function isEmployerEventKind(value: unknown): value is EmployerEventKind {
  return typeof value === "string" && (EMPLOYER_EVENT_KINDS as readonly string[]).includes(value);
}

export async function recordEmployerEvents(events: readonly EmployerEventInput[]): Promise<void> {
  if (events.length === 0 || !hasSupabase || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const db = createSupabaseAdminClient();
    const slugs = [...new Set(events.map((e) => e.employerSlug))];
    const { data: employers, error } = await db.from("employers").select("id, slug").in("slug", slugs);
    if (error || !employers) return;
    const idBySlug = new Map(employers.map((e) => [e.slug as string, e.id as string]));
    const rows = events
      .filter((e) => idBySlug.has(e.employerSlug))
      .map((e) => ({ employer_id: idBySlug.get(e.employerSlug)!, kind: e.kind, news_post_id: e.newsPostId ?? null }));
    if (rows.length > 0) await db.from("employer_events").insert(rows);
  } catch (err) {
    console.error("recordEmployerEvents failed", err);
  }
}
