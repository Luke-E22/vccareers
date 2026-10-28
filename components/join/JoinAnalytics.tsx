"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";
import { checkoutEventFromHref } from "./join-model";

/**
 * Join page events (SPEC 13.4): `join_view` once on load, and `checkout_start` (tier, add-on) when
 * a link to /join/checkout is followed. Listens on the document, so the server-rendered
 * PricingTier links need no client code. No PII: only the tier and a boolean.
 */
export function JoinAnalytics() {
  useEffect(() => {
    track("join_view", {});
    function onClick(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!target) return;
      const props = checkoutEventFromHref(target.getAttribute("href") ?? "");
      if (props) track("checkout_start", props);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
