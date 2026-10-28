/**
 * Pure helpers for the employer sweep (data/employers-sweep.csv, SPEC 11): slugs, email domains,
 * canonical city names and the publish rule. Shared by scripts/import-sweep.ts and the seed store
 * so seed mode lists exactly the employers an import would publish.
 */
import { COUNTY_CITIES, regionForCity, regionsForCities, type Region } from "@/lib/geo";

/** Header of employers-sweep.csv, in order (data/README.md). */
export const SWEEP_COLUMNS = [
  "slug",
  "name",
  "website",
  "careers_url",
  "industry",
  "sector",
  "size",
  "hq_city",
  "cities",
  "summary",
  "source",
  "source_url",
  "priority",
  "contact_name",
  "contact_title",
  "contact_email",
  "contact_phone",
  "outreach_notes",
] as const;

/**
 * Optional provenance columns that may follow the SPEC 11 columns in employers-sweep.csv
 * (data/README.md). They are never imported: `summary_sources` lists the pages (semicolon
 * separated) that back the summary when it is not source_url, and `confirm` holds open
 * [CONFIRM: ...] questions about the row.
 */
export const SWEEP_OPTIONAL_COLUMNS = ["summary_sources", "confirm"] as const;

/** Header of employer-career-types.csv, in order (data/README.md). */
export const EMPLOYER_CAREER_TYPE_COLUMNS = ["employer_slug", "career_type_slug", "note", "source_url"] as const;

/**
 * Optional provenance columns of employer-career-types.csv, never imported: `evidence` is the
 * posting or job class seen at source_url and the date it was seen; `confirm` holds open
 * [CONFIRM: ...] questions. `note` is public (anon can read it), so questions never go there.
 */
export const EMPLOYER_CAREER_TYPE_OPTIONAL_COLUMNS = ["evidence", "confirm"] as const;

/** Lowercase kebab slug from a name: "Haas Automation, Inc." -> "haas-automation-inc". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Adds https:// when a sweep URL has no scheme ("haascnc.com" -> "https://haascnc.com"). */
export function withScheme(url: string): string {
  const trimmed = url.trim();
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** The domain used for claim verification (SPEC 10.2 step 3): the website's host without www. */
export function emailDomainFromWebsite(website: string | null): string | null {
  if (!website) return null;
  try {
    const host = new URL(withScheme(website)).hostname.toLowerCase().replace(/\.$/, "");
    const domain = host.replace(/^www\d*\./, "");
    return domain.includes(".") ? domain : null;
  } catch {
    return null;
  }
}

const CANONICAL_CITY = new Map<string, string>(COUNTY_CITIES.map((c) => [c.toLowerCase(), c]));
CANONICAL_CITY.set("san buenaventura", "Ventura");

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

/**
 * Canonical spelling for a Ventura County place: the ten cities as spelled in lib/geo.ts
 * ("san buenaventura" becomes "Ventura"), other known places in title case, unknown places
 * trimmed as given.
 */
export function canonicalCity(city: string): string {
  const trimmed = city.trim().replace(/\s+/g, " ");
  const key = trimmed.toLowerCase();
  const canonical = CANONICAL_CITY.get(key);
  if (canonical) return canonical;
  return regionForCity(trimmed) ? titleCase(trimmed) : trimmed;
}

/** True when lib/geo.ts knows the place (it maps to a region). */
export function isCountyPlace(city: string): boolean {
  return regionForCity(city) !== null;
}

/** Splits the semicolon-separated cities cell into distinct canonical names, in order. */
export function parseCities(cell: string | null | undefined): string[] {
  if (!cell) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of cell.split(";")) {
    if (!part.trim()) continue;
    const city = canonicalCity(part);
    const key = city.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(city);
  }
  return out;
}

export function regionsFor(cities: readonly string[]): Region[] {
  return regionsForCities(cities);
}

export type PublishRequirement = "name" | "website" | "cities";

/** SPEC 11: a sweep row is published when it has a name, a website and at least one city. */
export function missingForPublish(row: {
  name: string | null;
  website: string | null;
  cities: readonly string[];
}): PublishRequirement[] {
  const missing: PublishRequirement[] = [];
  if (!row.name?.trim()) missing.push("name");
  if (!row.website?.trim()) missing.push("website");
  if (row.cities.length === 0) missing.push("cities");
  return missing;
}

/** The city an employer card shows: the HQ when it is one of the county sites, else the first site. */
export function displayCity(hqCity: string | null, cities: readonly string[]): string | null {
  if (hqCity && cities.some((c) => c.toLowerCase() === hqCity.toLowerCase())) return hqCity;
  return cities[0] ?? hqCity ?? null;
}
