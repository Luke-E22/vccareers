import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { CareerCard } from "@/components/ui/CareerCard";
import { careerCardProps } from "@/components/careers/career-card";
import { GoodToKnow } from "@/components/gov/GoodToKnow";
import { GovBreadcrumbJsonLd, GovBreadcrumbs, govTrail } from "@/components/gov/GovBreadcrumbs";
import { LadderAbove, LadderBelow } from "@/components/gov/Ladder";
import { OfficialLinks } from "@/components/gov/OfficialLinks";
import { PayBlock } from "@/components/gov/PayBlock";
import {
  GOV_COPY,
  agencyInSentence,
  classIntro,
  employmentTypeLabel,
  formatLongDate,
  officialLinksIntro,
  payDisplay,
  payStatusLabel,
} from "@/components/gov/format";
import { getCareerTypesBySlugs } from "@/lib/data/careers";
import { getJobClass, getStarterSeries } from "@/lib/data/gov";
import { govClassHref, type GovJobClass } from "@/lib/data/gov-types";
import { getIndustries } from "@/lib/data/industries";
import { pageMetadata } from "@/lib/seo/metadata";

/** ISR. Only the starter-series classes are built ahead; every other class renders on first visit. */
export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const starters = await getStarterSeries();
  const seen = new Set<string>();
  const params: { agency: string; class: string }[] = [];
  for (const s of starters) {
    for (const a of s.agencies) {
      for (const c of a.classes) {
        const id = `${c.agencySlug}/${c.slug}`;
        if (seen.has(id)) continue;
        seen.add(id);
        params.push({ agency: c.agencySlug, class: c.slug });
      }
    }
  }
  return params;
}

type Props = { params: Promise<{ agency: string; class: string }> };

const loadClass = cache((agency: string, cls: string) => getJobClass(agency, cls));

/** The pay in a meta description: "$68,034 to $95,117 a year" or the hourly rate; none when withheld. */
function metaPay(cls: GovJobClass): string | null {
  const d = payDisplay(cls);
  if (d.kind !== "shown" || !d.headline) return null;
  return `${d.headline} ${d.headlineUnit ?? ""}`.trim();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { agency, class: slug } = await params;
  const cls = await loadClass(agency, slug);
  if (!cls) {
    return pageMetadata({
      title: "Job not found",
      description: "This job is not in the VC Careers City and County catalog.",
      path: govClassHref(agency, slug),
      noindex: true,
    });
  }
  const where = agencyInSentence(cls.agency.name);
  if (cls.flags.courtPosition) {
    return pageMetadata({
      title: `${cls.title}, a Superior Court position in the County salary listing`,
      description: `${cls.title} is a Superior Court (state) position. The County's salary listing includes it, and this page links to that listing.`,
      path: cls.href,
    });
  }
  const pay = metaPay(cls);
  const asOf = formatLongDate(cls.payAsOf);
  const when = asOf ? (cls.payAsOfKind === "adopted" ? `, adopted ${asOf}` : `, ${asOf}`) : "";
  const payLine = pay
    ? `${cls.title} at ${where} pays ${pay} (${payStatusLabel(cls.payStatus, cls.agency.kind).toLowerCase()}${when}).`
    : `${cls.title} at ${where}.`;
  return pageMetadata({
    title: `${cls.title} pay and career path at ${cls.agency.name}`,
    description: `${payLine} See the jobs that lead to it, where it leads and the official links.`,
    path: cls.href,
  });
}

/**
 * /directory/government/[agency]/[class]: one job class. The pay from the agency's own schedule with
 * its source, date and status; the ladder below and above, each step labeled with how it was
 * derived; the official links; the linked career type; and the class's caveats in plain words.
 * Superior Court positions get the pay block and a short note only: no ladder, no County links.
 */
export default async function GovClassPage({ params }: Props) {
  const { agency, class: slug } = await params;
  const cls = await loadClass(agency, slug);
  if (!cls) notFound();

  const court = cls.flags.courtPosition;
  const careerSlugs = court ? [] : [...new Set(cls.careerTypes.map((l) => l.careerTypeSlug))];
  const [careerTypes, industryList] = await Promise.all([
    careerSlugs.length > 0 ? getCareerTypesBySlugs(careerSlugs) : Promise.resolve([]),
    careerSlugs.length > 0 ? getIndustries() : Promise.resolve([]),
  ]);
  const industryName = new Map(industryList.map((i) => [i.slug, i.name]));
  const crumbs = govTrail({ name: cls.agency.name, path: cls.agency.href }, { name: cls.title, path: cls.href });
  const employment = employmentTypeLabel(cls.employmentType);
  const where = agencyInSentence(cls.agency.name);
  // The pay block already shows the status note, and the intro says a court position is with the
  // court; Good to know lists the other caveats.
  const shownElsewhere = new Set<string>([GOV_COPY.proposedNote, GOV_COPY.hrReportCounty, GOV_COPY.hrReportCity, GOV_COPY.courtPosition]);
  // No openings link for an elected or single-incumbent office (finding 11).
  const openingsUrl = cls.flags.singleIncumbent ? null : cls.openingsUrl;

  return (
    <>
      <GovBreadcrumbJsonLd items={crumbs} />

      <Band tone="surface" aria-labelledby="class-heading">
        <div className="flex flex-col gap-8">
          <GovBreadcrumbs items={crumbs} />
          <div className="flex max-w-measure flex-col gap-4">
            <p className="type-eyebrow text-brand-deep">
              {court ? "Superior Court position" : cls.agency.name}
              {cls.classCode ? ` · Class ${cls.classCode}` : ""}
            </p>
            <h1 id="class-heading" className="type-h1 text-ink">
              {cls.title}
            </h1>
            <p className="type-body-lg text-ink-muted" data-testid="class-intro">
              {classIntro(cls, where)}
            </p>
            {court ? null : (
              <p className="type-body-sm text-ink-muted" data-testid="employment-type">
                {`Employment type: ${employment ?? "not stated on the pay schedule"}`}
              </p>
            )}
          </div>
          <PayBlock cls={cls} headingId="pay-heading" />
          <GoodToKnow notes={cls.notes.filter((n) => !shownElsewhere.has(n))} headingId="notes-heading" />
        </div>
      </Band>

      {court ? (
        <Band tone="warm" aria-labelledby="court-heading">
          <SectionHeader
            id="court-heading"
            title={
              <>
                Part of the <span className="vcc-highlight">state courts</span>
              </>
            }
            intro="We list this position only because the County's salary listing includes it, so we do not show a career path or job openings for it."
          />
        </Band>
      ) : (
        <>
          <Band tone="warm" aria-labelledby="below-heading">
            <SectionHeader
              id="below-heading"
              title={
                <>
                  How to <span className="vcc-highlight">get here</span>
                </>
              }
              intro={cls.ladder.below.length > 0 ? `The jobs at ${where} that typically come before this one, lowest first.` : undefined}
            />
            <LadderBelow
              title={cls.title}
              agencyName={cls.agency.name}
              steps={cls.ladder.below}
              classSpecUrl={cls.classSpecUrl}
              labelledBy="below-heading"
            />
          </Band>

          <Band tone="surface" aria-labelledby="above-heading">
            <SectionHeader
              id="above-heading"
              title="Where it leads"
              intro={cls.ladder.above.length > 0 ? "The jobs this one can lead to, nearest first." : undefined}
            />
            <LadderAbove
              title={cls.title}
              agencyName={cls.agency.name}
              classSpecUrl={cls.classSpecUrl}
              steps={cls.ladder.above}
              labelledBy="above-heading"
            />
          </Band>

          <Band tone="warm" aria-labelledby="links-heading">
            <SectionHeader
              id="links-heading"
              title="Official links"
              intro={officialLinksIntro(where, { classSpecUrl: cls.classSpecUrl, openingsUrl })}
            />
            <OfficialLinks
              agencyName={cls.agency.name}
              title={cls.title}
              classSpecUrl={cls.classSpecUrl}
              openingsUrl={openingsUrl}
              analyticsEmployer={cls.agency.employerSlug ?? cls.agency.slug}
            />
          </Band>
        </>
      )}

      {careerTypes.length > 0 ? (
        <Band tone="surface" aria-labelledby="career-heading">
          <SectionHeader
            id="career-heading"
            title={careerTypes.length === 1 ? "The career this job is part of" : "Careers this job is part of"}
            intro="We matched this job to a career by its title. The career page shows county pay and how to train for it."
          />
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {careerTypes.map((ct) => (
              <li key={ct.slug} className="flex">
                <CareerCard {...careerCardProps(ct, industryName.get(ct.industry) ?? null)} className="w-full" />
              </li>
            ))}
          </ul>
        </Band>
      ) : null}
    </>
  );
}
