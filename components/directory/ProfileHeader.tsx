import Image from "next/image";
import Link from "next/link";
import { Building2, MapPin, Users } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { employerInitials } from "@/components/ui/EmployerCard";
import { Tag } from "@/components/ui/Tag";
import { employerTrail, industryPagePath } from "@/lib/data/directory";
import type { EmployerProfile, SizeBand } from "@/lib/data/types";
import { storageLogoUrl } from "./employerLogo";
import { ProfileBreadcrumbs } from "./ProfileBreadcrumbs";
import { ProfileOutboundLinks } from "./ProfileOutboundLinks";

/** Employee count bands (SPEC 7 `size`), in words. */
export const EMPLOYER_SIZE_LABEL: Record<SizeBand, string> = {
  "1-49": "1 to 49 employees",
  "50-249": "50 to 249 employees",
  "250-999": "250 to 999 employees",
  "1000+": "1,000 or more employees",
};

const COUNTY_TIME_ZONE = "America/Los_Angeles";

/**
 * `Member since October 2026` from claimed_at, read in Ventura County time. Null when the date is
 * unknown or invalid: the header then shows the Member Tag alone and never guesses a date.
 */
export function memberSinceLabel(claimedAt: string | null | undefined): string | null {
  if (!claimedAt) return null;
  const date = new Date(claimedAt);
  if (Number.isNaN(date.getTime())) return null;
  const monthYear = date.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: COUNTY_TIME_ZONE });
  return `Member since ${monthYear}`;
}

/** The URL when it is an absolute http(s) link, else null (no javascript:, data: or relative paths). */
export function httpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * The county cities to list: the HQ first when it is one of the sites, then the other sites in
 * data order. Falls back to the HQ city when no sites are listed.
 */
export function profileCities(hqCity: string | null, cities: readonly string[]): string[] {
  if (cities.length === 0) return hqCity ? [hqCity] : [];
  const hq = hqCity ? cities.find((c) => c.toLowerCase() === hqCity.toLowerCase()) : undefined;
  return hq ? [hq, ...cities.filter((c) => c !== hq)] : [...cities];
}

/** The HQ city when it is outside the listed county sites (`Headquartered in Calabasas`), else null. */
export function outsideHq(hqCity: string | null, cities: readonly string[]): string | null {
  if (!hqCity || cities.length === 0) return null;
  return cities.some((c) => c.toLowerCase() === hqCity.toLowerCase()) ? null : hqCity;
}

/** The status the profile shows: lapsed memberships show as basic listings (SPEC 10.2 step 5). */
export function isMemberProfile(employer: Pick<EmployerProfile, "status">): boolean {
  return employer.status === "member";
}

function LogoTile({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  if (logoUrl) {
    return (
      <span className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border-thin border-line bg-surface">
        <Image src={logoUrl} alt={`${name} logo`} width={96} height={96} className="size-full object-contain p-2" priority />
      </span>
    );
  }
  // No logo yet: initials on a brand-tint block (brand README "Imagery"). Decorative: the h1 names the employer.
  return (
    <span
      aria-hidden="true"
      className="type-h2 grid size-24 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-deep"
    >
      {employerInitials(name)}
    </span>
  );
}

/** One meta row (place, industry, size): 44px tall, the icon inside the <dd> beside the value. */
const META_ITEM = "flex min-h-11 items-center";
const META_VALUE = "flex items-center gap-2";

/**
 * The employer profile's header band (brand patterns.md "Employer profile"): breadcrumb, logo at
 * 96px or initials, the status Tag (`Member`, or `Basic listing` for an unclaimed or lapsed
 * listing), the name as h1, where they are, industry and size, `Member since` when claimed_at is
 * known, and the outbound Buttons (website, careers page). Outreach fields never reach this
 * component: EmployerProfile carries public columns only.
 */
export function ProfileHeader({ employer }: { employer: EmployerProfile }) {
  const member = isMemberProfile(employer);
  const cities = profileCities(employer.hq_city, employer.cities);
  const hqElsewhere = outsideHq(employer.hq_city, employer.cities);
  const since = member ? memberSinceLabel(employer.claimed_at) : null;
  const industryHref = employer.industry ? industryPagePath(employer.industry) : null;

  return (
    <Band tone="surface" aria-labelledby="employer-name">
      <ProfileBreadcrumbs items={employerTrail(employer)} />
      <div className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
        <LogoTile name={employer.name} logoUrl={member ? storageLogoUrl(employer.logo_url) : null} />
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {member ? <Tag variant="brand">Member</Tag> : <Tag variant="default">Basic listing</Tag>}
          </div>
          <h1 id="employer-name" className="type-h1 break-words text-ink">
            {employer.name}
          </h1>
          <dl className="type-body flex flex-col text-ink-muted sm:flex-row sm:flex-wrap sm:gap-x-6">
            {cities.length > 0 ? (
              <div className={META_ITEM}>
                <dt className="sr-only">{cities.length > 1 ? "Locations" : "Location"}</dt>
                <dd className={META_VALUE}>
                  <MapPin size={20} aria-hidden="true" className="shrink-0" />
                  {cities.join(", ")}
                </dd>
              </div>
            ) : null}
            {employer.industry_name ? (
              <div className={META_ITEM}>
                <dt className="sr-only">Industry</dt>
                <dd className={META_VALUE}>
                  <Building2 size={20} aria-hidden="true" className="shrink-0" />
                  {industryHref ? (
                    <Link
                      href={industryHref}
                      className="inline-flex min-h-11 items-center text-link underline underline-offset-2 hover:no-underline"
                    >
                      {employer.industry_name}
                    </Link>
                  ) : (
                    employer.industry_name
                  )}
                </dd>
              </div>
            ) : null}
            {employer.size ? (
              <div className={META_ITEM}>
                <dt className="sr-only">Size</dt>
                <dd className={META_VALUE}>
                  <Users size={20} aria-hidden="true" className="shrink-0" />
                  {EMPLOYER_SIZE_LABEL[employer.size]}
                </dd>
              </div>
            ) : null}
          </dl>
          {hqElsewhere || since ? (
            <p className="type-body-sm -mt-2 text-ink-muted">
              {[hqElsewhere ? `Headquartered in ${hqElsewhere}` : null, since].filter(Boolean).join(". ")}
            </p>
          ) : null}
          <ProfileOutboundLinks
            employer={employer.slug}
            website={httpUrl(employer.website)}
            careersUrl={httpUrl(employer.careers_url)}
          />
        </div>
      </div>
    </Band>
  );
}
