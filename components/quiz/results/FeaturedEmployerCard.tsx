"use client";

import { useEffect, useRef } from "react";
import { EmployerCard, type ClaimedEmployerCardProps } from "@/components/ui/EmployerCard";
import { track } from "@/lib/analytics";

export type FeaturedEmployerCardProps = Omit<ClaimedEmployerCardProps, "status" | "onClick"> & {
  /** Employer slug, for the featured_impression and featured_click events. */
  slug: string;
};

/** Counts a featured click for the employer's dashboard stats (app/api/events). Never blocks navigation. */
export function sendFeaturedClick(slug: string): void {
  const body = JSON.stringify({ employer: slug, kind: "featured_click" });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/events", body)) {
      return;
    }
    void fetch("/api/events", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {
    // Stats must never break the click.
  }
}

/**
 * The one paid card in quiz results (SPEC 9.2): EmployerCard `featured`, labeled exactly
 * "Featured employer" by the component, shown first in the employers section and never among the
 * career type matches. Fires featured_impression once when shown and featured_click on click.
 */
export function FeaturedEmployerCard({ slug, ...card }: FeaturedEmployerCardProps) {
  const seen = useRef(false);

  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    track("featured_impression", { employer: slug });
  }, [slug]);

  return (
    <EmployerCard
      {...card}
      status="featured"
      onClick={() => {
        sendFeaturedClick(slug);
        track("featured_click", { employer: slug });
      }}
    />
  );
}
