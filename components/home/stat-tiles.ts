/**
 * Home stat tiles (brand patterns.md "Home" 1; SPEC 14 Phase 6 "home stats are live counts"). Pure:
 * every number comes from the inputs, which the page reads live from lib/data. A count that is
 * null (not available, or its read failed) leaves its tile out; nothing here makes up a number.
 * A count of 0 leaves its tile out too, and so does a quiz count under QUIZ_TILE_MIN (audit Q4/G7:
 * "0 Quizzes taken" told readers nobody uses the site).
 */
import type { GovAgency } from "@/lib/data/gov-types";
import { formatCount } from "@/lib/format";

/** The live counts the home page reads. Null means "not available": that tile is left out. */
export interface HomeCounts {
  /** Published employer listings (getSiteCounts().employersListed). */
  employersListed: number | null;
  /** Published career types (getSiteCounts().careerTypes). */
  careerTypes: number | null;
  /** City and County job classes with a current pay rate (govJobsWithPay over getGovAgencies()). */
  govJobsWithPay: number | null;
  /** Agencies in the City and County catalog, for the caption of the jobs tile. */
  govAgencies: number | null;
  /** Finished quizzes (getQuizSessionCount()); null in seed mode. */
  quizzesTaken: number | null;
}

export type HomeStatTileId = "employers" | "career-types" | "gov-jobs" | "quizzes";

export interface HomeStatTile {
  id: HomeStatTileId;
  /** The count, formatted with thousands separators ("1,528"). */
  value: string;
  /** The raw count, for tests and data attributes. */
  count: number;
  /** The caption label under the number (brand README "Typography": `stat` plus `caption`). */
  label: string;
  /** Where the number comes from, one short line. */
  source: string;
}

/**
 * The fewest finished quizzes the "Quizzes taken" tile shows (home and Join). Below it the tile is
 * left out, so a small early number does not read as "nobody uses this".
 * [CONFIRM: quiz count threshold. 100 is a placeholder (audit Q4/G7, Luke 2026-11-07), not a SPEC number.]
 */
export const QUIZ_TILE_MIN = 100;

/** A usable count: a finite, non-negative whole number. Anything else is treated as not available. */
function usable(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && Number.isInteger(n);
}

/**
 * A count worth a stat tile: usable and above 0 (audit Q4/G7: a 0 tile advertises emptiness). Home
 * and Join both use it, so the two rows follow one rule.
 */
export function tileCount(n: number | null | undefined): n is number {
  return usable(n) && n > 0;
}

/** The quiz count is shown only from QUIZ_TILE_MIN up. */
export function quizTileCount(n: number | null | undefined): n is number {
  return tileCount(n) && n >= QUIZ_TILE_MIN;
}

/**
 * City and County job classes with a current pay rate: the sum of withPayCount over the agencies
 * whose classes are in the catalog. Null when no agency is in the catalog (nothing to count), so the
 * tile hides instead of showing 0.
 *
 * [CONFIRM: the count includes the 20 classes whose amount the pages withhold (single incumbent and
 * court positions; PROGRESS "Public careers pages"). The agency's schedule does print a rate for
 * them, so "with published pay" holds, but our pages do not show it. Subtract them here?]
 */
export function govJobsWithPay(agencies: readonly Pick<GovAgency, "available" | "withPayCount">[] | null): number | null {
  if (!agencies) return null;
  const inCatalog = agencies.filter((a) => a.available && usable(a.withPayCount));
  if (inCatalog.length === 0) return null;
  return inCatalog.reduce((sum, a) => sum + a.withPayCount, 0);
}

/** How many agencies have their classes in the catalog; null when the list is not available. */
export function govAgenciesInCatalog(agencies: readonly Pick<GovAgency, "available">[] | null): number | null {
  if (!agencies) return null;
  return agencies.filter((a) => a.available).length;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function tile(id: HomeStatTileId, count: number, label: string, source: string): HomeStatTile {
  return { id, count, value: formatCount(count) ?? String(count), label, source };
}

/**
 * The tiles, in display order: employers listed, career types, City and County jobs with pay,
 * quizzes taken. A tile whose count is null, 0 or not a whole number is left out, and the quizzes
 * tile under QUIZ_TILE_MIN.
 */
export function homeStatTiles(counts: HomeCounts): HomeStatTile[] {
  const tiles: HomeStatTile[] = [];
  if (tileCount(counts.employersListed)) {
    const n = counts.employersListed;
    tiles.push(
      tile("employers", n, plural(n, "Employer listed", "Employers listed"), "Public and private, in our directory"),
    );
  }
  if (tileCount(counts.careerTypes)) {
    const n = counts.careerTypes;
    // Phase 2 seed tests: every published career type has 3 or more pathway steps.
    tiles.push(
      tile("career-types", n, plural(n, "Career type in the quiz", "Career types in the quiz"), "Each with the steps to get there"),
    );
  }
  if (tileCount(counts.govJobsWithPay)) {
    const n = counts.govJobsWithPay;
    const agencies = usable(counts.govAgencies) && counts.govAgencies > 0 ? counts.govAgencies : null;
    const source =
      agencies === null
        ? "From each agency's own pay schedule"
        : `From the pay schedules of ${agencies} ${plural(agencies, "agency", "agencies")}`;
    tiles.push(tile("gov-jobs", n, plural(n, "City and County job with pay", "City and County jobs with pay"), source));
  }
  if (quizTileCount(counts.quizzesTaken)) {
    const n = counts.quizzesTaken;
    tiles.push(tile("quizzes", n, plural(n, "Quiz taken", "Quizzes taken"), "Finished quizzes, with no names kept"));
  }
  return tiles;
}

/** "Oct 28, 2026" in Ventura County's time zone: the as-of date under the tiles. */
export function countsAsOf(now: Date = new Date()): string {
  return now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
}
