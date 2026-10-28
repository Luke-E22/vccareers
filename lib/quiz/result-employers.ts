import { orderResultEmployers, RESULT_EMPLOYER_LIMIT, type OrderedEmployers, type ResultEmployer } from "./featured";
import type { Region } from "./questions";

/**
 * The employers section of quiz results with the member cap from brand/patterns.md ("Quiz"
 * results): the featured card when one fits, then up to six member EmployerCards, then basic
 * listings, nine cards in all (SPEC 9.1). orderResultEmployers (featured.ts) decides who is
 * featured and how each group sorts; this only caps the members and lets basic listings fill the
 * room they leave. quiz_sessions.employer_slugs_shown is written from this, so the billable
 * appearances are exactly the cards the page shows.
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
  const limit = opts.limit ?? RESULT_EMPLOYER_LIMIT;
  const memberLimit = opts.memberLimit ?? RESULT_MEMBER_LIMIT;
  const first = orderResultEmployers(employers, {
    topFive: opts.topFive,
    region: opts.region,
    featuredSlug: opts.featuredSlug,
    limit,
  });
  const members = first.members.slice(0, Math.max(0, memberLimit));
  const room = limit - (first.featured ? 1 : 0) - members.length;
  // The same sort over basic listings alone, with the room the capped members leave.
  const basic =
    room > 0
      ? orderResultEmployers(
          employers.filter((e) => e.status === "basic" && e.slug !== first.featured),
          { topFive: opts.topFive, region: opts.region, featuredSlug: null, limit: room },
        ).basic
      : [];
  return {
    featured: first.featured,
    members,
    basic,
    shown: [...(first.featured ? [first.featured] : []), ...members, ...basic],
  };
}
