import { site } from "@/lib/site";
import { absoluteUrl } from "./metadata";

/**
 * JSON-LD builders (SPEC 13.1): Organization for the site, Occupation for career types
 * (estimatedSalary only with data), Organization with address for employer profiles, Event for
 * event posts, BreadcrumbList. JobPosting is never used: news posts are not structured postings.
 */
type Json = Record<string, unknown>;

export function siteOrganization(): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: site.name,
    alternateName: site.formalName,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/brand/vc-careers-mark-512.png"),
    slogan: site.tagline,
    areaServed: { "@type": "AdministrativeArea", name: "Ventura County, California" },
  };
}

export interface OccupationInput {
  slug: string;
  title: string;
  summary: string;
  onetCodes: readonly string[];
  educationLevel: string;
  medianPayAnnual: number | null;
  entryPayAnnual: number | null;
  payAsOf: string | null;
}

export function occupation(o: OccupationInput): Json {
  const salary =
    o.medianPayAnnual !== null
      ? {
          estimatedSalary: [
            {
              "@type": "MonetaryAmountDistribution",
              name: "base",
              currency: "USD",
              duration: "P1Y",
              median: o.medianPayAnnual,
              ...(o.entryPayAnnual !== null ? { percentile25: o.entryPayAnnual } : {}),
            },
          ],
          ...(o.payAsOf ? { mainEntityOfPage: { "@type": "WebPage", dateModified: o.payAsOf } } : {}),
        }
      : {};
  return {
    "@context": "https://schema.org",
    "@type": "Occupation",
    name: o.title,
    description: o.summary,
    url: absoluteUrl(`/quiz/careers/${o.slug}`),
    occupationLocation: [{ "@type": "AdministrativeArea", name: "Ventura County, California" }],
    occupationalCategory: o.onetCodes,
    educationRequirements: o.educationLevel,
    ...salary,
  };
}

export interface EmployerOrgInput {
  slug: string;
  name: string;
  website: string | null;
  hqCity: string | null;
  logoUrl: string | null;
  summary: string | null;
}

export function employerOrganization(e: EmployerOrgInput): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: e.name,
    ...(e.website ? { url: e.website, sameAs: [absoluteUrl(`/directory/${e.slug}`)] } : { url: absoluteUrl(`/directory/${e.slug}`) }),
    ...(e.summary ? { description: e.summary } : {}),
    ...(e.logoUrl ? { logo: e.logoUrl } : {}),
    ...(e.hqCity
      ? { address: { "@type": "PostalAddress", addressLocality: e.hqCity, addressRegion: "CA", addressCountry: "US" } }
      : {}),
  };
}

export interface EventInput {
  slug: string;
  title: string;
  excerpt: string;
  startsAt: string;
  location: string | null;
  employerName: string;
  url: string | null;
}

export function event(e: EventInput): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    description: e.excerpt,
    startDate: e.startsAt,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(e.location ? { location: { "@type": "Place", name: e.location, address: e.location } } : {}),
    organizer: { "@type": "Organization", name: e.employerName },
    url: e.url ?? absoluteUrl(`/news/${e.slug}`),
  };
}

export function breadcrumbs(items: readonly { name: string; path: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/** Serializes JSON-LD for a <script> tag, escaping "<" so content cannot close the tag. */
export function serializeJsonLd(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
