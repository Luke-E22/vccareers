import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { DirectoryEmpty } from "@/components/directory/DirectoryEmpty";
import { DirectoryFilters } from "@/components/directory/DirectoryFilters";
import { DirectoryGrid } from "@/components/directory/DirectoryGrid";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { directoryPageMetadata } from "@/components/directory/directoryMetadata";
import { directoryIntro, showHiringNowChip, visibleIndustryChips } from "@/components/directory/directory-intro";
import { DIRECTORY_RESULTS_HEADING_ID } from "@/components/directory/DirectoryIds";
import { DirectoryLoadMore } from "@/components/directory/DirectoryLoadMore";
import { DirectoryProvider } from "@/components/directory/DirectoryProvider";
import { DirectoryResults } from "@/components/directory/DirectoryResults";
import { DirectorySearch } from "@/components/directory/DirectorySearch";
import { getCareerTypes } from "@/lib/data/careers";
import { getSiteCounts } from "@/lib/data/counts";
import {
  DIRECTORY_INDUSTRIES_PATH,
  DIRECTORY_PATH,
  describeDirectoryQuery,
  directoryCountLine,
  directoryHref,
  directoryTrail,
  fetchDirectoryPages,
  hasDirectoryFilters,
  isDefaultDirectoryQuery,
  parseDirectoryParams,
  toEmployerSearchParams,
} from "@/lib/data/directory";
import { getEmployerCountsByIndustry, searchEmployers } from "@/lib/data/employers";
import { getIndustries } from "@/lib/data/industries";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TITLE = "Employers in Ventura County";
const DESCRIPTION =
  "Ventura County employers, public and private, with links to their careers pages. Search by name, city or role, and filter by industry, city and size.";

/** Industries and career types, read once per request for both the metadata and the page. */
const loadVocabulary = cache(async () => {
  const [industries, careerTypes] = await Promise.all([getIndustries(), getCareerTypes()]);
  return { industries, careerTypes };
});

async function readQuery(searchParams: SearchParams) {
  const [raw, vocab] = await Promise.all([searchParams, loadVocabulary()]);
  const query = parseDirectoryParams(raw, {
    industries: vocab.industries.map((i) => i.slug),
    careerTypes: vocab.careerTypes.map((c) => c.slug),
  });
  const industryName = query.industry ? (vocab.industries.find((i) => i.slug === query.industry)?.name ?? null) : null;
  const careerTypeTitle = query.careerType
    ? (vocab.careerTypes.find((c) => c.slug === query.careerType)?.title ?? null)
    : null;
  return { query, industries: vocab.industries, industryName, careerTypeTitle };
}

/**
 * Canonical is always /directory. Searches, filters and Load more pages are noindex (follow, so
 * crawlers can still reach the profiles), each with a title that names what it shows.
 */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const { query, industryName, careerTypeTitle } = await readQuery(searchParams);
  if (isDefaultDirectoryQuery(query)) {
    return directoryPageMetadata({ title: TITLE, description: DESCRIPTION, path: DIRECTORY_PATH });
  }
  const parts = describeDirectoryQuery(query, { industryName, careerTypeTitle });
  const title = parts.length > 0 ? `${TITLE}: ${parts.join(", ")}` : `${TITLE}, page ${query.page}`;
  return {
    ...directoryPageMetadata({ title, description: DESCRIPTION, path: DIRECTORY_PATH }),
    robots: { index: false, follow: true },
  };
}

/**
 * /directory (SPEC 6: server-rendered from URL params; brand patterns.md "Directory"). Search,
 * filters and Load more are links and a GET form, so every state is a URL that works with no
 * JavaScript; DirectoryProvider makes them update in place when JavaScript runs. The intro carries
 * the live employer count (audit D7), and filter chips that could only return the empty state are
 * left out (audit D10): industries with no employers, and Hiring now before the first opening post.
 * A URL that still names one of them works: its chip shows pressed, with the empty state.
 */
export default async function DirectoryPage({ searchParams }: { searchParams: SearchParams }) {
  const { query, industries, careerTypeTitle } = await readQuery(searchParams);
  const search = toEmployerSearchParams(query);
  const [results, counts, industryCounts, hiringNow] = await Promise.all([
    fetchDirectoryPages((page, perPage) => searchEmployers({ ...search, page, perPage }), query.page),
    getSiteCounts(),
    getEmployerCountsByIndustry(industries.map((i) => i.slug)),
    searchEmployers({ hiringNow: true, page: 1, perPage: 1 }),
  ]);
  // A page past the end (a stale shared link, a hand-typed ?page=999) goes to the last page there is,
  // so the URL, the title and the cards agree.
  if (results.pagesShown < query.page) redirect(directoryHref({ ...query, page: results.pagesShown }));
  const filtered = Boolean(query.q) || hasDirectoryFilters(query);
  const industryChips = visibleIndustryChips(
    industries.map((i) => ({ slug: i.slug, name: i.name })),
    new Map(industryCounts.map((c) => [c.industrySlug, c.employers])),
    query.industry,
  );

  return (
    <DirectoryProvider query={query}>
      <JsonLdScript data={breadcrumbs(directoryTrail())} />

      <Band tone="surface" aria-labelledby="directory-heading">
        <div className="flex flex-col gap-8 md:gap-10">
          <div className="flex max-w-measure flex-col gap-4">
            <h1 id="directory-heading" className="type-h1 text-ink">
              Employers in <span className="vcc-highlight">Ventura County</span>
            </h1>
            <p className="type-body-lg text-ink-muted">{directoryIntro(counts.employersListed)}</p>
          </div>
          <DirectorySearch listed={counts.employersListed} total={results.total} />
          <DirectoryFilters
            industries={industryChips}
            careerTypeTitle={careerTypeTitle}
            showHiringNow={showHiringNowChip(hiringNow.total, query.hiringNow)}
          />
          {/* Every industry page is one crawlable click from here (SPEC 13.1). */}
          <div className="flex flex-wrap gap-x-4">
            <Button href={DIRECTORY_INDUSTRIES_PATH} variant="ghost" className="-ml-3">
              Browse by industry
            </Button>
            <Button href="/directory/government" variant="ghost" className="-ml-3 md:ml-0">
              City and County careers
            </Button>
          </div>
        </div>
      </Band>

      <Band tone="warm" aria-label="Results">
        {/* The count line is the results heading: focus lands here when the control a reader used goes
            away (Clear filters, the career type chip), and its text is a polite live region. */}
        <h2 id={DIRECTORY_RESULTS_HEADING_ID} tabIndex={-1} className="mb-6 type-body-sm text-ink-muted">
          <span role="status" aria-live="polite">
            {directoryCountLine(results.items.length, results.total, filtered)}
          </span>
        </h2>
        <DirectoryResults>
          {results.items.length > 0 ? <DirectoryGrid employers={results.items} /> : <DirectoryEmpty query={query} />}
        </DirectoryResults>
        {results.hasMore ? (
          <DirectoryLoadMore query={query} pagesShown={results.pagesShown} shown={results.items.length} />
        ) : null}
      </Band>
    </DirectoryProvider>
  );
}
