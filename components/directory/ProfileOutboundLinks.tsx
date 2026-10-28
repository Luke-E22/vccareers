"use client";

import { Button } from "@/components/ui/Button";
import { track } from "@/lib/analytics";
import { sendEmployerEvent } from "./ProfileViewBeacon";

/** The host of an outbound URL for the outbound_click event (no path, no query: never PII). */
export function outboundHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export interface ProfileOutboundLinksProps {
  /** Employer slug, for the beacon and the event. */
  employer: string;
  /** http(s) only; the page drops anything else before it gets here. */
  website: string | null;
  careersUrl: string | null;
}

/**
 * The profile header's outbound links: a secondary Button to the employer's website and, when the
 * listing has one, a primary Button to its careers page (on the right of the pair, as the Button
 * README asks). Each click sends an outbound_click beacon (employer_stats_daily) and the
 * outbound_click analytics event. Links open in the same tab; nofollow because member listings are
 * paid (Google's guidance for paid directory links), and basic listings follow the same rule.
 */
export function ProfileOutboundLinks({ employer, website, careersUrl }: ProfileOutboundLinksProps) {
  if (!website && !careersUrl) return null;
  const onOut = (url: string) => () => {
    sendEmployerEvent(employer, "outbound_click");
    track("outbound_click", { host: outboundHost(url), employer });
  };
  return (
    <div className="flex flex-wrap gap-3">
      {website ? (
        <Button href={website} variant="secondary" rel="nofollow" externalIcon onClick={onOut(website)}>
          Visit website
        </Button>
      ) : null}
      {careersUrl ? (
        <Button href={careersUrl} variant="primary" rel="nofollow" externalIcon onClick={onOut(careersUrl)}>
          Visit careers page
        </Button>
      ) : null}
    </div>
  );
}
