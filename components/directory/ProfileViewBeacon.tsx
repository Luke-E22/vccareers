"use client";

import { useEffect, useRef } from "react";
import { inAppReferrer } from "@/components/analytics/route-history";
import { track } from "@/lib/analytics";

/** Employer event kinds a profile sends to /api/events (lib/data/events.ts EMPLOYER_EVENT_KINDS). */
export type ProfileEventKind = "profile_view" | "outbound_click";

/**
 * Posts one employer event to /api/events with navigator.sendBeacon, which survives the page
 * unloading when a visitor follows an outbound link. Falls back to a keepalive fetch. Never throws:
 * analytics must not break the page. No PII: an employer slug and an event kind.
 */
export function sendEmployerEvent(employer: string, kind: ProfileEventKind): void {
  try {
    const body = JSON.stringify({ employer, kind });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      if (navigator.sendBeacon("/api/events", body)) return;
    }
    void fetch("/api/events", { method: "POST", body, keepalive: true }).catch(() => undefined);
  } catch {
    // Ignore: counting a view is never worth an error.
  }
}

type ViewSource = "results" | "directory" | "news" | "featured";
const VIEW_SOURCES: readonly ViewSource[] = ["results", "directory", "news", "featured"];

/**
 * Where the visit came from, for the employer_view event (SPEC 13.4): an explicit `?from=` on
 * the link, else the same-site referrer's section. Null when neither says (a direct visit or a
 * search engine), and then employer_view is not sent, because its `from` has no value for that.
 */
export function profileViewSource(search: string, referrer: string, origin: string): ViewSource | null {
  const explicit = new URLSearchParams(search).get("from");
  if (explicit && (VIEW_SOURCES as readonly string[]).includes(explicit)) return explicit as ViewSource;
  if (!referrer) return null;
  try {
    const ref = new URL(referrer);
    if (ref.origin !== origin) return null;
    if (ref.pathname.startsWith("/quiz/results")) return "results";
    if (ref.pathname === "/news" || ref.pathname.startsWith("/news/")) return "news";
    if (ref.pathname === "/directory" || ref.pathname.startsWith("/directory/")) return "directory";
  } catch {
    return null;
  }
  return null;
}

/**
 * The profile's analytics island. Profiles are ISR pages, so the server render cannot count
 * views: this sends one profile_view beacon (employer_stats_daily) and one employer_view event
 * per page load. Renders nothing.
 */
export function ProfileViewBeacon({ employer }: { employer: string }) {
  const sent = useRef<string | null>(null);
  useEffect(() => {
    // Strict Mode runs effects twice in development; the ref keeps it to one beacon per profile.
    if (sent.current === employer) return;
    sent.current = employer;
    sendEmployerEvent(employer, "profile_view");
    // After a client-side navigation document.referrer is stale (it names the first page of the
    // visit), so the in-app referrer from RouteHistory comes first.
    const { pathname, origin, search } = window.location;
    const referrer = inAppReferrer(pathname, origin) ?? document.referrer;
    const from = profileViewSource(search, referrer, origin);
    if (from) track("employer_view", { slug: employer, from });
  }, [employer]);
  return null;
}
