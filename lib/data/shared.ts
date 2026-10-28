/**
 * Pure helpers shared by the Supabase and seed implementations in lib/data, so both modes page,
 * sort and shape results the same way.
 */
import { displayCity } from "./sweep";
import type { EmployerCardData, EmployerMatch, EmployerPublic, Paged } from "./types";

export const DEFAULT_PER_PAGE = 24;
export const MAX_PER_PAGE = 100;

export interface PageWindow {
  page: number;
  perPage: number;
  /** 0-based inclusive range, as supabase-js .range() takes it. */
  from: number;
  to: number;
}

export function pageWindow(page?: number, perPage?: number): PageWindow {
  const p = Number.isFinite(page) && page !== undefined ? Math.max(1, Math.floor(page)) : 1;
  const size =
    Number.isFinite(perPage) && perPage !== undefined
      ? Math.min(MAX_PER_PAGE, Math.max(1, Math.floor(perPage)))
      : DEFAULT_PER_PAGE;
  const from = (p - 1) * size;
  return { page: p, perPage: size, from, to: from + size - 1 };
}

export function paged<T>(items: T[], total: number, w: PageWindow): Paged<T> {
  return { items, total, page: w.page, perPage: w.perPage };
}

export function emptyPage<T>(w: PageWindow): Paged<T> {
  return paged<T>([], 0, w);
}

/** Members-only fields are blanked for every other status (SPEC 7: description is members only). */
export function publicView<T extends EmployerPublic>(e: T): T {
  return e.status === "member" ? e : { ...e, description: null };
}

export function toCardData(
  e: EmployerPublic,
  industryName: string | null,
  hiringFor: readonly string[],
): EmployerCardData {
  return {
    slug: e.slug,
    href: `/directory/${e.slug}`,
    name: e.name,
    city: displayCity(e.hq_city, e.cities),
    cities: e.cities,
    region: e.region,
    industry: industryName,
    industrySlug: e.industry,
    summary: e.summary,
    logoUrl: e.logo_url,
    status: e.status === "member" ? "member" : "basic",
    hiringFor: [...hiringFor],
  };
}

/** Lowercase words of a search query. */
export function queryTerms(q: string | undefined): string[] {
  return (q ?? "")
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * SPEC 9.1 order for quiz results: members before basic listings; within each, employers with a
 * site in the taker's region first, then more matching career types, then the most recent news
 * post, then name.
 */
export function compareMatches(
  a: EmployerMatch & { latestPostAt?: string | null },
  b: EmployerMatch & { latestPostAt?: string | null },
): number {
  const member = Number(b.status === "member") - Number(a.status === "member");
  if (member) return member;
  const region = Number(b.inRegion) - Number(a.inRegion);
  if (region) return region;
  const matches = b.matchedCareerTypes.length - a.matchedCareerTypes.length;
  if (matches) return matches;
  const news = (b.latestPostAt ?? "").localeCompare(a.latestPostAt ?? "");
  if (news) return news;
  return a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug);
}

/** Directory order: members first, then name (search_employers adds rank between the two). */
export function compareDirectory(a: { status: string; name: string; slug: string }, b: { status: string; name: string; slug: string }): number {
  const member = Number(b.status === "member") - Number(a.status === "member");
  return member || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug);
}

/** Matched titles first (in the order asked), then the employer's other career types. */
export function orderHiringFor(
  links: readonly { slug: string; title: string }[],
  matched: readonly string[],
): string[] {
  const first = matched.map((slug) => links.find((l) => l.slug === slug)?.title).filter((t): t is string => Boolean(t));
  const rest = links.filter((l) => !matched.includes(l.slug)).map((l) => l.title);
  return [...first, ...rest];
}

const COUNTY_TIME_ZONE = "America/Los_Angeles";

/**
 * Midnight today in Ventura County as an ISO instant. News events hide after their date
 * (SPEC 10.3): an event stays listed through the county day it starts on.
 */
export function startOfCountyDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: COUNTY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  // Wall-clock time in the county, read as if it were UTC, minus the real instant = the offset.
  const wallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = wallAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  const midnightWallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"));
  return new Date(midnightWallAsUtc - offsetMs).toISOString();
}
