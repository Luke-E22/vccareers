/**
 * The directory index's URL contract (SPEC 6 `/directory`, "server, URL params"; brand patterns.md
 * "Directory"). Pure and client-safe: the server page parses searchParams with it, and the client
 * filters build the next URL with it, so both always agree on what a URL means.
 *
 * Params, in the canonical order they serialize in:
 *   q            free-text search (name, city, industry or role), trimmed, at most 100 characters
 *   industry     industry slug
 *   city         one of the ten county cities (lib/geo.ts), as a slug: `thousand-oaks`
 *   size         `1-49`, `50-249`, `250-999` or `1000-plus`
 *   career_type  career type slug (the quiz links here: SPEC 9.1 `See all in the directory`)
 *   hiring       `1`: hiring now (an opening post in the last 30 days)
 *   members      `1`: members only
 *   page         2 and up: how many pages of 24 are shown (`Load more`)
 *
 * Parsing is lenient (city names in any case, `1000+`, `true`/`yes`/`on`) and drops anything it does
 * not recognise; serializing always writes the canonical form, so parse(serialize(q)) is q.
 */
import { COUNTY_CITIES } from "@/lib/geo";
import type { EmployerSearchParams, Paged, SizeBand } from "./types";

export const DIRECTORY_PATH = "/directory";

/** Cards per `Load more` step (brand patterns.md: 24 per page). */
export const DIRECTORY_PER_PAGE = 24;

/** Highest `page` honored, so a hand-typed URL cannot ask for an unbounded read (2,400 cards). */
export const DIRECTORY_MAX_PAGE = 100;

/** Longest search query kept from the URL. */
export const DIRECTORY_MAX_QUERY_LENGTH = 100;

/** URL param names. */
export const DIRECTORY_PARAMS = {
  q: "q",
  industry: "industry",
  city: "city",
  size: "size",
  careerType: "career_type",
  hiringNow: "hiring",
  membersOnly: "members",
  page: "page",
} as const;

export type CountyCity = (typeof COUNTY_CITIES)[number];

/** A parsed directory URL. Every field is set; "not filtered" is null, false or page 1. */
export interface DirectoryQuery {
  q: string | null;
  /** Industry slug. */
  industry: string | null;
  /** Canonical city name from lib/geo.ts COUNTY_CITIES. */
  city: CountyCity | null;
  size: SizeBand | null;
  /** Career type slug. */
  careerType: string | null;
  hiringNow: boolean;
  membersOnly: boolean;
  /** 1-based; pages 1..page are shown. */
  page: number;
}

export const EMPTY_DIRECTORY_QUERY: DirectoryQuery = Object.freeze({
  q: null,
  industry: null,
  city: null,
  size: null,
  careerType: null,
  hiringNow: false,
  membersOnly: false,
  page: 1,
});

/** The slugs that exist, so unknown values can be dropped. */
export interface DirectoryVocabulary {
  industries: readonly string[];
  careerTypes: readonly string[];
}

/** Next.js `searchParams` (awaited) or a URLSearchParams. */
export type RawDirectoryParams =
  | URLSearchParams
  | Readonly<Record<string, string | readonly string[] | undefined>>;

// ---------------------------------------------------------------------------------------------
// Vocabularies that are fixed in code
// ---------------------------------------------------------------------------------------------

export interface DirectorySizeOption {
  value: SizeBand;
  /** URL form. `1000+` would need escaping (a bare `+` in a query string is a space). */
  param: string;
  label: string;
}

/** SPEC 7 size bands, smallest first. */
export const DIRECTORY_SIZES: readonly DirectorySizeOption[] = [
  { value: "1-49", param: "1-49", label: "1 to 49" },
  { value: "50-249", param: "50-249", label: "50 to 249" },
  { value: "250-999", param: "250-999", label: "250 to 999" },
  { value: "1000+", param: "1000-plus", label: "1,000 or more" },
];

export interface DirectoryCityOption {
  name: CountyCity;
  param: string;
}

/** `Port Hueneme` -> `port-hueneme`. */
export function citySlug(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

/** The ten county cities, in lib/geo.ts order (alphabetical). */
export const DIRECTORY_CITIES: readonly DirectoryCityOption[] = COUNTY_CITIES.map((name) => ({
  name,
  param: citySlug(name),
}));

// ---------------------------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------------------------

function valuesOf(raw: RawDirectoryParams, key: string): string[] {
  if (raw instanceof URLSearchParams) return raw.getAll(key);
  const v = (raw as Record<string, string | readonly string[] | undefined>)[key];
  if (v === undefined) return [];
  return typeof v === "string" ? [v] : [...v];
}

/** The first value of `key` that `read` accepts, or null. Repeated params never combine. */
function firstValid<T>(raw: RawDirectoryParams, key: string, read: (v: string) => T | null): T | null {
  for (const v of valuesOf(raw, key)) {
    const parsed = read(v);
    if (parsed !== null) return parsed;
  }
  return null;
}

function normalizeQuery(v: string): string | null {
  const q = v.replace(/\s+/g, " ").trim().slice(0, DIRECTORY_MAX_QUERY_LENGTH).trim();
  return q === "" ? null : q;
}

function readSlug(vocab: readonly string[]): (v: string) => string | null {
  const known = new Set(vocab);
  return (v) => {
    const slug = v.trim().toLowerCase();
    return known.has(slug) ? slug : null;
  };
}

const CITY_BY_KEY = new Map<string, CountyCity>(
  COUNTY_CITIES.flatMap((name) => [
    [citySlug(name), name],
    [name.toLowerCase(), name],
  ]),
);

function readCity(v: string): CountyCity | null {
  const key = v.trim().toLowerCase().replace(/\s+/g, " ");
  return CITY_BY_KEY.get(key) ?? CITY_BY_KEY.get(key.replace(/ /g, "-")) ?? null;
}

const SIZE_BY_KEY = new Map<string, SizeBand>(
  DIRECTORY_SIZES.flatMap((s) => [
    [s.param, s.value],
    [s.value, s.value],
  ]),
);
// `?size=1000+` typed by hand arrives as "1000 " (a bare + is a space); trimmed, that is "1000".
SIZE_BY_KEY.set("1000", "1000+");

function readSize(v: string): SizeBand | null {
  return SIZE_BY_KEY.get(v.trim().toLowerCase()) ?? null;
}

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

function readFlag(v: string): true | null {
  return TRUE_VALUES.has(v.trim().toLowerCase()) ? true : null;
}

function readPage(v: string): number | null {
  const s = v.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return Math.min(n, DIRECTORY_MAX_PAGE);
}

/** Reads a directory URL's params. Unknown values and unknown params are dropped. */
export function parseDirectoryParams(raw: RawDirectoryParams, vocab: DirectoryVocabulary): DirectoryQuery {
  const P = DIRECTORY_PARAMS;
  return {
    q: firstValid(raw, P.q, normalizeQuery),
    industry: firstValid(raw, P.industry, readSlug(vocab.industries)),
    city: firstValid(raw, P.city, readCity),
    size: firstValid(raw, P.size, readSize),
    careerType: firstValid(raw, P.careerType, readSlug(vocab.careerTypes)),
    hiringNow: firstValid(raw, P.hiringNow, readFlag) ?? false,
    membersOnly: firstValid(raw, P.membersOnly, readFlag) ?? false,
    page: firstValid(raw, P.page, readPage) ?? 1,
  };
}

// ---------------------------------------------------------------------------------------------
// Serialize
// ---------------------------------------------------------------------------------------------

function sizeParam(size: SizeBand): string {
  return DIRECTORY_SIZES.find((s) => s.value === size)?.param ?? size;
}

/** The canonical params for a query, in a fixed order; defaults are left out. */
export function serializeDirectoryParams(query: DirectoryQuery): URLSearchParams {
  const P = DIRECTORY_PARAMS;
  const out = new URLSearchParams();
  const q = query.q === null ? null : normalizeQuery(query.q);
  if (q) out.set(P.q, q);
  if (query.industry) out.set(P.industry, query.industry);
  if (query.city) out.set(P.city, citySlug(query.city));
  if (query.size) out.set(P.size, sizeParam(query.size));
  if (query.careerType) out.set(P.careerType, query.careerType);
  if (query.hiringNow) out.set(P.hiringNow, "1");
  if (query.membersOnly) out.set(P.membersOnly, "1");
  if (query.page > 1) out.set(P.page, String(Math.min(Math.floor(query.page), DIRECTORY_MAX_PAGE)));
  return out;
}

/** `/directory` or `/directory?industry=healthcare&city=oxnard`. */
export function directoryHref(query: DirectoryQuery): string {
  const qs = serializeDirectoryParams(query).toString();
  return qs ? `${DIRECTORY_PATH}?${qs}` : DIRECTORY_PATH;
}

/**
 * The filters the search form must carry as hidden inputs, so a plain GET submit (no JavaScript)
 * keeps them. Leaves out `q` (the input itself) and `page` (a new search starts at page 1).
 */
export function directoryHiddenParams(query: DirectoryQuery): Record<string, string> {
  const params = serializeDirectoryParams({ ...query, q: null, page: 1 });
  return Object.fromEntries(params.entries());
}

// ---------------------------------------------------------------------------------------------
// State changes. Every one returns to page 1 except nextDirectoryPage.
// ---------------------------------------------------------------------------------------------

/** Filters that are single-choice Tag groups (one value or none). */
export type DirectoryChoiceKey = "industry" | "city" | "size" | "careerType";
/** Filters that are on/off Tags. */
export type DirectoryFlagKey = "hiringNow" | "membersOnly";
export type DirectoryFilterKey = DirectoryChoiceKey | DirectoryFlagKey;

/** Is `value` the selected one (or, with null, is the group unfiltered)? */
export function isChoiceSelected(query: DirectoryQuery, key: DirectoryChoiceKey, value: string | null): boolean {
  return query[key] === value;
}

/**
 * Picks `value` in a single-choice group, or clears the group when `value` is already selected or
 * null (the `All` Tag).
 */
export function toggleChoice(query: DirectoryQuery, key: DirectoryChoiceKey, value: string | null): DirectoryQuery {
  const next = value === null || query[key] === value ? null : value;
  return { ...query, [key]: next, page: 1 } as DirectoryQuery;
}

export function toggleFlag(query: DirectoryQuery, key: DirectoryFlagKey): DirectoryQuery {
  return { ...query, [key]: !query[key], page: 1 };
}

/** A new search keeps the filters and starts at page 1. */
export function withSearch(query: DirectoryQuery, q: string): DirectoryQuery {
  return { ...query, q: normalizeQuery(q), page: 1 };
}

/** Clears every filter but keeps the search text. */
export function clearDirectoryFilters(query: DirectoryQuery): DirectoryQuery {
  return { ...EMPTY_DIRECTORY_QUERY, q: query.q };
}

export function nextDirectoryPage(query: DirectoryQuery, shownPages: number): DirectoryQuery {
  return { ...query, page: Math.min(shownPages + 1, DIRECTORY_MAX_PAGE) };
}

/** Any filter Tag on (the search text does not count). */
export function hasDirectoryFilters(query: DirectoryQuery): boolean {
  return Boolean(
    query.industry || query.city || query.size || query.careerType || query.hiringNow || query.membersOnly,
  );
}

/** The plain `/directory` view: no search, no filters, page 1. Only this view is indexable. */
export function isDefaultDirectoryQuery(query: DirectoryQuery): boolean {
  return !query.q && !hasDirectoryFilters(query) && query.page === 1;
}

export function sameDirectoryQuery(a: DirectoryQuery, b: DirectoryQuery): boolean {
  return directoryHref(a) === directoryHref(b);
}

// ---------------------------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------------------------

/** lib/data searchEmployers params for a query (paging is added by fetchDirectoryPages). */
export function toEmployerSearchParams(query: DirectoryQuery): EmployerSearchParams {
  const out: EmployerSearchParams = {};
  if (query.q) out.q = query.q;
  if (query.industry) out.industry = query.industry;
  if (query.city) out.city = query.city;
  if (query.size) out.size = query.size;
  if (query.careerType) out.careerType = query.careerType;
  if (query.membersOnly) out.membersOnly = true;
  if (query.hiringNow) out.hiringNow = true;
  return out;
}

/** The claim flow on Join for a basic listing (SPEC 10.2, patterns.md "Claim this listing"). */
export function directoryClaimHref(employerSlug: string): string {
  return `/join?employer=${encodeURIComponent(employerSlug)}`;
}

// ---------------------------------------------------------------------------------------------
// Paths and breadcrumbs for the directory's other pages
// ---------------------------------------------------------------------------------------------

/** The industries index. */
export const DIRECTORY_INDUSTRIES_PATH = `${DIRECTORY_PATH}/industries`;

/** `/directory/haas-automation`. */
export function employerProfilePath(slug: string): string {
  return `${DIRECTORY_PATH}/${encodeURIComponent(slug)}`;
}

/** `/directory/industries/healthcare`. */
export function industryPagePath(slug: string): string {
  return `${DIRECTORY_INDUSTRIES_PATH}/${encodeURIComponent(slug)}`;
}

/** The directory filtered to one industry (`/directory?industry=healthcare`). */
export function industryDirectoryHref(industrySlug: string): string {
  return directoryHref({ ...EMPTY_DIRECTORY_QUERY, industry: industrySlug });
}

/** One breadcrumb: the visible trail and the BreadcrumbList JSON-LD are built from the same list. */
export interface DirectoryCrumb {
  name: string;
  /** Root-relative path. */
  path: string;
}

const HOME_CRUMB: DirectoryCrumb = { name: "Home", path: "/" };
const DIRECTORY_CRUMB: DirectoryCrumb = { name: "Directory", path: DIRECTORY_PATH };
const INDUSTRIES_CRUMB: DirectoryCrumb = { name: "Industries", path: DIRECTORY_INDUSTRIES_PATH };

/** Home, Directory, then `items`; the last item is the current page. */
export function directoryTrail(...items: DirectoryCrumb[]): DirectoryCrumb[] {
  return [HOME_CRUMB, DIRECTORY_CRUMB, ...items];
}

/** Home, Directory, Industries: the industries index. */
export function industriesTrail(): DirectoryCrumb[] {
  return directoryTrail(INDUSTRIES_CRUMB);
}

/** Home, Directory, Industries, the industry. */
export function industryTrail(industry: { slug: string; name: string }): DirectoryCrumb[] {
  return directoryTrail(INDUSTRIES_CRUMB, { name: industry.name, path: industryPagePath(industry.slug) });
}

/** Home, Directory, the employer's industry when it has one, the employer. */
export function employerTrail(employer: {
  slug: string;
  name: string;
  industry: string | null;
  industry_name: string | null;
}): DirectoryCrumb[] {
  const industry =
    employer.industry && employer.industry_name
      ? [{ name: employer.industry_name, path: industryPagePath(employer.industry) }]
      : [];
  return directoryTrail(...industry, { name: employer.name, path: employerProfilePath(employer.slug) });
}

export interface DirectoryPages<T> {
  /** Pages 1..pagesShown, in order. */
  items: T[];
  total: number;
  /** How many pages of `perPage` the items fill (at least 1). */
  pagesShown: number;
  hasMore: boolean;
}

/** Largest read per call: a multiple of 24 under lib/data's MAX_PER_PAGE (100). */
const FETCH_CHUNK = 96;

/**
 * Pages 1..`throughPage` of a search, as one list (`Load more` shows everything so far, so a
 * reload or a shared link at page 3 shows all 72 cards). Reads in chunks of 96 so a deep page is a
 * few calls, not one per page: the first call learns the total, the rest run in parallel, and a
 * page past the end is clamped to the last page.
 */
export async function fetchDirectoryPages<T>(
  fetchPage: (page: number, perPage: number) => Promise<Paged<T>>,
  throughPage: number,
  perPage: number = DIRECTORY_PER_PAGE,
): Promise<DirectoryPages<T>> {
  const wantedPages = Math.max(1, Math.min(Math.floor(throughPage) || 1, DIRECTORY_MAX_PAGE));
  const wanted = wantedPages * perPage;
  const chunk = Math.max(perPage, Math.floor(FETCH_CHUNK / perPage) * perPage);

  const first = await fetchPage(1, Math.min(wanted, chunk));
  const total = first.total;
  const needed = Math.min(wanted, total);
  const items = [...first.items];
  if (needed > items.length) {
    const calls: Promise<Paged<T>>[] = [];
    for (let page = 2; (page - 1) * chunk < needed; page++) calls.push(fetchPage(page, chunk));
    for (const res of await Promise.all(calls)) items.push(...res.items);
  }
  const shown = items.slice(0, needed);
  const pagesShown = Math.max(1, Math.ceil(shown.length / perPage));
  return { items: shown, total, pagesShown, hasMore: total > shown.length };
}

// ---------------------------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------------------------

function employers(n: number): string {
  return n === 1 ? "employer" : "employers";
}

/**
 * The count line over the grid (body-sm, in the aria-live region): `Showing all 20 employers`,
 * `Showing 24 of 400 employers`, `3 employers match`, `Showing 24 of 60 matching employers`.
 */
export function directoryCountLine(shown: number, total: number, filtered: boolean): string {
  if (total === 0) return "0 employers match";
  if (!filtered) {
    return shown >= total ? `Showing all ${total} ${employers(total)}` : `Showing ${shown} of ${total} employers`;
  }
  return shown >= total
    ? `${total} ${employers(total)} ${total === 1 ? "matches" : "match"}`
    : `Showing ${shown} of ${total} matching employers`;
}

/** The search placeholder, which teaches and carries the live count (patterns.md "Directory"). */
export function directoryPlaceholder(listed: number): string {
  return `Search ${listed} ${employers(listed)} by name, city or role`;
}

export const DIRECTORY_EMPTY_STATE = "No employers match. Clear a filter or try a city name.";

/** Names for the parts of a query, for a filtered view's title. */
export interface DirectoryLabels {
  industryName?: string | null;
  careerTypeTitle?: string | null;
}

/** `Healthcare, Oxnard, Members only`: the active search and filters in words. */
export function describeDirectoryQuery(query: DirectoryQuery, labels: DirectoryLabels = {}): string[] {
  const parts: string[] = [];
  if (query.q) parts.push(`"${query.q}"`);
  if (query.industry) parts.push(labels.industryName ?? query.industry);
  if (query.city) parts.push(query.city);
  if (query.size) parts.push(`${DIRECTORY_SIZES.find((s) => s.value === query.size)?.label ?? query.size} people`);
  if (query.careerType) parts.push(`Hiring for ${labels.careerTypeTitle ?? query.careerType}`);
  if (query.hiringNow) parts.push("Hiring now");
  if (query.membersOnly) parts.push("Members only");
  return parts;
}
