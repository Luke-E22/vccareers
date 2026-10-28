import { track as vercelTrack } from "@vercel/analytics";

/**
 * Analytics events (SPEC 13.4). Cookieless (Vercel Analytics custom events); no PII ever: no
 * names, emails, answers or free text, only slugs, counts and enums.
 * [CONFIRM: analytics choice, Vercel only or add Plausible (SPEC 15 item 6)]
 * Call from client components only.
 */
export type AnalyticsEvent =
  | { name: "quiz_start"; props: { has_school_code: boolean } }
  | { name: "quiz_block_complete"; props: { block: "interests" | "work_style" | "practical" } }
  | { name: "quiz_complete"; props: { top_slug: string; has_school_code: boolean } }
  | { name: "career_type_view"; props: { slug: string } }
  | { name: "employer_view"; props: { slug: string; from: "results" | "directory" | "news" | "featured" } }
  | { name: "featured_impression"; props: { employer: string } }
  | { name: "featured_click"; props: { employer: string } }
  | { name: "outbound_click"; props: { host: string; employer: string } }
  | { name: "post_view"; props: { slug: string } }
  | { name: "post_click"; props: { slug: string } }
  | { name: "directory_search"; props: { query_length: number; results: number } }
  | { name: "filter_apply"; props: { filter: string } }
  | { name: "join_view"; props: Record<string, never> }
  | { name: "checkout_start"; props: { tier: string; add_on: boolean } }
  | { name: "checkout_complete"; props: { tier: string } }
  | { name: "listing_claimed"; props: Record<string, never> }
  | { name: "newsletter_subscribe"; props: { audience: string } }
  | { name: "school_inquiry"; props: Record<string, never> }
  | { name: "share"; props: { what: "results" | "career_type" | "post"; method: "native" | "copy" } };

export function track<E extends AnalyticsEvent>(name: E["name"], props: E["props"]): void {
  try {
    vercelTrack(name, props as Record<string, string | number | boolean>);
  } catch {
    // Analytics must never break the page.
  }
}

/** Every event name in SPEC 13.4. */
export type AnalyticsEventName = AnalyticsEvent["name"];

/** The props one event takes. */
export type AnalyticsEventProps<N extends AnalyticsEventName> = Extract<AnalyticsEvent, { name: N }>["props"];

/** Where an employer_view came from (SPEC 13.4). */
export const EMPLOYER_VIEW_SOURCES = ["results", "directory", "news", "featured"] as const;
