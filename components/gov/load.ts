import "server-only";

import { getGovClasses } from "@/lib/data/gov";
import type { GovClassSummary } from "@/lib/data/gov-types";

/**
 * Every class at one agency, A to Z. Superseded by getGovClasses (one call instead of paging
 * through searchJobClasses; review finding 19); kept as a thin alias so nothing breaks. Pages call
 * getGovClasses directly. Safe to remove.
 */
export async function getAllAgencyClasses(agencySlug: string): Promise<GovClassSummary[]> {
  return getGovClasses(agencySlug);
}
