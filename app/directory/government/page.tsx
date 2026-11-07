import { Suspense } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { AgencyList } from "@/components/gov/AgencyList";
import { GovBreadcrumbJsonLd, GovBreadcrumbs, govTrail } from "@/components/gov/GovBreadcrumbs";
import { GovSearchForm } from "@/components/gov/GovSearchForm";
import { HowToRead } from "@/components/gov/GoodToKnow";
import { GovQuizCallout, GovQuizLink } from "@/components/gov/GovQuizPrompts";
import { SearchParamsForward } from "@/components/gov/SearchParamsForward";
import { StarterSeriesGrid } from "@/components/gov/StarterSeriesGrid";
import { GOV_SEARCH_PATH, formatCount } from "@/components/gov/format";
import { getGovAgencies, getStarterSeries } from "@/lib/data/gov";
import { GOV_BASE_PATH } from "@/lib/data/gov-types";
import { pageMetadata } from "@/lib/seo/metadata";

/** ISR: the catalog changes when an agency posts a new pay schedule, so hourly is plenty. */
export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "City and County careers in Ventura County",
  description:
    "Every job at the County of Ventura and the cities in it, with the pay from each agency's own schedule and the jobs that lead to it, posted or not.",
  path: GOV_BASE_PATH,
});

/** "The County of Ventura and 10 cities." from the agency list. */
function agencyCountLine(agencies: readonly { kind: string }[]): string {
  const counties = agencies.filter((a) => a.kind === "county").length;
  const cities = agencies.filter((a) => a.kind === "city").length;
  const parts = [counties === 1 ? "The County of Ventura" : `${counties} counties`, `${cities} ${cities === 1 ? "city" : "cities"}`];
  return `${parts.join(" and ")}.`;
}

/**
 * /directory/government: City and County careers (docs/public-careers/README.md "Pages"). Static:
 * the search is a GET form to /directory/government/search, which renders the results.
 */
export default async function GovernmentPage() {
  const [agencies, starters] = await Promise.all([getGovAgencies(), getStarterSeries()]);
  const available = agencies.filter((a) => a.available);
  const total = available.reduce((n, a) => n + a.classCount, 0);
  const crumbs = govTrail();

  return (
    <>
      <GovBreadcrumbJsonLd items={crumbs} />
      <Suspense fallback={null}>
        <SearchParamsForward to={GOV_SEARCH_PATH} />
      </Suspense>

      <Band tone="surface" aria-labelledby="gov-heading">
        <div className="flex flex-col gap-8 md:gap-10">
          <GovBreadcrumbs items={crumbs} />
          <div className="flex max-w-measure flex-col gap-4">
            <h1 id="gov-heading" className="type-h1 text-ink">
              <span className="vcc-highlight">City and County</span> careers
            </h1>
            <p className="type-body-lg text-ink-muted">
              Public agencies publish every job they have and what it pays. So you can see the jobs to build toward,
              whether they are hiring right now or not.
            </p>
          </div>
          <GovSearchForm
            total={total}
            agencies={available.map((a) => ({ value: a.slug, label: a.name }))}
            series_options={starters.map((s) => ({ value: s.slug, label: s.name }))}
          />
          <div className="flex flex-col gap-2">
            <p className="type-body-sm text-ink-muted">
              {`${formatCount(total)} jobs at ${available.length} agencies, with pay from each agency's own schedule.`}
            </p>
            <GovQuizLink />
          </div>
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="starter-heading">
        <SectionHeader
          id="starter-heading"
          eyebrow={`${starters.length} job families`}
          title="Good first jobs in government"
          intro="These job families are at three or more agencies here. Each card shows where you can find it and what its entry job starts at."
        />
        <StarterSeriesGrid series={starters} />
        <GovQuizCallout className="mt-10" />
      </Band>

      <Band tone="surface" aria-labelledby="agencies-heading">
        <SectionHeader
          id="agencies-heading"
          eyebrow={`${agencies.length} agencies`}
          title="Agencies"
          intro={`${agencyCountLine(agencies)} Pick one to see every job it has, grouped into job families.`}
        />
        <div className="flex flex-col gap-10">
          <AgencyList agencies={agencies} />
          <HowToRead />
        </div>
      </Band>
    </>
  );
}
