import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";

export const CLOSING_CTA_ID = "join-cta";

/**
 * Home band 7, the page's one `surface-ink` band (brand patterns.md "Home" 6): the ink Callout for
 * employers, `Hire local. Get listed.`, with an accent `Join` and an on-ink `See membership`, both
 * to /join. The band carries `vcc-on-ink`, so focus rings switch to focus-on-dark.
 */
export function HomeClosingCta() {
  return (
    <Band tone="ink" id={CLOSING_CTA_ID} aria-label="For employers">
      <Callout
        variant="ink"
        headingLevel={2}
        title="Hire local. Get listed."
        body="Members get a full directory profile, post news and show up ahead of basic listings in quiz results when they hire for a taker's top career types."
        actions={
          <>
            <Button href="/join" variant="accent">
              Join
            </Button>
            <Button href="/join#tiers" variant="on-ink">
              See membership
            </Button>
          </>
        }
        // The band is already the ink ground: drop the side padding so the text lines up with the other bands.
        className="px-0"
      />
    </Band>
  );
}
