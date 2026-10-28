/**
 * /news URL state (SPEC 10.3, brand patterns.md "News"): filters by type and industry and the
 * "Load more" page count, all in the URL so every view is linkable and works without JavaScript.
 * Pure: no React, safe on server and client.
 */
export type NewsTypeValue = "opening" | "update" | "event";

export const NEWS_TYPE_VALUES: readonly NewsTypeValue[] = ["opening", "update", "event"];

/** Filter chip labels (plural, sentence case). */
export const NEWS_TYPE_FILTER_LABEL: Record<NewsTypeValue, string> = {
  opening: "Openings",
  update: "Updates",
  event: "Events",
};

/** The page count "Load more" can reach; matches NEWS_MAX_PAGES in lib/data/news.ts. */
export const NEWS_FILTER_MAX_PAGES = 20;

export interface NewsFilterState {
  type: NewsTypeValue | null;
  /** Industry slug. */
  industry: string | null;
  /** Pages of 24 shown (1 = the first page). */
  page: number;
}

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function first(value: string | string[] | undefined): string | undefined {
  // A repeated param (?type=a&type=b, from a form with a hidden input and a chip) takes the last value.
  return Array.isArray(value) ? value[value.length - 1] : value;
}

function isNewsType(value: string | undefined): value is NewsTypeValue {
  return value !== undefined && (NEWS_TYPE_VALUES as readonly string[]).includes(value);
}

/**
 * Reads ?type, ?industry and ?page. Unknown or malformed values are ignored rather than shown as
 * an empty feed. Pass the known industry slugs to drop industries that do not exist.
 */
export function parseNewsSearchParams(sp: SearchParamsRecord, industrySlugs?: readonly string[]): NewsFilterState {
  const type = first(sp.type)?.trim().toLowerCase();
  const industry = first(sp.industry)?.trim().toLowerCase();
  const pageRaw = first(sp.page)?.trim();
  const pageNum = pageRaw && /^\d{1,4}$/.test(pageRaw) ? Number(pageRaw) : 1;
  const knownIndustry =
    industry && SLUG.test(industry) && (!industrySlugs || industrySlugs.includes(industry)) ? industry : null;
  return {
    type: isNewsType(type) ? type : null,
    industry: knownIndustry,
    page: Math.min(NEWS_FILTER_MAX_PAGES, Math.max(1, pageNum)),
  };
}

/** True when a type or industry filter is on. */
export function hasNewsFilters(state: Pick<NewsFilterState, "type" | "industry">): boolean {
  return Boolean(state.type || state.industry);
}

/**
 * The /news URL for a state, params in a fixed order (type, industry, page), page left out when 1.
 * `hash` is an element id without the `#`.
 */
export function newsHref(state: Partial<NewsFilterState>, hash?: string): string {
  const params = new URLSearchParams();
  if (state.type) params.set("type", state.type);
  if (state.industry) params.set("industry", state.industry);
  if (state.page && state.page > 1) params.set("page", String(state.page));
  const qs = params.toString();
  return `/news${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
}

/** The canonical path for a filtered view: filters kept, "Load more" pages dropped. */
export function newsCanonicalPath(state: Pick<NewsFilterState, "type" | "industry">): string {
  return newsHref({ type: state.type, industry: state.industry });
}

/**
 * Title and description for a /news view, unique per filter combination (SPEC 13.1).
 * `industryName` is the display name of state.industry.
 */
export function newsViewMeta(state: Pick<NewsFilterState, "type" | "industry">, industryName: string | null): {
  title: string;
  description: string;
} {
  const what = state.type ? NEWS_TYPE_FILTER_LABEL[state.type] : "News";
  const base = `${what} from local employers`;
  const title = industryName ? `${base}: ${industryName}` : base;
  const kinds = state.type ? NEWS_TYPE_FILTER_LABEL[state.type].toLowerCase() : "openings, updates and events";
  const where = industryName ? ` in ${industryName.toLowerCase()}` : "";
  return {
    title,
    description: `The latest ${kinds} from Ventura County employers${where}, posted in their own words.`,
  };
}

/** The element id of the n-th card in the feed (1-based), the target "Load more" jumps to. */
export function feedItemId(n: number): string {
  return `post-${n}`;
}

/** The count line under the filters, e.g. "Showing 24 of 61 posts" or "3 posts". */
export function feedCountLine(shown: number, total: number): string {
  if (total === 0) return "No posts";
  const noun = total === 1 ? "post" : "posts";
  return shown < total ? `Showing ${shown} of ${total} ${noun}` : `${total} ${noun}`;
}
