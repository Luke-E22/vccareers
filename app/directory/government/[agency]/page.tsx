import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { AgencyHeader } from "@/components/gov/AgencyHeader";
import { AgencyOtherJobs, AgencySeriesGroups, LINK_OUT_SERIES_OVER } from "@/components/gov/AgencyJobs";
import { GovBreadcrumbJsonLd, govTrail } from "@/components/gov/GovBreadcrumbs";
import { HowToRead } from "@/components/gov/GoodToKnow";
import { agencyInSentence, formatCount, formatLongDate, payStatusLabel } from "@/components/gov/format";
import { getGovAgencies, getGovAgency, getGovClasses, getGovSeries } from "@/lib/data/gov";
import { govAgencyHref, type GovAgency } from "@/lib/data/gov-types";
import { pageMetadata } from "@/lib/seo/metadata";

/** ISR: an agency's catalog changes when it posts a new pay schedule. */
export const revalidate = 3600;

/** Every agency with data is built ahead; the rest 404. */
export async function generateStaticParams() {
  return (await getGovAgencies()).filter((a) => a.available).map((a) => ({ agency: a.slug }));
}

type Props = { params: Promise<{ agency: string }> };

const loadAgency = cache(async (slug: string) => {
  const agency = await getGovAgency(slug);
  return agency?.available ? agency : null;
});

/** "as of September 13, 2026", "adopted July 1, 2026", "with dates by section", or nothing. */
function metaDate(agency: GovAgency): string {
  if (agency.payDatesVary) return " with dates by section";
  const date = formatLongDate(agency.payAsOf);
  if (!date) return "";
  return agency.payAsOfKind === "adopted" ? ` adopted ${date}` : ` as of ${date}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { agency: slug } = await params;
  const agency = await loadAgency(slug);
  if (!agency) {
    return pageMetadata({
      title: "Agency not found",
      description: "This agency is not in the VC Careers City and County catalog yet.",
      path: govAgencyHref(slug),
      noindex: true,
    });
  }
  const status = agency.payStatus ? payStatusLabel(agency.payStatus, agency.kind).toLowerCase() : "pay schedule";
  return pageMetadata({
    title: `Jobs and pay at ${agencyInSentence(agency.name)}`,
    description: `All ${formatCount(agency.classCount)} jobs at ${agencyInSentence(agency.name)} with what each pays, from its ${status}${metaDate(
      agency,
    )}, grouped into career ladders.`,
    path: agency.href,
  });
}

/**
 * /directory/government/[agency]: the agency header, its job families (series) with their classes in
 * pay order, then every other class A to Z. An agency with many families (the County) lists each
 * family as a link to its jobs instead of inlining all of them.
 */
export default async function GovAgencyPage({ params }: Props) {
  const { agency: slug } = await params;
  const agency = await loadAgency(slug);
  if (!agency) notFound();

  const [series, all] = await Promise.all([getGovSeries(agency.slug), getGovClasses(agency.slug)]);
  const inSeries = new Set(series.flatMap((s) => s.classes.map((c) => c.slug)));
  const other = all.filter((c) => !inSeries.has(c.slug));
  const linkOut = series.length > LINK_OUT_SERIES_OVER;
  const crumbs = govTrail({ name: agency.name, path: agency.href });
  // Bands after the surface header alternate warm, surface, warm (brand patterns.md "Band rhythm").
  const bands = [series.length > 0 ? "series" : null, other.length > 0 ? "other" : null, "read"].filter(Boolean);
  const tone = (band: string) => (bands.indexOf(band) % 2 === 0 ? "warm" : "surface");

  return (
    <>
      <GovBreadcrumbJsonLd items={crumbs} />
      <AgencyHeader agency={agency} crumbs={crumbs} />

      {series.length > 0 ? (
        <Band tone={tone("series")} aria-labelledby="series-heading">
          <SectionHeader
            id="series-heading"
            eyebrow={`${formatCount(series.length)} job families`}
            title="Job families"
            intro={
              linkOut
                ? "Jobs with the same base title, like Accountant I and II. Each family links to its jobs, lowest pay first. We grouped them by title and pay, so check each job's official description for what it takes."
                : "Jobs with the same base title, like Accountant I and II, lowest pay first. We grouped them by title and pay, so check each job's official description for what it takes."
            }
            action={
              other.length > 0 ? (
                <Button href="#other-heading" variant="ghost">
                  Skip to other jobs
                </Button>
              ) : undefined
            }
          />
          <AgencySeriesGroups agencySlug={agency.slug} series={series} showDate={agency.payDatesVary} />
        </Band>
      ) : null}

      {other.length > 0 ? (
        <Band tone={tone("other")} aria-labelledby="other-heading">
          <SectionHeader
            id="other-heading"
            eyebrow={`${formatCount(other.length)} jobs`}
            title={series.length > 0 ? "Other jobs, A to Z" : "Every job, A to Z"}
          />
          <AgencyOtherJobs jobs={other} showDate={agency.payDatesVary} />
        </Band>
      ) : null}

      <Band tone={tone("read")} aria-label="How to read these pages">
        <HowToRead />
      </Band>
    </>
  );
}
