import type { Region } from "./questions";

/**
 * Employers in quiz results (SPEC 9.1) and the paid featured slot (SPEC 9.2, 9.5).
 * The featured card is labeled "Featured employer", fit-gated, never more than one per result set,
 * and never counted as a match. These functions decide who appears; the page renders the label.
 */

export interface FeaturedCandidate {
  employerSlug: string;
  weight: number;
  /** Career types the employer hires for (employer_career_types). */
  careerTypeSlugs: readonly string[];
}

export interface FeaturedContext {
  /** The taker's top five career types. */
  topFive: readonly string[];
  /** Rotation key: the quiz session id. */
  sessionId: string;
  /** The session carries a school code (SPEC 9.5). */
  schoolSession: boolean;
  /** FEATURED_IN_SCHOOL_SESSIONS; defaults to true. */
  featuredInSchoolSessions: boolean;
}

/** The fit gate: at least one of the employer's career types is in the taker's top five. */
export function passesFitGate(candidate: FeaturedCandidate, topFive: readonly string[]): boolean {
  return candidate.careerTypeSlugs.some((slug) => topFive.includes(slug));
}

/** 32-bit FNV-1a, so the same session always lands on the same placement. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Picks at most one featured employer. Weighted round robin keyed on the session id among the
 * placements that pass the fit gate. For school sessions with FEATURED_IN_SCHOOL_SESSIONS=false,
 * the card shows only when exactly one placement fits by career type, so no session data beyond
 * the top career types is used to choose it.
 * [CONFIRM: attorney review of SPEC 9.5; counsel may prefer no featured card in school sessions at all]
 */
export function selectFeatured(candidates: readonly FeaturedCandidate[], ctx: FeaturedContext): string | null {
  const eligible = candidates
    .filter((c) => c.weight > 0 && passesFitGate(c, ctx.topFive))
    .sort((a, b) => a.employerSlug.localeCompare(b.employerSlug));
  if (eligible.length === 0) return null;

  if (ctx.schoolSession && !ctx.featuredInSchoolSessions) {
    return eligible.length === 1 ? eligible[0]!.employerSlug : null;
  }

  const total = eligible.reduce((sum, c) => sum + Math.floor(c.weight), 0);
  if (total <= 0) return null;
  let ticket = hashKey(ctx.sessionId) % total;
  for (const c of eligible) {
    ticket -= Math.floor(c.weight);
    if (ticket < 0) return c.employerSlug;
  }
  return eligible[eligible.length - 1]!.employerSlug;
}

export interface ResultEmployer {
  slug: string;
  status: "member" | "basic";
  /** Career types this employer hires for (all of them; matching is computed here). */
  careerTypeSlugs: readonly string[];
  regions: readonly Region[];
  /** Most recent visible news post, ISO string, for the members sort. */
  latestNewsAt?: string | null;
  name: string;
}

export interface OrderedEmployers {
  featured: string | null;
  members: string[];
  basic: string[];
  /** Every slug shown, featured first, for quiz_sessions.employer_slugs_shown. */
  shown: string[];
}

export const RESULT_EMPLOYER_LIMIT = 9;

/**
 * SPEC 9.1: employers hiring for the top five career types. Featured card first (if any), then
 * members, then basic listings, up to nine. Within each group: a site in the taker's region first
 * (never dropping the rest), then more matching career types, then recent news, then name.
 */
export function orderResultEmployers(
  employers: readonly ResultEmployer[],
  opts: { topFive: readonly string[]; region: Region | null; featuredSlug: string | null; limit?: number },
): OrderedEmployers {
  const limit = opts.limit ?? RESULT_EMPLOYER_LIMIT;
  const matching = employers
    .map((e) => ({ e, matches: e.careerTypeSlugs.filter((s) => opts.topFive.includes(s)).length }))
    .filter((x) => x.matches > 0);

  const featured = opts.featuredSlug && matching.some((x) => x.e.slug === opts.featuredSlug) ? opts.featuredSlug : null;

  const sort = (a: (typeof matching)[number], b: (typeof matching)[number]) => {
    if (opts.region) {
      const ra = a.e.regions.includes(opts.region) ? 1 : 0;
      const rb = b.e.regions.includes(opts.region) ? 1 : 0;
      if (rb !== ra) return rb - ra;
    }
    if (b.matches !== a.matches) return b.matches - a.matches;
    const na = a.e.latestNewsAt ?? "";
    const nb = b.e.latestNewsAt ?? "";
    if (nb !== na) return nb.localeCompare(na);
    return a.e.name.localeCompare(b.e.name);
  };

  const rest = matching.filter((x) => x.e.slug !== featured);
  let room = limit - (featured ? 1 : 0);
  const members = rest.filter((x) => x.e.status === "member").sort(sort).slice(0, Math.max(0, room)).map((x) => x.e.slug);
  room -= members.length;
  const basic = rest.filter((x) => x.e.status === "basic").sort(sort).slice(0, Math.max(0, room)).map((x) => x.e.slug);

  return { featured, members, basic, shown: [...(featured ? [featured] : []), ...members, ...basic] };
}
