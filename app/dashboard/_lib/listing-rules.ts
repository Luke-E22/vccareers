/**
 * Validation for the listing editor (/dashboard/listing), the same fields as onboarding
 * (SPEC 10.2 step 4): logo, summary, description, hiring-for career types (max 10), cities,
 * website and careers URL, plus industry, size and HQ city, which employer users may also update
 * (column grants in 20261027000400_rls.sql). Pure, so it is unit-tested.
 *
 * The limits and the logo check are shared with onboarding (components/join/listing-schema.ts),
 * so a listing that saves in one editor saves in the other and every logo meets the 512px rule.
 */
import { z } from "zod";
import { CAREER_TYPES_MAX, DESCRIPTION_MAX, SUMMARY_MAX } from "@/components/join/listing-schema";
import { regionForCity } from "@/lib/geo";
import { markdownIssues, normalizeWebUrl, type FieldErrors } from "./post-rules";

export { checkLogo, DESCRIPTION_MAX, LOGO_MAX_BYTES, SUMMARY_MAX, type LogoCheck } from "@/components/join/listing-schema";
/** SPEC 7: max 10 career types per employer (trigger enforce_employer_career_type_limit). */
export const HIRING_FOR_MAX = CAREER_TYPES_MAX;
export const HQ_CITY_MAX = 80;

export const SIZE_BANDS = ["1-49", "50-249", "250-999", "1000+"] as const;
export type SizeBandValue = (typeof SIZE_BANDS)[number];
export const SIZE_LABEL: Record<SizeBandValue, string> = {
  "1-49": "1 to 49 people",
  "50-249": "50 to 249 people",
  "250-999": "250 to 999 people",
  "1000+": "1,000 or more people",
};

export type ListingField =
  | "summary"
  | "description"
  | "website"
  | "careers_url"
  | "industry"
  | "size"
  | "hq_city"
  | "cities"
  | "career_types"
  | "logo";

export interface ListingInput {
  summary: string;
  description: string | null;
  website: string | null;
  careersUrl: string | null;
  industrySlug: string | null;
  size: SizeBandValue | null;
  hqCity: string | null;
  cities: string[];
  careerTypeSlugs: string[];
}

export interface ListingRaw {
  summary: string;
  description: string;
  website: string;
  careers_url: string;
  industry: string;
  size: string;
  hq_city: string;
  cities: string[];
  career_types: string[];
}

export interface ListingOptions {
  industrySlugs: ReadonlySet<string>;
  careerTypeSlugs: ReadonlySet<string>;
  /** Career types the employer has now: a set over 10 that admin made may shrink but not grow. */
  currentCareerTypeSlugs: readonly string[];
}

const raw = z.object({
  summary: z.string(),
  description: z.string(),
  website: z.string(),
  careers_url: z.string(),
  industry: z.string(),
  size: z.string(),
  hq_city: z.string(),
  cities: z.array(z.string()),
  career_types: z.array(z.string()),
});

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const HTML_TAG = /<\/?[a-z][\w-]*(?:\s[^>]*)?\/?>/i;

export type ListingFormResult = { ok: true; data: ListingInput } | { ok: false; fieldErrors: FieldErrors<ListingField> };

export function parseListingForm(input: ListingRaw, options: ListingOptions): ListingFormResult {
  const parsed = raw.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: { summary: "Something in the form could not be read. Try again." } };
  const v = parsed.data;
  const errors: FieldErrors<ListingField> = {};

  const summary = collapse(v.summary);
  if (!summary) errors.summary = "Add a one-sentence summary of what you do.";
  else if (summary.length > SUMMARY_MAX) errors.summary = `Keep the summary under 160 characters. It is ${summary.length} now.`;
  else if (HTML_TAG.test(summary)) errors.summary = "The summary is plain text. Remove the HTML tags.";

  const description = v.description.replace(/\r\n?/g, "\n").trim();
  if (description.length > DESCRIPTION_MAX) {
    errors.description = `Keep the description under ${DESCRIPTION_MAX.toLocaleString("en-US")} characters. It is ${description.length.toLocaleString("en-US")} now.`;
  } else if (description) {
    const issues = markdownIssues(description);
    if (issues.length > 0) errors.description = issues[0];
  }

  let website: string | null = null;
  if (v.website.trim()) {
    website = normalizeWebUrl(v.website);
    if (!website) errors.website = "Enter your website address, like https://example.com.";
  }
  let careersUrl: string | null = null;
  if (v.careers_url.trim()) {
    careersUrl = normalizeWebUrl(v.careers_url);
    if (!careersUrl) errors.careers_url = "Enter the address of your careers page, like https://example.com/careers.";
  }

  let industrySlug: string | null = null;
  if (v.industry.trim()) {
    if (options.industrySlugs.has(v.industry.trim())) industrySlug = v.industry.trim();
    else errors.industry = "Choose an industry from the list.";
  }

  let size: SizeBandValue | null = null;
  if (v.size.trim()) {
    const s = z.enum(SIZE_BANDS).safeParse(v.size.trim());
    if (s.success) size = s.data;
    else errors.size = "Choose a size from the list.";
  }

  const hqCity = collapse(v.hq_city);
  if (hqCity.length > HQ_CITY_MAX) errors.hq_city = `Keep the city under ${HQ_CITY_MAX} characters.`;

  const cities = [...new Set(v.cities.map(collapse).filter(Boolean))];
  if (cities.length === 0) errors.cities = "Pick at least one city where you have a site.";
  else if (cities.some((c) => regionForCity(c) === null)) errors.cities = "Pick cities from the list.";

  const careerTypeSlugs = [...new Set(v.career_types.map((s) => s.trim()).filter(Boolean))];
  const current = new Set(options.currentCareerTypeSlugs);
  const added = careerTypeSlugs.filter((s) => !current.has(s));
  if (careerTypeSlugs.some((s) => !options.careerTypeSlugs.has(s))) errors.career_types = "Pick career types from the list.";
  else if (careerTypeSlugs.length > HIRING_FOR_MAX && added.length > 0) {
    errors.career_types = `Pick up to ${HIRING_FOR_MAX} career types. You picked ${careerTypeSlugs.length}.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    data: { summary, description: description || null, website, careersUrl, industrySlug, size, hqCity: hqCity || null, cities, careerTypeSlugs },
  };
}

/** The career type rows to add and remove so the employer's set becomes `next`. */
export function diffCareerTypes(current: readonly string[], next: readonly string[]): { add: string[]; remove: string[] } {
  const now = new Set(current);
  const want = new Set(next);
  return { add: next.filter((s) => !now.has(s)), remove: current.filter((s) => !want.has(s)) };
}
