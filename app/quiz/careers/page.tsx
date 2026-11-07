import type { Metadata } from "next";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { CareerCard } from "@/components/ui/CareerCard";
import { Breadcrumbs, type Crumb } from "@/components/careers/Breadcrumbs";
import { careerCardProps, groupByIndustry } from "@/components/careers/career-card";
import { CareersQuizBand, toneAfter } from "@/components/careers/CareersQuizBand";
import { OnetAttribution } from "@/components/careers/OnetAttribution";
import { getCareerTypes } from "@/lib/data/careers";
import { getIndustries } from "@/lib/data/industries";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";

/** ISR (SPEC 6): rebuilt at most every 10 minutes. */
export const revalidate = 600;

export const metadata: Metadata = pageMetadata({
  title: "Careers in Ventura County: pay, training and who hires",
  description:
    "Every career type in the VC Careers quiz, with Ventura County pay, the local steps to get there and the employers here who hire for it.",
  path: "/quiz/careers",
});

const CRUMBS: Crumb[] = [
  { name: "Quiz", path: "/quiz" },
  { name: "Career types", path: "/quiz/careers" },
];

function careerTypesLabel(n: number): string {
  return n === 1 ? "1 career type" : `${n} career types`;
}

export default async function CareerTypesIndexPage() {
  const [careerTypes, industries] = await Promise.all([getCareerTypes(), getIndustries()]);
  const groups = groupByIndustry(careerTypes, industries);

  return (
    <>
      <JsonLdScript data={breadcrumbs([{ name: "Home", path: "/" }, ...CRUMBS])} />

      <Band tone="surface" aria-labelledby="careers-title" containerClassName="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <Breadcrumbs items={CRUMBS} />
          <SectionHeader
            as="h1"
            id="careers-title"
            eyebrow={careerTypesLabel(careerTypes.length)}
            title={
              <>
                Careers you can start <span className="vcc-highlight">right here</span>
              </>
            }
            intro="Each career type shows what the job pays in Ventura County, the local steps to get there and the employers here who hire for it."
            flush
          />
        </div>
        <div className="flex flex-col gap-3">
          <p className="type-body max-w-measure text-ink">
            Not sure where to start? The quiz takes about 6 minutes and needs no account or email.
          </p>
          <div>
            <Button href="/quiz" variant="primary">
              Take the quiz
            </Button>
          </div>
        </div>
        {groups.length > 1 ? (
          <nav aria-labelledby="jump-label" className="flex flex-col gap-2">
            <p id="jump-label" className="type-label text-ink">
              Jump to an industry
            </p>
            <ul className="flex flex-wrap gap-x-2 gap-y-1">
              {groups.map((g) => (
                <li key={g.industry.slug}>
                  <Button href={`#careers-${g.industry.slug}`} variant="ghost" size="sm">
                    {g.industry.name}
                  </Button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </Band>

      <Band tone="warm" aria-label="Career types by industry" containerClassName="flex flex-col gap-12 md:gap-16">
        {groups.length === 0 ? (
          <p className="type-body text-ink">
            No career types are published yet. Take the quiz later, or browse the employer directory.
          </p>
        ) : (
          groups.map((g) => (
            <section
              key={g.industry.slug}
              id={`careers-${g.industry.slug}`}
              aria-labelledby={`industry-${g.industry.slug}`}
              className="scroll-mt-24"
            >
              <SectionHeader
                id={`industry-${g.industry.slug}`}
                eyebrow={careerTypesLabel(g.careerTypes.length)}
                title={g.industry.name}
              />
              <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {g.careerTypes.map((ct) => (
                  <li key={ct.slug} className="flex">
                    <CareerCard {...careerCardProps(ct, g.industry.name)} className="w-full" />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </Band>

      {/* Closes the page with the quiz (audit Q5); the O*NET credit stays last. */}
      <CareersQuizBand tone={toneAfter("warm")}>
        <OnetAttribution className="mt-12" />
      </CareersQuizBand>
    </>
  );
}
