import { analyticsConfig } from "@/components/analytics/config";
import { sendToPlausible, type PlausibleProps } from "@/components/analytics/plausible";
import { scrubAnalyticsEvent } from "@/components/analytics/scrub";

/**
 * Analytics events (SPEC 13.4), provider-agnostic. Cookieless; no PII ever: no names, emails,
 * answers or free text, only slugs, counts and enums. Every page view and event goes through
 * scrubAnalyticsEvent first (components/analytics/scrub.ts: nothing from /admin or /dashboard,
 * results ids become [id], only the site's own query parameters, no emails, no hash), then to the
 * configured provider (components/analytics/config.ts): Plausible when NEXT_PUBLIC_PLAUSIBLE_DOMAIN
 * is set in production, otherwise nothing at all.
 * [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify]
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

/** Every event name in SPEC 13.4. */
export type AnalyticsEventName = AnalyticsEvent["name"];

/** The props one event takes. */
export type AnalyticsEventProps<N extends AnalyticsEventName> = Extract<AnalyticsEvent, { name: N }>["props"];

/** Where an employer_view came from (SPEC 13.4). */
export const EMPLOYER_VIEW_SOURCES = ["results", "directory", "news", "featured"] as const;

/** The scrubbed URL of the current page, or null when nothing may be sent (no provider, blocked page). */
function currentPageUrl(): string | null {
  if (typeof window === "undefined" || analyticsConfig() === null) return null;
  return scrubAnalyticsEvent({ url: window.location.href })?.url ?? null;
}

/** One SPEC 13.4 event, with the current page's scrubbed URL. */
export function track<E extends AnalyticsEvent>(name: E["name"], props: E["props"]): void {
  try {
    const url = currentPageUrl();
    if (url === null) return;
    sendToPlausible(window, name, { u: url, props: props as PlausibleProps });
  } catch {
    // Analytics must never break the page.
  }
}

/** A cookieless page view of the current page, with its scrubbed URL (SiteAnalytics sends one per route). */
export function trackPageview(): void {
  try {
    const url = currentPageUrl();
    if (url === null) return;
    sendToPlausible(window, "pageview", { u: url });
  } catch {
    // Analytics must never break the page.
  }
}
