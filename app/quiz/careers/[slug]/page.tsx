import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { CareerCard } from "@/components/ui/CareerCard";
import { Tag, TagGroup } from "@/components/ui/Tag";
import { Breadcrumbs, type Crumb } from "@/components/careers/Breadcrumbs";
import { careerCardProps, careerTypeHref, careerTypeTags } from "@/components/careers/career-card";
import { CareerDescription } from "@/components/careers/CareerDescription";
import { CareerEmployers } from "@/components/careers/CareerEmployers";
import { CareerPathway } from "@/components/careers/CareerPathway";
import { CareerStats } from "@/components/careers/CareerStats";
import { CareerTypeView } from "@/components/careers/CareerTypeView";
import { CareersQuizBand, toneAfter } from "@/components/careers/CareersQuizBand";
import { becomePhrase, careerMetaDescription, educationLabel, howToBecomeTitle } from "@/components/careers/format";
import { OnetAttribution } from "@/components/careers/OnetAttribution";
import { PublicJobs } from "@/components/careers/PublicJobs";
import { getCareerType, getCareerTypes, getCareerTypesBySlugs } from "@/lib/data/careers";
import { getEmployersForCareerTypes } from "@/lib/data/employers";
import { getPublicJobsForCareerTypes } from "@/lib/data/gov";
import { getIndustries } from "@/lib/data/industries";
import { breadcrumbs, occupation } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";

/** ISR (SPEC 5 "Rendering"): rebuilt at most every 10 minutes. */
export const revalidate = 600;

type Params = { slug: string };
type Props = { params: Promise<Params> };

/** One read per request for the page and its metadata. */
const loadCareerType = cache((slug: string) => getCareerType(slug));

export async function generateStaticParams(): Promise<Params[]> {
  const careerTypes = await getCareerTypes();
  return careerTypes.map((ct) => ({ slug: ct.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const ct = await loadCareerType(slug);
  if (!ct) return { title: "Career type not found", robots: { index: false, follow: false } };
  return pageMetadata({
    title: howToBecomeTitle(ct.title),
    description: careerMetaDescription(ct.summary),
    path: careerTypeHref(ct.slug),
    type: "article",
    // The route's opengraph-image.tsx and twitter-image.tsx draw the career type card.
    image: false,
  });
}

export default async function CareerTypePage({ params }: Props) {
  const { slug } = await params;
  const ct = await loadCareerType(slug);
  if (!ct) notFound();

  const [industries, employers, publicJobs, related] = await Promise.all([
    getIndustries(),
    getEmployersForCareerTypes([ct.slug]),
    getPublicJobsForCareerTypes([ct.slug]),
    getCareerTypesBySlugs(ct.related_slugs.filter((s) => s !== ct.slug)),
  ]);
  const industryName = new Map(industries.map((i) => [i.slug, i.name]));
  const industry = industryName.get(ct.industry) ?? null;

  const crumbs: Crumb[] = [
    { name: "Quiz", path: "/quiz" },
    { name: "Career types", path: "/quiz/careers" },
    { name: ct.title, path: careerTypeHref(ct.slug) },
  ];

  // Band rhythm: How to get there sits on surface-warm; the bands after it alternate from there.
  const showPublicJobs = publicJobs.length > 0;
  const showRelated = related.length > 0;
  const relatedTone: BandTone = showPublicJobs ? "surface" : "warm";
  // The closing quiz band follows whichever band is last (audit Q5), on the other ground.
  const lastTone: BandTone = showRelated ? relatedTone : showPublicJobs ? "warm" : "surface";

  return (
    <>
      <JsonLdScript
        data={[
          occupation({
            slug: ct.slug,
            title: ct.title,
            summary: ct.summary,
            onetCodes: ct.onet_codes,
            educationLevel: educationLabel(ct.education_level),
            medianPayAnnual: ct.median_pay_annual,
            entryPayAnnual: ct.entry_pay_annual,
            payAsOf: ct.pay_as_of,
          }),
          breadcrumbs([{ name: "Home", path: "/" }, ...crumbs]),
        ]}
      />
      <CareerTypeView slug={ct.slug} />

      <Band tone="surface" aria-labelledby="career-title" containerClassName="flex flex-col gap-10">
        <div className="flex flex-col gap-4">
          <Breadcrumbs items={crumbs} />
          <SectionHeader
            as="h1"
            id="career-title"
            eyebrow={industry ?? undefined}
            title={ct.title}
            intro={ct.summary}
            flush
          />
          <TagGroup label={`About ${ct.title.toLowerCase()} work`}>
            {careerTypeTags(ct).map((tag) => (
              <Tag key={tag.label} variant={tag.variant} icon={tag.icon}>
                {tag.label}
              </Tag>
            ))}
          </TagGroup>
        </div>
        <CareerStats careerType={ct} />
      </Band>

      <Band tone="surface" aria-labelledby="what-youd-do" className="border-t border-line">
        <SectionHeader id="what-youd-do" eyebrow="The work" title="What you'd do" />
        <div className="flex flex-col gap-10">
          {ct.description ? <CareerDescription markdown={ct.description} /> : null}
          {ct.day_in_life.length > 0 || ct.skills.length > 0 ? (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
              {ct.day_in_life.length > 0 ? (
                <div className="flex flex-col gap-3">
                  <h3 className="type-h4 text-ink">A day might include</h3>
                  <ul className="type-body flex list-disc flex-col gap-2 pl-6 text-ink">
                    {ct.day_in_life.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {ct.skills.length > 0 ? (
                <div className="flex flex-col gap-3">
                  <h3 className="type-h4 text-ink">{"Skills you'll use"}</h3>
                  <ul className="type-body flex list-disc flex-col gap-2 pl-6 text-ink">
                    {ct.skills.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="how-to-get-there">
        <SectionHeader
          id="how-to-get-there"
          eyebrow="The path"
          title={
            <>
              How to <span className="vcc-highlight">get there</span>
            </>
          }
          intro={`The steps to ${becomePhrase(ct.title)} here, with the local schools and programs that teach it.`}
        />
        <CareerPathway steps={ct.pathway_steps} labelledBy="how-to-get-there" />
      </Band>

      <Band tone="surface" aria-labelledby="who-hires">
        <SectionHeader
          id="who-hires"
          eyebrow="Local employers"
          title="Who hires for this here"
          intro="Employers in our directory that hire for this career. Members keep their listing up to date."
        />
        <CareerEmployers careerTypeSlug={ct.slug} employers={employers} />
      </Band>

      {showPublicJobs ? (
        <Band tone="warm" aria-labelledby="public-jobs">
          <SectionHeader
            id="public-jobs"
            eyebrow="City and County"
            title="Public jobs on this path"
            intro="Government jobs that use the same skills. Pay comes from each agency's own pay schedule."
          />
          <PublicJobs jobs={publicJobs} />
        </Band>
      ) : null}

      {showRelated ? (
        <Band tone={relatedTone} aria-labelledby="related">
          <SectionHeader id="related" eyebrow="Keep exploring" title="Related career types" />
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => (
              <li key={r.slug} className="flex">
                <CareerCard {...careerCardProps(r, industryName.get(r.industry) ?? null)} className="w-full" />
              </li>
            ))}
          </ul>
        </Band>
      ) : null}

      {/* Closes the page with the quiz; the O*NET credit stays last. */}
      <CareersQuizBand tone={toneAfter(lastTone)}>
        <OnetAttribution className="mt-12" />
      </CareersQuizBand>
    </>
  );
}
