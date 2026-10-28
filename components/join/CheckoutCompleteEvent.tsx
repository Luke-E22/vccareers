"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";
import type { Tier } from "@/lib/billing/tiers";

/**
 * Sends `checkout_complete` (SPEC 13.4) once per Checkout session from /join/welcome, and
 * `listing_claimed` too when the checkout was for an existing listing. The session id only keys a
 * sessionStorage guard so a reload does not count twice; it is never sent, and neither is the
 * listing (no props on listing_claimed).
 */
export function CheckoutCompleteEvent({ tier, sessionId, claimed = false }: { tier: Tier; sessionId: string; claimed?: boolean }) {
  useEffect(() => {
    const key = `vcc-checkout-complete:${sessionId}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: send the event anyway.
    }
    track("checkout_complete", { tier });
    if (claimed) track("listing_claimed", {});
  }, [tier, sessionId, claimed]);
  return null;
}
