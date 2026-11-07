import { orderResultEmployers, RESULT_EMPLOYER_LIMIT, type OrderedEmployers, type ResultEmployer } from "./featured";
import type { Region } from "./questions";

/**
 * The employers section of quiz results with the member cap from brand/patterns.md ("Quiz"
 * results): the featured card when one fits, then up to six member EmployerCards, then basic
 * listings, nine cards in all (SPEC 9.1). orderResultEmployers (featured.ts) decides who is
 * featured, how each group sorts and that each top-3 career type gets a card when an employer for
 * it exists; this only sets the member cap, and basic listings fill the room it leaves.
 * quiz_sessions.employer_slugs_shown is written from this, so the billable appearances are exactly
 * the cards the page shows.
 */

/** Member EmployerCards shown at most, after the featured card (brand/patterns.md "Quiz"). */
export const RESULT_MEMBER_LIMIT = 6;

export function orderResultEmployersCapped(
  employers: readonly ResultEmployer[],
  opts: {
    topFive: readonly string[];
    region: Region | null;
    featuredSlug: string | null;
    limit?: number;
    memberLimit?: number;
  },
): OrderedEmployers {
  return orderResultEmployers(employers, {
    topFive: opts.topFive,
    region: opts.region,
    featuredSlug: opts.featuredSlug,
    limit: opts.limit ?? RESULT_EMPLOYER_LIMIT,
    memberLimit: opts.memberLimit ?? RESULT_MEMBER_LIMIT,
  });
}
