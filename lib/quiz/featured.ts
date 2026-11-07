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

/** The top career types that each get at least one (non-featured) employer card when one exists. */
export const COVERED_TOP_TYPES = 3;

export interface OrderResultEmployersOptions {
  /** The taker's top five career types, best first (scoring.ts topFive: the top 3, then two more). */
  topFive: readonly string[];
  region: Region | null;
  featuredSlug: string | null;
  /** Cards in all, the featured card included. Default nine (SPEC 9.1). */
  limit?: number;
  /** Member cards at most, after the featured card. Default no cap (result-employers.ts passes six). */
  memberLimit?: number;
}

type Candidate = { e: ResultEmployer; matches: number };

/**
 * Coverage guarantee (audit fix Q9): every one of the taker's top three career types gets at least
 * one non-featured employer card when one exists. For a top type nobody shown hires for, the best
 * candidate left out (members first, then basic, in display order) is added if there is room, or
 * swapped in for the lowest-placed card that is not the only card shown for another top type. The
 * featured card never counts: it is not in `selected` or `pool`. A member is only swapped in for a
 * member when the member cap is full.
 */
function ensureTopCoverage(
  selected: Candidate[],
  pool: readonly Candidate[],
  topTypes: readonly string[],
  room: number,
  memberLimit: number,
): Candidate[] {
  const out = [...selected];
  const covers = (x: Candidate, type: string) => x.e.careerTypeSlugs.includes(type);
  const isMember = (x: Candidate) => x.e.status === "member";
  for (const type of topTypes) {
    if (out.some((x) => covers(x, type))) continue;
    for (const candidate of pool) {
      if (out.includes(candidate) || !covers(candidate, type)) continue;
      const memberFull = isMember(candidate) && out.filter(isMember).length >= memberLimit;
      if (out.length < room && !memberFull) {
        out.push(candidate);
        break;
      }
      // The lowest-placed card whose removal leaves every covered top type still covered.
      let victim = -1;
      for (let i = out.length - 1; i >= 0; i--) {
        const card = out[i]!;
        if (memberFull && !isMember(card)) continue;
        const soleCover = topTypes.some((t) => covers(card, t) && !out.some((other) => other !== card && covers(other, t)));
        if (!soleCover) {
          victim = i;
          break;
        }
      }
      if (victim >= 0) {
        out.splice(victim, 1, candidate);
        break;
      }
    }
  }
  return out;
}

/**
 * SPEC 9.1: employers hiring for the top five career types. Featured card first (if any), then
 * members, then basic listings, up to nine. Within each group: a site in the taker's region first
 * (never dropping the rest), then more matching career types, then recent news, then name. Which
 * cards make the nine also guarantees one card per top-3 career type when an employer for it exists
 * (ensureTopCoverage); the order they are shown in is the SPEC order above.
 */
export function orderResultEmployers(employers: readonly ResultEmployer[], opts: OrderResultEmployersOptions): OrderedEmployers {
  const limit = opts.limit ?? RESULT_EMPLOYER_LIMIT;
  const memberLimit = Math.max(0, opts.memberLimit ?? Number.POSITIVE_INFINITY);
  const matching: Candidate[] = employers
    .map((e) => ({ e, matches: e.careerTypeSlugs.filter((s) => opts.topFive.includes(s)).length }))
    .filter((x) => x.matches > 0);

  const featured = opts.featuredSlug && matching.some((x) => x.e.slug === opts.featuredSlug) ? opts.featuredSlug : null;

  const sort = (a: Candidate, b: Candidate) => {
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
  const room = Math.max(0, limit - (featured ? 1 : 0));
  const memberPool = rest.filter((x) => x.e.status === "member").sort(sort);
  const basicPool = rest.filter((x) => x.e.status === "basic").sort(sort);
  const firstMembers = memberPool.slice(0, Math.min(room, memberLimit));
  const firstBasic = basicPool.slice(0, room - firstMembers.length);

  const chosen = ensureTopCoverage(
    [...firstMembers, ...firstBasic],
    [...memberPool, ...basicPool],
    opts.topFive.slice(0, COVERED_TOP_TYPES),
    room,
    memberLimit,
  );
  const members = chosen.filter((x) => x.e.status === "member").sort(sort).map((x) => x.e.slug);
  const basic = chosen.filter((x) => x.e.status === "basic").sort(sort).map((x) => x.e.slug);

  return { featured, members, basic, shown: [...(featured ? [featured] : []), ...members, ...basic] };
}
