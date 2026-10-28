import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { industryDirectoryHref, industryTrail } from "@/lib/data/directory";
import type { Industry } from "@/lib/data/types";
import { ProfileBreadcrumbs } from "./ProfileBreadcrumbs";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The industry page's header band: breadcrumb, eyebrow with the live counts, the industry name as
 * h1 with the page's one `.vcc-highlight` phrase, its description, and a secondary Button into
 * the directory filtered to this industry.
 */
export function IndustryHeader({
  industry,
  employerCount,
  careerTypeCount,
}: {
  industry: Industry;
  employerCount: number;
  careerTypeCount: number;
}) {
  return (
    <Band tone="surface" aria-labelledby="industry-name">
      <ProfileBreadcrumbs items={industryTrail(industry)} className="mb-6" />
      <SectionHeader
        as="h1"
        id="industry-name"
        flush
        eyebrow={`Industry · ${plural(employerCount, "employer", "employers")} · ${plural(careerTypeCount, "career type", "career types")}`}
        title={
          <>
            {industry.name} <span className="vcc-highlight">in Ventura County</span>
          </>
        }
        intro={industry.description ?? undefined}
        action={
          employerCount > 0 ? (
            <Button href={industryDirectoryHref(industry.slug)} variant="secondary">
              Search this industry
            </Button>
          ) : undefined
        }
      />
    </Band>
  );
}
