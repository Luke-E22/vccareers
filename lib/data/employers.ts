import "server-only";

import { hasSupabase } from "@/lib/env";
import { industryLookup } from "./industries";
import { toEmployerPublic } from "./mappers";
import {
  seedActiveFeaturedPlacements,
  seedEmployer,
  seedEmployersForCareerTypes,
  seedSearchEmployers,
} from "./seed-queries";
import { getSeedStore } from "./seed-store";
import { compareMatches, orderHiringFor, paged, pageWindow, toCardData } from "./shared";
import { dbError, publicDb, serviceDbOrNull } from "./supabase";
import type {
  EmployerCardData,
  EmployerMatch,
  EmployerProfile,
  EmployerSearchParams,
  FeaturedPlacement,
  HiringFor,
  Paged,
  Region,
} from "./types";

/** employers_public columns lib/data reads (never select("*") on employers: see database.types.ts). */
const EMPLOYER_COLUMNS =
  "id, slug, name, website, careers_url, industry_id, sector, size, hq_city, cities, region, summary, description, logo_url, status, claimed_at, source, source_url";

/** PostgREST puts .in() lists in the URL; keep each request well under URL length limits. */
const IN_CHUNK = 150;

function chunks<T>(items: readonly T[], size = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Published career types each employer hires for, in the order they were added. */
async function hiringForByEmployer(employerIds: readonly string[]): Promise<Map<string, HiringFor[]>> {
  const out = new Map<string, HiringFor[]>();
  for (const ids of chunks([...new Set(employerIds)])) {
    const { data, error } = await publicDb()
      .from("employer_career_types")
      .select("employer_id, note, created_at, career_types(slug, title)")
      .in("employer_id", ids)
      .order("created_at");
    if (error) throw dbError("employer_career_types", error);
    for (const row of data) {
      if (!row.career_types) continue; // unpublished career type (hidden by RLS)
      const list = out.get(row.employer_id) ?? [];
      list.push({ slug: row.career_types.slug, title: row.career_types.title, note: row.note });
      out.set(row.employer_id, list);
    }
  }
  return out;
}

/**
 * Directory search (SPEC 5 "Search", Phase 4) through the search_employers RPC: full-text and
 * trigram over name, industry, career types and cities; members first. Seed mode mirrors it.
 */
export async function searchEmployers(params: EmployerSearchParams = {}): Promise<Paged<EmployerCardData>> {
  if (!hasSupabase) return seedSearchEmployers(getSeedStore(), params);
  const w = pageWindow(params.page, params.perPage);
  const filters: Record<string, string | boolean> = {};
  if (params.industry) filters.industry = params.industry;
  if (params.city) filters.city = params.city;
  if (params.size) filters.size = params.size;
  if (params.region) filters.region = params.region;
  if (params.careerType) filters.career_type = params.careerType;
  if (params.membersOnly) filters.members_only = true;
  if (params.hiringNow) filters.hiring_now = true;
  const args = { q: params.q?.trim() ?? "", filters };

  const { data, error, count } = await publicDb()
    .rpc("search_employers", args, { count: "exact" })
    .range(w.from, w.to);
  if (error) {
    if (error.code === "PGRST103") {
      // Page past the end: report the real total with an empty page.
      const head = await publicDb().rpc("search_employers", args, { count: "exact", head: true });
      if (head.error) throw dbError("searchEmployers", head.error);
      return paged([], head.count ?? 0, w);
    }
    throw dbError("searchEmployers", error);
  }
  const [industries, hiring] = await Promise.all([industryLookup(), hiringForByEmployer(data.map((r) => r.id))]);
  const items = data.map((row) => {
    const industry = row.industry_id ? industries.get(row.industry_id) : undefined;
    return toCardData(
      toEmployerPublic(row, industry?.slug ?? null),
      industry?.name ?? null,
      (hiring.get(row.id) ?? []).map((h) => h.title),
    );
  });
  return paged(items, count ?? items.length, w);
}

/** A public employer profile with the career types they hire for, or null. */
export async function getEmployer(slug: string): Promise<EmployerProfile | null> {
  if (!hasSupabase) return seedEmployer(getSeedStore(), slug);
  const { data, error } = await publicDb().from("employers_public").select(EMPLOYER_COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw dbError("getEmployer", error);
  if (!data) return null;
  const [industries, hiring] = await Promise.all([industryLookup(), hiringForByEmployer([data.id])]);
  const industry = data.industry_id ? industries.get(data.industry_id) : undefined;
  return {
    ...toEmployerPublic(data, industry?.slug ?? null),
    industry_name: industry?.name ?? null,
    hiringFor: hiring.get(data.id) ?? [],
  };
}

/** Latest published post per employer (RLS shows only posts of active memberships). */
async function latestPostAt(employerIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const ids of chunks(employerIds)) {
    const { data, error } = await publicDb()
      .from("news_posts")
      .select("employer_id, published_at")
      .in("employer_id", ids)
      .eq("status", "published")
      .order("published_at", { ascending: false });
    if (error) throw dbError("news_posts", error);
    for (const row of data) if (row.published_at && !out.has(row.employer_id)) out.set(row.employer_id, row.published_at);
  }
  return out;
}

/**
 * Employers for quiz results (SPEC 9.1): published employers with status member or basic that
 * hire for any of `careerTypeSlugs` (the taker's top five), each with the slugs it matched.
 * Order: members, then basic listings; within each, a site in `region` first, then more matching
 * career types, then the most recent news post, then name. The featured card is chosen separately
 * (lib/quiz/featured.ts with getActiveFeaturedPlacements) and is never ranked here as a match.
 */
export async function getEmployersForCareerTypes(
  careerTypeSlugs: readonly string[],
  opts: { region?: Region | null } = {},
): Promise<EmployerMatch[]> {
  if (!hasSupabase) return seedEmployersForCareerTypes(getSeedStore(), careerTypeSlugs, opts);
  const wanted = [...new Set(careerTypeSlugs)];
  if (wanted.length === 0) return [];
  const db = publicDb();

  const cts = await db.from("career_types").select("id, slug").eq("published", true).in("slug", wanted);
  if (cts.error) throw dbError("getEmployersForCareerTypes", cts.error);
  const slugById = new Map(cts.data.map((c) => [c.id, c.slug]));
  if (slugById.size === 0) return [];

  const links = await db
    .from("employer_career_types")
    .select("employer_id, career_type_id")
    .in("career_type_id", [...slugById.keys()]);
  if (links.error) throw dbError("getEmployersForCareerTypes", links.error);
  const matchedById = new Map<string, Set<string>>();
  for (const l of links.data) {
    const slug = slugById.get(l.career_type_id);
    if (!slug) continue;
    const set = matchedById.get(l.employer_id) ?? new Set<string>();
    set.add(slug);
    matchedById.set(l.employer_id, set);
  }

  const employers = [];
  for (const ids of chunks([...matchedById.keys()])) {
    const { data, error } = await db
      .from("employers_public")
      .select(EMPLOYER_COLUMNS)
      .in("id", ids)
      .in("status", ["member", "basic"]);
    if (error) throw dbError("getEmployersForCareerTypes", error);
    employers.push(...data);
  }
  const ids = employers.map((e) => e.id);
  const memberIds = employers.filter((e) => e.status === "member").map((e) => e.id);
  const [industries, hiring, latest] = await Promise.all([
    industryLookup(),
    hiringForByEmployer(ids),
    latestPostAt(memberIds),
  ]);

  return employers
    .map((row) => {
      const industry = row.industry_id ? industries.get(row.industry_id) : undefined;
      const matched = wanted.filter((s) => matchedById.get(row.id)?.has(s));
      return {
        ...toCardData(
          toEmployerPublic(row, industry?.slug ?? null),
          industry?.name ?? null,
          orderHiringFor(hiring.get(row.id) ?? [], matched),
        ),
        matchedCareerTypes: matched,
        inRegion: opts.region ? row.region.includes(opts.region) : false,
        latestPostAt: latest.get(row.id) ?? null,
      };
    })
    .sort(compareMatches)
    .map(({ latestPostAt: _latest, ...match }) => match);
}

/**
 * Active featured placements (SPEC 9.2) of public member employers, with the career types each
 * hires for (the fit gate input for lib/quiz/featured.ts) and the notes /about/featured lists.
 *
 * RLS gives anon no read on featured_placements, so with Supabase this reads the placement rows
 * with the service role (server only; employer slug, weight and notes are public facts on
 * /about/featured). Without SUPABASE_SERVICE_ROLE_KEY it returns no placements.
 * [CONFIRM: add a narrow anon policy on featured_placements (active rows: employer_id, weight,
 * notes) so this can use the anon client like every other public read (SPEC 5)?]
 */
export async function getActiveFeaturedPlacements(): Promise<FeaturedPlacement[]> {
  if (!hasSupabase) return seedActiveFeaturedPlacements(getSeedStore());
  const service = serviceDbOrNull();
  if (!service) {
    console.warn("[lib/data] getActiveFeaturedPlacements: SUPABASE_SERVICE_ROLE_KEY is not set; no featured placements");
    return [];
  }
  const { data, error } = await service
    .from("featured_placements")
    .select("employer_id, weight, notes, starts_at, ends_at")
    .eq("status", "active");
  if (error) throw dbError("getActiveFeaturedPlacements", error);
  const now = Date.now();
  const live = data.filter(
    (f) => (!f.starts_at || Date.parse(f.starts_at) <= now) && (!f.ends_at || Date.parse(f.ends_at) > now),
  );
  if (live.length === 0) return [];

  const employerIds = [...new Set(live.map((f) => f.employer_id))];
  const emps = await publicDb()
    .from("employers_public")
    .select("id, slug, name")
    .in("id", employerIds)
    .eq("status", "member");
  if (emps.error) throw dbError("getActiveFeaturedPlacements", emps.error);
  const employerById = new Map(emps.data.map((e) => [e.id, e]));
  const hiring = await hiringForByEmployer([...employerById.keys()]);

  return live
    .map((f) => {
      const e = employerById.get(f.employer_id);
      if (!e) return null;
      return {
        employerSlug: e.slug,
        employerName: e.name,
        weight: f.weight,
        notes: f.notes,
        careerTypeSlugs: (hiring.get(e.id) ?? []).map((h) => h.slug),
      };
    })
    .filter((f): f is FeaturedPlacement => f !== null)
    .sort((a, b) => a.employerSlug.localeCompare(b.employerSlug));
}

// ---------------------------------------------------------------------------------------------
// Employer profiles and industry pages (Phase 4)
// ---------------------------------------------------------------------------------------------

/** PostgREST returns at most 1000 rows per request by default. */
const SLUG_PAGE = 1000;

/**
 * Slugs of every public employer profile (published and not hidden, as employers_public shows
 * them), sorted. For generateStaticParams on /directory/[slug] and its OG image.
 */
export async function getPublishedEmployerSlugs(): Promise<string[]> {
  if (!hasSupabase) {
    return getSeedStore()
      .employers.filter((e) => e.published && e.status !== "hidden")
      .map((e) => e.slug)
      .sort();
  }
  const out: string[] = [];
  for (let from = 0; ; from += SLUG_PAGE) {
    const { data, error } = await publicDb()
      .from("employers_public")
      .select("slug")
      .order("slug")
      .range(from, from + SLUG_PAGE - 1);
    if (error) throw dbError("getPublishedEmployerSlugs", error);
    out.push(...data.map((row) => row.slug));
    if (data.length < SLUG_PAGE) break;
  }
  return out;
}

/** Same as MAX_PER_PAGE in ./shared: the largest page searchEmployers serves. */
const INDUSTRY_PAGE = 100;
/** Stops a runaway loop if a backend ever reports a total it never reaches (100 pages = 10,000 rows). */
const INDUSTRY_MAX_PAGES = 100;

/**
 * Every public employer in an industry as card data, in the directory order (members first,
 * then name). Reads each page of searchEmployers, so the seed and Supabase paths share one order
 * and the same members-only rules (a lapsed employer shows as basic).
 */
export async function getEmployersInIndustry(industrySlug: string): Promise<EmployerCardData[]> {
  const out: EmployerCardData[] = [];
  for (let page = 1; page <= INDUSTRY_MAX_PAGES; page += 1) {
    const result = await searchEmployers({ industry: industrySlug, page, perPage: INDUSTRY_PAGE });
    out.push(...result.items);
    if (result.items.length < INDUSTRY_PAGE || out.length >= result.total) break;
  }
  return out;
}


/** One industry on the industries index, with how many public employers are listed in it. */
export interface IndustryEmployerCount {
  industrySlug: string;
  employers: number;
}

/** Rows per read when counting employers by industry (PostgREST caps a response at 1,000). */
const INDUSTRY_COUNT_PAGE = 1000;

/**
 * Public employers per industry, for /directory/industries and the directory's industry chips. The
 * seed path counts searchEmployers' totals in memory. On Supabase it reads only `industry_id` from
 * `employers_public`, which applies the same visibility rule as search_employers (published, status
 * not hidden), and counts in one pass instead of one search per industry.
 */
export async function getEmployerCountsByIndustry(industrySlugs: readonly string[]): Promise<IndustryEmployerCount[]> {
  if (!hasSupabase) {
    return industrySlugs.map((industrySlug) => ({
      industrySlug,
      employers: seedSearchEmployers(getSeedStore(), { industry: industrySlug, page: 1, perPage: 1 }).total,
    }));
  }
  const byId = new Map<string, number>();
  for (let from = 0; ; from += INDUSTRY_COUNT_PAGE) {
    const { data, error } = await publicDb()
      .from("employers_public")
      .select("industry_id")
      .order("id")
      .range(from, from + INDUSTRY_COUNT_PAGE - 1);
    if (error) throw dbError("getEmployerCountsByIndustry", error);
    for (const row of data) if (row.industry_id) byId.set(row.industry_id, (byId.get(row.industry_id) ?? 0) + 1);
    if (data.length < INDUSTRY_COUNT_PAGE) break;
  }
  const bySlug = new Map<string, number>();
  for (const [id, industry] of await industryLookup()) bySlug.set(industry.slug, byId.get(id) ?? 0);
  return industrySlugs.map((industrySlug) => ({ industrySlug, employers: bySlug.get(industrySlug) ?? 0 }));
}
