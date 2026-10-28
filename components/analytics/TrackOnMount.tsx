"use client";

import { useEffect, useRef } from "react";
import { track, type AnalyticsEvent, type AnalyticsEventName, type AnalyticsEventProps } from "@/lib/analytics";

/**
 * Sends one SPEC 13.4 event when it first renders, for a Server Component or a success state that
 * has no handler of its own (for example `school_inquiry` when the school inquiry form's success
 * Callout replaces the form). Once per mount, also under Strict Mode. Renders nothing. Props must be
 * enums, slugs or counts: never names, emails or free text.
 */
export function TrackOnMount<N extends AnalyticsEventName>({ name, props }: { name: N; props: AnalyticsEventProps<N> }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    // The props type is tied to the name above; track itself takes any event of the union.
    track<AnalyticsEvent>(name, props as AnalyticsEvent["props"]);
    // Once per mount: later prop changes are the same event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
