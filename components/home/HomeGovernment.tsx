import { StarterSeriesGrid } from "@/components/gov/StarterSeriesGrid";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { GOV_BASE_PATH, type GovAgency, type GovStarterSeries } from "@/lib/data/gov-types";

/** How many starter job families the home band shows, in the catalog's own order. */
export const HOME_STARTER_COUNT = 6;

/**
 * The band intro, built from the agency list so it names only what the catalog has: "We list them
 * for the County of Ventura and 5 cities so far". Only the first sentence when no agency is in the
 * catalog.
 */
export function govIntro(agencies: readonly Pick<GovAgency, "kind" | "available">[]): string {
  const lead = "Public agencies publish every job they have and what it pays, posted or not.";
  const inCatalog = agencies.filter((a) => a.available);
  const county = inCatalog.some((a) => a.kind === "county");
  const cities = inCatalog.filter((a) => a.kind === "city").length;
  const parts = [county ? "the County of Ventura" : null, cities > 0 ? `${cities} ${cities === 1 ? "city" : "cities"}` : null].filter(
    (p): p is string => p !== null,
  );
  if (parts.length === 0) return lead;
  return `${lead} We list them for ${parts.join(" and ")} so far, with the pay from each agency's own schedule.`;
}

/**
 * Home band 4: City and County careers (docs/public-careers/README.md "Pages": "Home gets a City and
 * County band"). A short intro, the first starter job families as the landing's StarterSeriesGrid
 * (with its pay caption), and a ghost Button to /directory/government.
 */
export function HomeGovernment({
  tone,
  agencies,
  starters,
}: {
  tone: BandTone;
  agencies: readonly GovAgency[];
  starters: readonly GovStarterSeries[];
}) {
  const shown = starters.slice(0, HOME_STARTER_COUNT);
  return (
    <Band tone={tone} id="city-and-county" aria-labelledby="city-and-county-title">
      <SectionHeader
        id="city-and-county-title"
        eyebrow="City and County careers"
        title="Good first jobs in government"
        intro={govIntro(agencies)}
        action={
          <Button href={GOV_BASE_PATH} variant="ghost">
            See City and County careers
          </Button>
        }
      />
      {shown.length > 0 ? <StarterSeriesGrid series={shown} /> : null}
    </Band>
  );
}
