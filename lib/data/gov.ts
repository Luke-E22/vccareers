import "server-only";

/**
 * City and County jobs (docs/public-careers/README.md). PLACEHOLDER: the public careers build
 * implements these against data/public/ (seed mode) and the gov_* tables. Until then they return
 * nothing, so the quiz results and career type pages can render their sections conditionally.
 */
export interface PublicJobMatch {
  agencySlug: string;
  agencyName: string;
  classKey: string;
  title: string;
  /** Annualized pay range from the agency's own pay schedule; null when not published. */
  annualMin: number | null;
  annualMax: number | null;
  payAsOf: string | null;
  /** Our class page, e.g. /directory/government/county-of-ventura/accountant-i. */
  href: string;
  careerTypeSlug: string;
}

/** Government job classes linked to these career types, best entry points first. */
export async function getPublicJobsForCareerTypes(
  _careerTypeSlugs: readonly string[],
  _opts: { limit?: number } = {},
): Promise<PublicJobMatch[]> {
  return [];
}
