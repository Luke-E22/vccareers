import type { Metadata } from "next";
import { MessageSquareWarning } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { AgencyPaySources } from "@/components/about/AgencyPaySources";
import { DatasetFacts, longDate, monthYear } from "@/components/about/DatasetFacts";
import { CORRECTION_HREF } from "@/components/about/links";
import { loadDataSources } from "@/components/about/sources";
import { getGovAgencies } from "@/lib/data/gov";
import { EDUCATION_LABEL } from "@/lib/format";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Data and sources",
  description:
    "Where every pay figure, job opening count and interest profile on VC Careers comes from, what median and entry pay mean, and how often we update.",
  path: "/about/data",
});


const LIST = "flex max-w-measure list-disc flex-col gap-3 pl-6 marker:text-ink-muted";

/** "5.96%" from a percent value. */
function pct(n: number): string {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

/** "A, B or C". */
function orList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

/**
 * /about/data (SPEC 6 static, SPEC 12): where every number comes from. Releases, dates, rules and
 * the O*NET credit line are read from data/sources/ (components/about/sources.ts) and the agency
 * pay schedules from getGovAgencies when the page is built, so a data refresh updates this page
 * with no code change.
 */
export default async function DataPage() {
  const sources = loadDataSources();
  const agencies = await getGovAgencies();
  const { oews, projections: proj, onet } = sources;
  const span = `${proj.fromYear} to ${proj.toYear}`;

  return (
    <>
      <JsonLdScript
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "About", path: "/about" },
          { name: "Data and sources", path: "/about/data" },
        ])}
      />

      <Band tone="surface" aria-labelledby="data-title">
        <SectionHeader
          as="h1"
          id="data-title"
          eyebrow="About"
          title={
            <>
              Where <span className="vcc-highlight">our numbers</span> come from
            </>
          }
          intro="Every pay figure and job count on VC Careers comes from a public source, and each one has a date. When we do not have a number, we say so instead of guessing."
          flush
        />
      </Band>

      <Band tone="warm" aria-labelledby="pay-title">
        <SectionHeader
          id="pay-title"
          eyebrow="Pay"
          title="Pay for each career type"
          intro="Pay on career type pages and in quiz results is for Ventura County, from the state's wage survey."
        />
        <div className="grid gap-10 lg:grid-cols-2">
          <DatasetFacts
            source={oews}
            asOf={{ label: "Wages as of", value: longDate(oews.asOf) }}
            extra={[{ label: "Jobs counted in", value: oews.employmentPeriod }]}
            testId="source-oews"
          />
          <div className="flex max-w-measure flex-col gap-4">
            <h3 className="type-h4 text-ink">What the pay numbers mean</h3>
            <ul className={`${LIST} type-body text-ink`}>
              <li>
                <strong>Median pay</strong> is the middle. Half of the workers in that job in Ventura County earn more,
                and half earn less.
              </li>
              <li>
                <strong>Entry pay</strong> is the 25th percentile. A quarter of workers in that job in the county earn
                less, and three quarters earn more.
              </li>
              <li>Pay is per year, for people paid a wage or salary.</li>
            </ul>
          </div>
        </div>
      </Band>

      <Band tone="surface" aria-labelledby="openings-title">
        <SectionHeader
          id="openings-title"
          eyebrow="Openings and demand"
          title="Openings, in demand and paid training"
          intro={`These come from the state's job projections for Ventura County, ${span}.`}
        />
        <div className="grid gap-10 lg:grid-cols-2">
          <DatasetFacts
            source={proj}
            asOf={{ label: "Projection years", value: span }}
            testId="source-projections"
          />
          <dl className="flex max-w-measure flex-col gap-5" data-testid="projection-rules">
            <div className="flex flex-col gap-1">
              <dt className="type-h4 text-ink">Openings a year</dt>
              <dd className="type-body text-ink">
                All the openings from {span} divided by {proj.years}. Openings count people who leave the workforce,
                people who move to a different kind of job, and new jobs.
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="type-h4 text-ink">In demand</dt>
              <dd className="type-body text-ink">
                {proj.inDemandMinOpenings !== null ? (
                  <>
                    Both of these are true: the job grows at least as fast as all jobs in the county ({pct(proj.allJobsGrowthPct)}{" "}
                    from {span}), and it has at least {proj.inDemandMinOpenings} openings a year.
                  </>
                ) : (
                  proj.inDemandRule
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="type-h4 text-ink">Paid training</dt>
              <dd className="type-body text-ink">
                {proj.paidTrainingCategories.length > 0 ? (
                  <>
                    The usual training for the job, as the state lists it, is{" "}
                    {orList(proj.paidTrainingCategories.map((c) => c.toLowerCase()))}. In these you learn on the job
                    after you are hired. They are national categories, not just for Ventura County.
                  </>
                ) : (
                  proj.paidTrainingRule
                )}
              </dd>
            </div>
          </dl>
        </div>
        <div className="mt-10 flex max-w-measure flex-col gap-3">
          <h3 className="type-h4 text-ink">Education</h3>
          <p className="type-body text-ink">
            The education a career type shows is the usual education to start the job, as the state lists it.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left" data-testid="education-mapping">
              <caption className="sr-only">How the state&apos;s education levels map to what career type pages show</caption>
              <thead>
                <tr className="border-b border-line-strong">
                  <th scope="col" className="type-label py-2 pr-4 text-ink">
                    The state lists
                  </th>
                  <th scope="col" className="type-label py-2 text-ink">
                    We show
                  </th>
                </tr>
              </thead>
              <tbody>
                {proj.educationLevels.map((row) => (
                  <tr key={row.edd} className="border-b border-line">
                    <td className="type-body-sm py-2 pr-4 text-ink">{row.edd}</td>
                    <td className="type-body-sm py-2 text-ink">{EDUCATION_LABEL[row.level] ?? row.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="interests-title">
        <SectionHeader
          id="interests-title"
          eyebrow="Interests"
          title="How the quiz matches you to career types"
          // lib/quiz/scoring.ts: interest fit, the school, training, setting and schedule adjustments, and MULTIPLIERS.inDemand.
          intro="Each career type has an interest profile from O*NET, a free national database of jobs. The quiz compares your interest answers with those profiles, then adjusts for what you told us about school, training, setting and schedule. Career types that are in demand in the county get a small boost. When a career type covers more than one job in O*NET, we average their profiles."
        />
        <div className="grid gap-10 lg:grid-cols-2">
          <DatasetFacts
            source={onet}
            asOf={{ label: "Released", value: monthYear(onet.asOf) }}
            testId="source-onet"
          />
          <div className="flex max-w-measure flex-col gap-3">
            <h3 className="type-h4 text-ink">Credit</h3>
            {/* [CONFIRM: the credit line names "venturacountycareers.com" as the party that modified the data; should it name the operating organization instead? (data/sources/README.md)] */}
            <p className="type-body-sm text-ink" data-testid="onet-attribution">
              {onet.attribution}{" "}
              <a href={onet.license.url} className="vcc-link">
                {onet.license.name}
              </a>
            </p>
          </div>
        </div>
      </Band>

      <Band tone="surface" aria-labelledby="gov-title">
        <SectionHeader
          id="gov-title"
          eyebrow="City and County jobs"
          title="Pay for City and County jobs"
          intro="Pay for public jobs comes only from each agency's own pay schedule. Each one has its date and says whether it is adopted."
        />
        <AgencyPaySources agencies={agencies} />
      </Band>

      <Band tone="warm" aria-labelledby="programs-title">
        <SectionHeader
          id="programs-title"
          eyebrow="Programs"
          title="Programs, lengths and costs"
          intro="The steps under How to get there come from each college's or program's own pages: catalogs, fee pages and licensing boards. Each step links to the college's or program's own page when there is one, and we record the day we checked it."
          flush
        />
      </Band>

      <Band tone="surface" aria-labelledby="limits-title">
        <SectionHeader id="limits-title" eyebrow="Limits" title="What these numbers leave out" />
        {sources.limits.length > 0 ? (
          <ul className={`${LIST} type-body text-ink`} data-testid="source-limits">
            {sources.limits.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
        ) : null}
      </Band>

      <Band tone="warm" aria-labelledby="cadence-title">
        <SectionHeader id="cadence-title" eyebrow="Updates" title="How often we update" intro="We plan to update each kind of data on this schedule." />
        {/* [CONFIRM: update cadence for each dataset; these are our plan, not yet a schedule anyone runs] */}
        <dl className="grid max-w-measure gap-4" data-testid="update-cadence">
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">Wages</dt>
            <dd className="type-body text-ink">
              Once a year, when the state publishes new wages. The ones you see now are as of {longDate(oews.asOf)}.
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">Openings and demand</dt>
            <dd className="type-body text-ink">
              Every two years, when the state publishes new projections for the county. The ones you see now cover {span}.
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">Interest profiles</dt>
            {/* [CONFIRM: how often to take a new O*NET release (O*NET publishes several a year)] */}
            <dd className="type-body text-ink">When O*NET publishes a new release that changes our career types. We use {onet.release} now.</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">City and County pay</dt>
            <dd className="type-body text-ink">At least every July, and whenever an agency posts a new pay schedule.</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">Programs and costs</dt>
            <dd className="type-body text-ink">Every catalog year. We record the day we last checked each step.</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="type-label text-ink">Employer listings</dt>
            <dd className="type-body text-ink">
              Members keep their own listings current. Basic listings come from public sources, and each one names its
              source.
            </dd>
          </div>
        </dl>
      </Band>

      <Band tone="surface" aria-labelledby="correction-title">
        <SectionHeader
          id="correction-title"
          eyebrow="Corrections"
          title="See something wrong?"
          intro="If you run a listing, work at a school or spot a number that looks off, tell us. Say which page and what should change, and we will check it against the source."
        />
        <Callout
          variant="brand"
          icon={MessageSquareWarning}
          title="Ask for a correction"
          body="Employers can also fix their own listing from the dashboard once they join or claim it."
          actions={
            <Button href={CORRECTION_HREF} variant="primary">
              Ask for a correction
            </Button>
          }
        />
      </Band>
    </>
  );
}
