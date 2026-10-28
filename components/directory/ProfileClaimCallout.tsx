import { Building2 } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { directoryClaimHref } from "@/lib/data/directory";

/**
 * The basic listing's closing band: a brand Callout `Work here? Claim this listing` with a primary
 * Button into Join, carrying the employer slug so checkout attaches the claim to this listing.
 */
export function ProfileClaimCallout({ employerSlug }: { employerSlug: string }) {
  return (
    <Band tone="warm" aria-label="Claim this listing">
      <Callout
        variant="brand"
        icon={Building2}
        headingLevel={2}
        title="Work here? Claim this listing"
        body="Members add their logo and description, choose the careers they hire for and post news to students and early-career people here."
        actions={
          <Button href={directoryClaimHref(employerSlug)} variant="primary">
            Claim this listing
          </Button>
        }
      />
    </Band>
  );
}
