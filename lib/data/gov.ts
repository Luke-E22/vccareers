import "server-only";

import { hasSupabase } from "@/lib/env";
import { getGovSeedCatalog } from "./gov-store";
import { getGovSupabaseCatalog } from "./gov-supabase";
import {
  publicJobsForCareerTypes,
  queryAgencies,
  queryAgencyClasses,
  queryAgency,
  queryJobClass,
  querySeries,
  queryStarterSeries,
  searchClasses,
  type GovCatalog,
} from "./gov-queries";
import type { GovAgency, GovClassSummary, GovJobClass, GovSearchParams, GovSearchResult, GovSeries, GovStarterSeries } from "./gov-types";

/**
 * City and County careers (docs/public-careers/README.md). Seed mode reads data/public/* (the
 * Phase A pay catalog); with Supabase the same functions read the gov_* tables (anon, published
 * rows). Both modes build the same records and answer with the same pure queries
 * (gov-queries.ts), so pages never see a difference.
 *
 * Rules the answers already honour (pages still label them; see GOV_COPY in gov-types.ts):
 * - Pay is the agency's own schedule, with its source document, effective date and status.
 * - single_incumbent and court_position classes never carry an amount (payWithheld).
 * - Ladder steps carry their basis; edges held for review or rejected never appear.
 * - Nothing here fetches anything: spec and openings links are plain links built in the catalog.
 */

export type {
  GovAgency,
  GovClassSummary,
  GovJobClass,
  GovLadder,
  GovLadderEdge,
  GovLadderStep,
  GovPay,
  GovPayDateKind,
  GovPayVariant,
  GovRatesOnFile,
  GovSearchParams,
  GovSearchResult,
  GovSeries,
  GovSeriesClass,
  GovSourceDocument,
  GovStarterAgency,
  GovStarterSeries,
} from "./gov-types";
export { GOV_COPY, govAgencyHref, govClassHref, payStatusNote } from "./gov-types";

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

async function catalog(): Promise<GovCatalog> {
  return hasSupabase ? getGovSupabaseCatalog() : getGovSeedCatalog();
}

/** All eleven agencies (County first, then the registry order); unavailable ones say why in `note`. */
export async function getGovAgencies(): Promise<GovAgency[]> {
  return queryAgencies(await catalog());
}

export async function getGovAgency(slug: string): Promise<GovAgency | null> {
  return queryAgency(await catalog(), slug);
}

/** The agency's series (title families), by name, each with its classes lowest pay first and its visible edges. */
export async function getGovSeries(agencySlug: string): Promise<GovSeries[]> {
  return querySeries(await catalog(), agencySlug);
}

/** The starter series (title families in at least three agencies) with each agency's member classes and pay range. */
export async function getStarterSeries(): Promise<GovStarterSeries[]> {
  return queryStarterSeries(await catalog());
}

/** Every class at one agency, A to Z, in one call (the agency page); [] when the agency has no data. */
export async function getGovClasses(agencySlug: string): Promise<GovClassSummary[]> {
  return queryAgencyClasses(await catalog(), agencySlug);
}

/** A class with its pay, variants, source, caveats, links and ladder; null when unknown. */
export async function getJobClass(agencySlug: string, classSlug: string): Promise<GovJobClass | null> {
  return queryJobClass(await catalog(), agencySlug, classSlug);
}

/** Every class across the agencies: title words (as typed or normalized), agency, minimum pay, series. */
export async function searchJobClasses(params: GovSearchParams = {}): Promise<GovSearchResult> {
  return searchClasses(await catalog(), params);
}

/**
 * Government job classes linked to these career types, best entry points first: the lowest level
 * in its series, one per agency before any second class at the same agency, and the career types
 * interleaved one row each in turn. Never single_incumbent or court_position classes; also leaves
 * out classes whose pay needs a label this row cannot carry (full-time equivalents, below minimum
 * wage, proposed schedules) and classes with no current pay. Default limit 8.
 */
export async function getPublicJobsForCareerTypes(
  careerTypeSlugs: readonly string[],
  opts: { limit?: number } = {},
): Promise<PublicJobMatch[]> {
  if (careerTypeSlugs.length === 0) return [];
  return publicJobsForCareerTypes(await catalog(), careerTypeSlugs, opts);
}
