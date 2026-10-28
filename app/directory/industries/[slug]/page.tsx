import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { directoryPageMetadata } from "@/components/directory/directoryMetadata";
import { IndustryCareerTypes } from "@/components/directory/IndustryCareerTypes";
import { INDUSTRY_EMPLOYER_LIMIT, IndustryEmployers } from "@/components/directory/IndustryEmployers";
import { IndustryHeader } from "@/components/directory/IndustryHeader";
import { getCareerTypes } from "@/lib/data/careers";
import { industryPagePath, industryTrail } from "@/lib/data/directory";
import { searchEmployers } from "@/lib/data/employers";
import { getIndustries, getIndustry } from "@/lib/data/industries";

/** ISR (SPEC 6): industry pages revalidate every 10 minutes, like employer profiles. */
export const revalidate = 600;

export async function generateStaticParams() {
  return (await getIndustries()).map((industry) => ({ slug: industry.slug }));
}

type Props = { params: Promise<{ slug: string }> };

const loadIndustry = cache((slug: string) => getIndustry(slug));

/** Slugs are lowercase; `/directory/industries/Healthcare` is the same page under a second URL. */
function redirectToLowercase(slug: string): void {
  const lower = slug.toLowerCase();
  if (slug !== lower) permanentRedirect(industryPagePath(lower));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  redirectToLowercase(slug);
  const industry = await loadIndustry(slug);
  if (!industry) {
    return directoryPageMetadata({
      title: "Industry not found",
      description: "This industry is not in the VC Careers directory.",
      path: industryPagePath(slug),
      noindex: true,
    });
  }
  const lead = industry.description?.trim();
  return directoryPageMetadata({
    title: `${industry.name} employers in Ventura County`,
    description: `${lead ? `${lead} ` : ""}See the Ventura County employers in this industry and the careers it offers.`,
    path: industryPagePath(industry.slug),
  });
}

/**
 * Industry page (/directory/industries/[slug]): the industry and its description, its first 24
 * public employers in directory order (members first; basic listings link to the claim flow) with
 * `See all` into the filtered directory when there are more, and its career types as CareerCards
 * linking to /quiz/careers/<slug>.
 */
export default async function IndustryPage({ params }: Props) {
  const { slug } = await params;
  redirectToLowercase(slug);
  const industry = await loadIndustry(slug);
  if (!industry) notFound();

  const [employers, allCareerTypes] = await Promise.all([
    searchEmployers({ industry: industry.slug, page: 1, perPage: INDUSTRY_EMPLOYER_LIMIT }),
    getCareerTypes(),
  ]);
  const careerTypes = allCareerTypes.filter((ct) => ct.industry === industry.slug);

  return (
    <>
      <JsonLdScript data={breadcrumbs(industryTrail(industry))} />
      <IndustryHeader industry={industry} employerCount={employers.total} careerTypeCount={careerTypes.length} />
      <IndustryEmployers
        industrySlug={industry.slug}
        industryName={industry.name}
        employers={employers.items}
        total={employers.total}
      />
      <IndustryCareerTypes industryName={industry.name} careerTypes={careerTypes} />
    </>
  );
}
