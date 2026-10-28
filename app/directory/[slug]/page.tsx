import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { breadcrumbs, employerOrganization } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { storageLogoUrl } from "@/components/directory/employerLogo";
import { ProfileAbout } from "@/components/directory/ProfileAbout";
import { ProfileClaimCallout } from "@/components/directory/ProfileClaimCallout";
import { ProfileHeader, httpUrl, isMemberProfile } from "@/components/directory/ProfileHeader";
import { ProfileHiringFor } from "@/components/directory/ProfileHiringFor";
import { ProfileNews, loadProfileNews } from "@/components/directory/ProfileNews";
import { RESERVED_DIRECTORY_SLUGS, employerProfileParams } from "@/components/directory/ProfileStaticParams";
import { ProfileViewBeacon } from "@/components/directory/ProfileViewBeacon";
import { employerProfilePath, employerTrail } from "@/lib/data/directory";
import { getEmployer } from "@/lib/data/employers";
import { displayCity } from "@/lib/data/sweep";
import type { EmployerProfile } from "@/lib/data/types";
import { pageMetadata } from "@/lib/seo/metadata";
import { getGovAgencies, govAgencyHref } from "@/lib/data/gov";
import { Band } from "@/components/layout/Band";
import { Callout } from "@/components/ui/Callout";
import { Button } from "@/components/ui/Button";

/** ISR (SPEC 5 "Rendering"): employer profiles revalidate every 10 minutes. */
export const revalidate = 600;

export async function generateStaticParams() {
  return employerProfileParams();
}

type Props = { params: Promise<{ slug: string }> };

/** One read per request for generateMetadata and the page. */
const loadEmployer = cache(async (slug: string): Promise<EmployerProfile | null> => {
  if (RESERVED_DIRECTORY_SLUGS.has(slug)) return null;
  return getEmployer(slug);
});

/** Slugs are lowercase; `/directory/Haas-Automation` is the same listing under a second URL. */
function redirectToLowercase(slug: string): void {
  const lower = slug.toLowerCase();
  if (slug !== lower) permanentRedirect(employerProfilePath(lower));
}

/** The meta description: the employer's summary, or a plain line built from public fields. */
function profileDescription(e: EmployerProfile): string {
  const summary = e.summary?.trim();
  if (summary) return summary;
  const city = displayCity(e.hq_city, e.cities);
  return `${e.name}${city ? ` in ${city}` : ""}: what they do and the careers they hire for in Ventura County.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  redirectToLowercase(slug);
  const employer = await loadEmployer(slug);
  if (!employer) {
    return pageMetadata({
      title: "Employer not found",
      description: "This employer is not in the VC Careers directory.",
      path: employerProfilePath(slug),
      noindex: true,
    });
  }
  // image false: this route's opengraph-image.tsx and twitter-image.tsx draw the employer's card.
  return pageMetadata({
    title: `${employer.name} careers in Ventura County`,
    description: profileDescription(employer),
    path: employerProfilePath(employer.slug),
    image: false,
  });
}

/**
 * Employer profile (/directory/[slug], brand patterns.md "Employer profile"). Members: header,
 * About (their description), Hiring for, Latest news. Basic listings: header, About (the sweep
 * summary), Hiring for, and the claim Callout into Join. Featured placement is a quiz-results
 * placement only, so nothing here mentions or styles it. Public agencies get no extra section yet:
 * the City and County build adds one.
 */
export default async function EmployerProfilePage({ params }: Props) {
  const { slug } = await params;
  redirectToLowercase(slug);
  const employer = await loadEmployer(slug);
  if (!employer) notFound();

  const member = isMemberProfile(employer);
  const news = await loadProfileNews(employer);
  const agency = (await getGovAgencies()).find((a) => a.employerSlug === employer.slug && a.available) ?? null;

  return (
    <>
      <JsonLdScript
        data={[
          employerOrganization({
            slug: employer.slug,
            name: employer.name,
            website: httpUrl(employer.website),
            // The address is the HQ when known, else the first county site.
            hqCity: employer.hq_city ?? employer.cities[0] ?? null,
            logoUrl: member ? storageLogoUrl(employer.logo_url) : null,
            summary: employer.summary,
          }),
          breadcrumbs(employerTrail(employer)),
        ]}
      />
      <ProfileViewBeacon employer={employer.slug} />
      <ProfileHeader employer={employer} />
      <ProfileAbout employer={employer} />
      <ProfileHiringFor employerName={employer.name} hiringFor={employer.hiringFor} />
      {agency ? (
        <Band tone="surface" aria-label="Every job here">
          <Callout
            variant="brand"
            title="Every job here"
            body={`${agency.name} publishes every job it has and what it pays. See all ${agency.classCount.toLocaleString("en-US")} job classes, posted or not.`}
            actions={<Button href={govAgencyHref(agency.slug)}>See every job and its pay</Button>}
          />
        </Band>
      ) : null}
      {member ? (
        <ProfileNews employerName={employer.name} posts={news} />
      ) : (
        <ProfileClaimCallout employerSlug={employer.slug} />
      )}
    </>
  );
}
