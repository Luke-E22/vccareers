import type { Metadata } from "next";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { directoryPageMetadata } from "@/components/directory/directoryMetadata";
import { IndustryIndex, IndustryIndexHeader, industriesWithEmployers } from "@/components/directory/IndustryIndex";
import { getCareerTypes } from "@/lib/data/careers";
import { DIRECTORY_INDUSTRIES_PATH, industriesTrail } from "@/lib/data/directory";
import { getEmployerCountsByIndustry } from "@/lib/data/employers";
import { getIndustries } from "@/lib/data/industries";

/** ISR (SPEC 6): revalidates every 10 minutes, like the industry pages it links to. */
export const revalidate = 600;

export const metadata: Metadata = directoryPageMetadata({
  title: "Employers by industry in Ventura County",
  description:
    "Browse Ventura County employers by industry, public and private, and see the careers each industry offers here.",
  path: DIRECTORY_INDUSTRIES_PATH,
});

/**
 * The industries index (/directory/industries): every industry that has a listed employer, with its
 * live employer and career type counts, each linking to its industry page. Industries with no
 * employer yet are left out (audit D10); their pages still answer by URL. The directory header
 * links here, so every listed industry page is two crawlable clicks from /directory (SPEC 13.1).
 */
export default async function IndustriesIndexPage() {
  const [industries, careerTypes] = await Promise.all([getIndustries(), getCareerTypes()]);
  const counts = await getEmployerCountsByIndustry(industries.map((i) => i.slug));
  const employersBySlug = new Map(counts.map((c) => [c.industrySlug, c.employers]));
  const rows = industriesWithEmployers(
    industries.map((industry) => ({
      slug: industry.slug,
      name: industry.name,
      description: industry.description,
      employers: employersBySlug.get(industry.slug) ?? 0,
      careerTypes: careerTypes.filter((ct) => ct.industry === industry.slug).length,
    })),
  );

  return (
    <>
      <JsonLdScript data={breadcrumbs(industriesTrail())} />
      <IndustryIndexHeader industryCount={rows.length} />
      <IndustryIndex industries={rows} />
    </>
  );
}
