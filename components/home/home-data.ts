import "server-only";

import { getSiteCounts } from "@/lib/data/counts";
import { searchEmployers } from "@/lib/data/employers";
import { getGovAgencies, getStarterSeries } from "@/lib/data/gov";
import type { GovAgency, GovStarterSeries } from "@/lib/data/gov-types";
import { getQuizSessionCount } from "@/lib/data/memberships";
import { getNewsPosts, toNewsCardData, type NewsCardData } from "@/lib/data/news";
import type { EmployerCardData, SiteCounts } from "@/lib/data/types";
import { HOME_EMPLOYER_COUNT } from "./HomeEmployers";
import { HOME_NEWS_COUNT } from "./HomeNews";
import { govAgenciesInCatalog, govJobsWithPay, type HomeCounts } from "./stat-tiles";

export interface HomeData {
  counts: HomeCounts;
  employers: EmployerCardData[];
  agencies: GovAgency[];
  starters: GovStarterSeries[];
  news: NewsCardData[];
}

/**
 * One read that failed leaves its part of the page empty (its tile hidden, its band in its empty
 * state) instead of failing the whole home page. The error is logged for the server logs.
 */
async function settle<T>(where: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (err) {
    console.error(`[home] ${where}: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

/**
 * Everything the home page reads, in parallel, live from lib/data (Supabase, or the seed files in
 * seed mode). Counts are never filled in: a count that is not available stays null.
 */
export async function loadHomeData(): Promise<HomeData> {
  const [site, quizzes, agencies, starters, employers, news] = await Promise.all([
    settle<SiteCounts>("getSiteCounts", getSiteCounts),
    // Already null in seed mode and when the count fails.
    settle("getQuizSessionCount", () => getQuizSessionCount()),
    settle("getGovAgencies", getGovAgencies),
    settle("getStarterSeries", getStarterSeries),
    // Members first: search_employers and the seed both sort that way.
    settle("searchEmployers", () => searchEmployers({ perPage: HOME_EMPLOYER_COUNT })),
    settle("getNewsPosts", () => getNewsPosts({ perPage: HOME_NEWS_COUNT })),
  ]);

  return {
    counts: {
      employersListed: site?.employersListed ?? null,
      careerTypes: site?.careerTypes ?? null,
      govJobsWithPay: govJobsWithPay(agencies),
      govAgencies: govAgenciesInCatalog(agencies),
      quizzesTaken: quizzes ?? null,
    },
    employers: employers?.items ?? [],
    agencies: agencies ?? [],
    starters: starters ?? [],
    news: (news?.items ?? []).map(toNewsCardData),
  };
}
