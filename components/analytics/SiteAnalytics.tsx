"use client";

import { Analytics } from "@vercel/analytics/next";
import { RouteHistory } from "./RouteHistory";
import { scrubAnalyticsEvent } from "./scrub";

/**
 * The root layout's analytics island: Vercel Analytics (cookieless page views and the SPEC 13.4
 * events from lib/analytics track) with the beforeSend scrubber, plus the in-app route history the
 * events use for their source. `enabled` is false off Vercel (see config.ts), so local dev, e2e
 * and `next start` load no analytics script.
 * [CONFIRM: analytics choice, Vercel only or add Plausible (SPEC 15 item 6)]
 */
export function SiteAnalytics({ enabled }: { enabled: boolean }) {
  return (
    <>
      <RouteHistory />
      {enabled ? <Analytics beforeSend={scrubAnalyticsEvent} /> : null}
    </>
  );
}
