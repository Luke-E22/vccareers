import { employerProfilePath } from "@/lib/data/directory";
import type { FeaturedPlacement } from "@/lib/data/types";

/**
 * Pure helpers for /about/featured (SPEC 9.2, 9.4, 9.5): the current list of featured employers,
 * built from getActiveFeaturedPlacements, and the school sessions rule as it is set right now.
 */

export interface FeaturedListItem {
  slug: string;
  name: string;
  /** The employer's directory profile. */
  href: string;
  /** True for the founding partner named in lib/site.ts. */
  foundingPartner: boolean;
  /** Titles of the career types the employer hires for: the fit gate. */
  careerTypes: string[];
}

/**
 * One row per active placement of a public member employer, A to Z by name. Career type slugs
 * become titles; a slug with no published career type is left out (it can never pass the gate).
 * Placement notes are admin text and are never shown: only the founding partner line, which the
 * site already says in the footer. [CONFIRM: show any other placement notes publicly?]
 */
export function toFeaturedListItems(
  placements: readonly FeaturedPlacement[],
  careerTypeTitles: ReadonlyMap<string, string>,
  foundingPartnerSlug: string | null,
): FeaturedListItem[] {
  const seen = new Set<string>();
  const items: FeaturedListItem[] = [];
  for (const p of placements) {
    if (seen.has(p.employerSlug)) continue; // one row per employer, even with two placement rows
    seen.add(p.employerSlug);
    items.push({
      slug: p.employerSlug,
      name: p.employerName,
      href: employerProfilePath(p.employerSlug),
      foundingPartner: p.employerSlug === foundingPartnerSlug,
      careerTypes: p.careerTypeSlugs.map((slug) => careerTypeTitles.get(slug)).filter((t): t is string => Boolean(t)),
    });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

/** The slug in a "/directory/<slug>" href, or null. */
export function slugFromProfileHref(href: string): string | null {
  const match = /^\/directory\/([a-z0-9-]+)$/.exec(href);
  return match ? match[1]! : null;
}

/**
 * The school sessions rule as the build is set (FEATURED_IN_SCHOOL_SESSIONS, SPEC 9.5; behavior in
 * lib/quiz/featured.ts selectFeatured).
 * [CONFIRM: attorney review of SPEC 9.5 before /about/schools goes live; counsel may prefer no
 * featured card in school sessions at all]
 */
export function schoolSessionRule(featuredInSchoolSessions: boolean): string {
  return featuredInSchoolSessions
    ? "When a student starts from a school link, the same rules apply."
    : "When a student starts from a school link, a featured card shows only when exactly one featured employer fits the student's top career types. Nothing else from the answers is used to pick it.";
}
