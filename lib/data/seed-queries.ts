/**
 * Seed-mode implementations of the lib/data queries, as pure functions of a SeedStore. They mirror
 * what RLS, employers_public and search_employers return from Supabase: published rows only,
 * hidden employers never, members-only description blanked for everyone else.
 */
import type { SeedStore, StoreEmployer } from "./seed-model";
import {
  compareDirectory,
  compareMatches,
  orderHiringFor,
  paged,
  pageWindow,
  publicView,
  queryTerms,
  toCardData,
} from "./shared";
import type {
  CareerType,
  CareerTypeDetail,
  EmployerCardData,
  EmployerMatch,
  EmployerProfile,
  EmployerPublic,
  EmployerSearchParams,
  FeaturedPlacement,
  Industry,
  Institution,
  Paged,
  Region,
  SiteCounts,
} from "./types";

// ---------------------------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------------------------

export function seedIndustries(store: SeedStore): Industry[] {
  return store.industries;
}

export function seedIndustry(store: SeedStore, slug: string): Industry | null {
  return store.industryBySlug.get(slug) ?? null;
}

export function seedInstitutions(store: SeedStore): Institution[] {
  return store.institutions;
}

function withoutSteps(ct: CareerTypeDetail): CareerType {
  const { pathway_steps: _steps, ...rest } = ct;
  return rest;
}

/** Published career types, by title. */
export function seedCareerTypes(store: SeedStore): CareerType[] {
  return store.careerTypes.filter((ct) => ct.published).map(withoutSteps);
}

export function seedCareerType(store: SeedStore, slug: string): CareerTypeDetail | null {
  const ct = store.careerTypeBySlug.get(slug);
  return ct?.published ? ct : null;
}

/** Published career types in the order of `slugs`; unknown or unpublished slugs are skipped. */
export function seedCareerTypesBySlugs(store: SeedStore, slugs: readonly string[]): CareerType[] {
  return slugs
    .map((slug) => store.careerTypeBySlug.get(slug))
    .filter((ct): ct is CareerTypeDetail => Boolean(ct?.published))
    .map(withoutSteps);
}

// ---------------------------------------------------------------------------------------------
// Employers
// ---------------------------------------------------------------------------------------------

function isPublic(e: StoreEmployer): boolean {
  return e.published && e.status !== "hidden";
}

function toPublic(e: StoreEmployer): EmployerPublic {
  const { published: _published, ...rest } = e;
  return publicView(rest);
}

/** Published career types an employer hires for, in file order. */
function linksOf(store: SeedStore, employerSlug: string): { slug: string; title: string; note: string | null }[] {
  return store.employerCareerTypes
    .filter((l) => l.employer_slug === employerSlug)
    .map((l) => {
      const ct = store.careerTypeBySlug.get(l.career_type_slug);
      return ct?.published ? { slug: ct.slug, title: ct.title, note: l.note } : null;
    })
    .filter((l): l is { slug: string; title: string; note: string | null } => l !== null);
}

function industryName(store: SeedStore, slug: string | null): string | null {
  return slug ? (store.industryBySlug.get(slug)?.name ?? null) : null;
}

function card(store: SeedStore, e: StoreEmployer, matched: readonly string[] = []): EmployerCardData {
  return toCardData(toPublic(e), industryName(store, e.industry), orderHiringFor(linksOf(store, e.slug), matched));
}

/** The words search_employers matches against: name, industry name, career type titles, cities, HQ. */
function searchText(store: SeedStore, e: StoreEmployer): string {
  return [e.name, industryName(store, e.industry), ...linksOf(store, e.slug).map((l) => l.title), ...e.cities, e.hq_city]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/**
 * Directory search, mirroring search_employers(q, filters): every word of q must appear
 * (case-insensitive, partial words allowed) in the employer's name, industry name, career type
 * titles, cities or HQ city; filters narrow further; members first, then name.
 * Seed data has no news posts, so hiringNow matches nothing.
 */
export function seedSearchEmployers(store: SeedStore, params: EmployerSearchParams = {}): Paged<EmployerCardData> {
  const w = pageWindow(params.page, params.perPage);
  const terms = queryTerms(params.q);
  const city = params.city?.trim().toLowerCase();
  const hits = store.employers.filter((e) => {
    if (!isPublic(e)) return false;
    if (params.industry && e.industry !== params.industry) return false;
    if (city && !e.cities.some((c) => c.toLowerCase() === city)) return false;
    if (params.size && e.size !== params.size) return false;
    if (params.region && !e.region.includes(params.region)) return false;
    if (params.careerType && !linksOf(store, e.slug).some((l) => l.slug === params.careerType)) return false;
    if (params.membersOnly && e.status !== "member") return false;
    if (params.hiringNow) return false;
    if (terms.length > 0) {
      const haystack = searchText(store, e);
      if (!terms.every((t) => haystack.includes(t))) return false;
    }
    return true;
  });
  hits.sort(compareDirectory);
  return paged(
    hits.slice(w.from, w.to + 1).map((e) => card(store, e)),
    hits.length,
    w,
  );
}

export function seedEmployer(store: SeedStore, slug: string): EmployerProfile | null {
  const e = store.employerBySlug.get(slug);
  if (!e || !isPublic(e)) return null;
  return {
    ...toPublic(e),
    industry_name: industryName(store, e.industry),
    hiringFor: linksOf(store, e.slug),
  };
}

/**
 * SPEC 9.1: published employers with status member or basic that hire for any of the career
 * types, with the slugs they matched. Members first; within each group, a site in `region` first,
 * then more matches, then name. Lapsed and hidden employers are left out.
 */
export function seedEmployersForCareerTypes(
  store: SeedStore,
  careerTypeSlugs: readonly string[],
  opts: { region?: Region | null } = {},
): EmployerMatch[] {
  const wanted = careerTypeSlugs.filter((s) => store.careerTypeBySlug.get(s)?.published);
  if (wanted.length === 0) return [];
  const matches: EmployerMatch[] = [];
  for (const e of store.employers) {
    if (!isPublic(e) || (e.status !== "member" && e.status !== "basic")) continue;
    const linked = new Set(linksOf(store, e.slug).map((l) => l.slug));
    const matched = wanted.filter((s) => linked.has(s));
    if (matched.length === 0) continue;
    matches.push({
      ...card(store, e, matched),
      matchedCareerTypes: matched,
      inRegion: opts.region ? e.region.includes(opts.region) : false,
    });
  }
  return matches.sort(compareMatches);
}

/** Active featured placements of public member employers (SPEC 9.2), by employer slug. */
export function seedActiveFeaturedPlacements(store: SeedStore): FeaturedPlacement[] {
  return store.featured
    .filter((f) => f.status === "active")
    .map((f) => {
      const e = store.employerBySlug.get(f.employer_slug);
      if (!e || !isPublic(e) || e.status !== "member") return null;
      return {
        employerSlug: e.slug,
        employerName: e.name,
        weight: f.weight,
        notes: f.notes,
        careerTypeSlugs: linksOf(store, e.slug).map((l) => l.slug),
      };
    })
    .filter((f): f is FeaturedPlacement => f !== null)
    .sort((a, b) => a.employerSlug.localeCompare(b.employerSlug));
}

export function seedSiteCounts(store: SeedStore): SiteCounts {
  return {
    employersListed: store.employers.filter(isPublic).length,
    careerTypes: store.careerTypes.filter((ct) => ct.published).length,
  };
}
