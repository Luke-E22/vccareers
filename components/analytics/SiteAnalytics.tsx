"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackPageview } from "@/lib/analytics";
import type { AnalyticsConfig } from "./config";
import { RouteHistory } from "./RouteHistory";

/** One cookieless page view per App Router pathname, with the scrubbed URL (lib/analytics.ts). */
function Pageviews() {
  const pathname = usePathname();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    // Strict Mode runs effects twice in development; one view per pathname.
    if (!pathname || sent.current === pathname) return;
    sent.current = pathname;
    trackPageview();
  }, [pathname]);
  return null;
}

/**
 * The root layout's analytics island: the in-app route history the events use for their source,
 * and, when a provider is configured (config.ts: Plausible, production only), its script and the
 * page views. Plausible's manual build records nothing on its own; every page view and event
 * comes from lib/analytics.ts with a scrubbed URL. Without a provider (local dev, e2e, deploy
 * previews) no analytics script loads.
 * [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify]
 */
export function SiteAnalytics({ config }: { config: AnalyticsConfig }) {
  return (
    <>
      <RouteHistory />
      {config ? (
        <>
          <Script id="plausible" src={config.src} data-domain={config.domain} strategy="afterInteractive" />
          <Pageviews />
        </>
      ) : null}
    </>
  );
}
