"use client";

import type { MouseEvent, ReactNode } from "react";
import { track } from "@/lib/analytics";

/**
 * The host of an outbound link for outbound_click (no path, no query), or null when the href is
 * not an http(s) link to another site.
 */
export function outboundLinkHost(href: string, origin: string): string | null {
  try {
    const url = new URL(href, origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.origin === origin) return null;
    return url.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * A plain block that sends outbound_click (SPEC 13.4) when a link inside it leaves the site, so a
 * Server Component can count its outbound links without becoming a client component. Same-site
 * links inside are ignored. Renders one div with the given class, nothing else.
 */
export function OutboundClicks({ employer, className, children }: { employer: string; className?: string; children: ReactNode }) {
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest("a[href]");
    if (!link || !event.currentTarget.contains(link)) return;
    const host = outboundLinkHost(link.getAttribute("href") ?? "", window.location.origin);
    if (host) track("outbound_click", { host, employer });
  };
  return (
    <div className={className} onClick={onClick}>
      {children}
    </div>
  );
}
