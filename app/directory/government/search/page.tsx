import type { Metadata } from "next";
import { cache } from "react";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { GovBreadcrumbJsonLd, GovBreadcrumbs, govTrail } from "@/components/gov/GovBreadcrumbs";
import { GovJobList } from "@/components/gov/GovJobList";
import { GovSearchForm } from "@/components/gov/GovSearchForm";
import { HowToRead } from "@/components/gov/GoodToKnow";
import { GOV_SEARCH_PATH, agencyInSentence, parseSearchParams, searchCountLine, searchHref, searchTitleParts } from "@/components/gov/format";
import { getGovAgencies, getGovSeries, getStarterSeries, searchJobClasses } from "@/lib/data/gov";
import { govAgencyHref } from "@/lib/data/gov-types";
import { pageMetadata } from "@/lib/seo/metadata";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PER_PAGE = 25;
const TITLE = "Search City and County jobs";
const DESCRIPTION =
  "Search every job at the County of Ventura and the cities in it, with the pay from each agency's own schedule.";

/** Agencies and starter series, read once per request for both the metadata and the page. */
const loadVocabulary = cache(async () => {
  const [agencies, starters] = await Promise.all([getGovAgencies(), getStarterSeries()]);
  return { agencies: agencies.filter((a) => a.available), starters };
});

/** One agency's own job families (the agency page links each here), read once per request. */
const loadAgencySeries = cache(async (agencySlug: string) =>
  (await getGovSeries(agencySlug)).map((s) => ({ slug: s.slug, name: s.name })),
);

/**
 * The search state from the URL. A `family` is one of the chosen agency's own job families, so the
 * agency is read first and its families second.
 */
async function readState(searchParams: SearchParams) {
  const [raw, vocab] = await Promise.all([searchParams, loadVocabulary()]);
  const known = { agencies: vocab.agencies.map((a) => a.slug), series: vocab.starters.map((s) => s.slug) };
  const { agency } = parseSearchParams(raw, known);
  const agencySeries = agency ? await loadAgencySeries(agency) : [];
  const state = parseSearchParams(raw, { ...known, agencySeries: agency ? { [agency]: agencySeries.map((s) => s.slug) } : {} });
  return {
    state,
    ...vocab,
    agencyName: vocab.agencies.find((a) => a.slug === state.agency)?.name ?? null,
    seriesName: vocab.starters.find((s) => s.slug === state.series)?.name ?? null,
    familyName: agencySeries.find((s) => s.slug === state.family)?.name ?? null,
  };
}

/** Search results are noindex (follow), with a title that names what they show. */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { state, agencyName, seriesName, familyName } = await readState(searchParams);
  const parts = searchTitleParts(state, { agency: agencyName, series: seriesName, family: familyName });
  const title = parts.length > 0 ? `${TITLE}: ${parts.join(", ")}` : TITLE;
  return {
    ...pageMetadata({ title: state.page > 1 ? `${title}, page ${state.page}` : title, description: DESCRIPTION, path: GOV_SEARCH_PATH }),
    robots: { index: false, follow: true },
  };
}

/**
 * /directory/government/search: every class across the agencies, by title (q), agency, starter job
 * family (series) and an agency's own job family (family, from the agency page, lowest pay first).
 * Server-rendered from URL params, so every state is a link and it works with no JavaScript.
 */
export default async function GovernmentSearchPage({ searchParams }: { searchParams: SearchParams }) {
  const { state, agencies, starters, agencyName, seriesName, familyName } = await readState(searchParams);
  const result = await searchJobClasses({
    q: state.q || undefined,
    agency: state.agency ?? undefined,
    series: state.series ?? undefined,
    family: state.family ?? undefined,
    page: state.page,
    perPage: PER_PAGE,
  });
  const total = agencies.reduce((n, a) => n + a.classCount, 0);
  const filtered = Boolean(state.q || state.agency || state.series || state.family);
  const last = Math.min(result.total, result.page * result.perPage);
  const hasPrev = result.page > 1 && result.items.length > 0;
  const hasNext = last < result.total;
  const pastEnd = result.items.length === 0 && result.total > 0;
  const familyNames = [...new Set([familyName, seriesName].filter((n): n is string => n !== null))].join(" and ");
  const countLine = searchCountLine(result, { q: state.q, agencyName, seriesName: familyNames || null });
  const crumbs = govTrail({ name: "Search", path: GOV_SEARCH_PATH });

  return (
    <>
      <GovBreadcrumbJsonLd items={crumbs} />
      <Band tone="surface" aria-labelledby="gov-search-heading">
        <div className="flex flex-col gap-8">
          <GovBreadcrumbs items={crumbs} />
          <div className="flex max-w-measure flex-col gap-4">
            <h1 id="gov-search-heading" className="type-h1 text-ink">
              Search <span className="vcc-highlight">City and County</span> jobs
            </h1>
            <p className="type-body-lg text-ink-muted">
              {familyName && agencyName
                ? `The ${familyName} job family at ${agencyInSentence(agencyName)}, lowest pay first.`
                : "Every job at the agencies we have, posted or not, with what it pays."}
            </p>
          </div>
          <GovSearchForm
            total={total}
            q={state.q}
            agency={state.agency}
            series={state.series}
            family={state.family}
            agencies={agencies.map((a) => ({ value: a.slug, label: a.name }))}
            series_options={starters.map((s) => ({ value: s.slug, label: s.name }))}
            resultsStatus={countLine}
            showFilters
          />
          {state.family && state.agency && agencyName ? (
            <div className="flex flex-wrap gap-3">
              <Button href={govAgencyHref(state.agency)} variant="secondary">
                {`Every job family at ${agencyInSentence(agencyName)}`}
              </Button>
              <Button href={searchHref({ q: state.q, agency: state.agency, series: state.series })} variant="ghost">
                Clear the job family
              </Button>
            </div>
          ) : null}
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="gov-results-heading">
        <h2 id="gov-results-heading" className="sr-only">
          Results
        </h2>
        {result.items.length > 0 ? (
          <GovJobList jobs={result.items} id="gov-results" className="max-w-measure" />
        ) : pastEnd ? (
          <div className="flex max-w-measure flex-col gap-4">
            <p className="type-body text-ink" data-testid="gov-empty">
              This page is past the last page of results.
            </p>
            <div>
              <Button href={searchHref({ ...state, page: 1 })} variant="secondary">
                Go to the first page
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex max-w-measure flex-col gap-4">
            <p className="type-body text-ink" data-testid="gov-empty">
              {filtered
                ? 'No jobs match. Try a shorter word, like "account" or "maint", or clear the filters.'
                : "No jobs to show yet."}
            </p>
            {filtered ? (
              <div>
                <Button href={GOV_SEARCH_PATH} variant="secondary">
                  Clear the search
                </Button>
              </div>
            ) : null}
          </div>
        )}
        {hasPrev || hasNext ? (
          <nav aria-label="Pages" className="mt-8 flex flex-wrap gap-3">
            {hasPrev ? (
              <Button href={searchHref({ ...state, page: result.page - 1 })} variant="secondary">
                Previous page
              </Button>
            ) : null}
            {hasNext ? (
              <Button href={searchHref({ ...state, page: result.page + 1 })} variant="secondary">
                Next page
              </Button>
            ) : null}
          </nav>
        ) : null}
      </Band>

      <Band tone="surface" aria-label="How to read these pages">
        <HowToRead />
      </Band>
    </>
  );
}
