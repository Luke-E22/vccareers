import type { Metadata } from "next";
import { cache } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { LoadMoreFocus } from "@/components/news/LoadMoreFocus";
import { NewsFeedEmpty } from "@/components/news/NewsFeedEmpty";
import { NewsFilters } from "@/components/news/NewsFilters";
import { NewsGrid } from "@/components/news/NewsGrid";
import { NewsStartsSoon } from "@/components/news/NewsStartsSoon";
import {
  feedCountLine,
  feedItemId,
  hasNewsFilters,
  newsCanonicalPath,
  newsHref,
  newsViewMeta,
  parseNewsSearchParams,
  type SearchParamsRecord,
} from "@/components/news/filters";
import { getIndustries } from "@/lib/data/industries";
import { getNewsFeed, toNewsCardData } from "@/lib/data/news";
import { pageMetadata } from "@/lib/seo/metadata";

/**
 * /news (SPEC 10.3, brand patterns.md "News"): NewsCards newest first, filters by type and
 * industry in the URL, 24 per page with "Load more". Rendered on the server from the URL params.
 * Before the first post there are no filters, only NewsStartsSoon (audit Q14/G9); a filtered URL
 * from then (?type=event) shows the same card rather than "No posts match".
 */
type Props = { searchParams: Promise<SearchParamsRecord> };

// One industries read per request, shared by generateMetadata and the page.
const industriesOnce = cache(getIndustries);

async function readState(searchParams: Props["searchParams"]) {
  const [sp, industries] = await Promise.all([searchParams, industriesOnce()]);
  const state = parseNewsSearchParams(
    sp,
    industries.map((i) => i.slug),
  );
  const industryName = state.industry ? (industries.find((i) => i.slug === state.industry)?.name ?? null) : null;
  return { state, industries, industryName };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { state, industryName } = await readState(searchParams);
  const { title, description } = newsViewMeta(state, industryName);
  return pageMetadata({ title, description, path: newsCanonicalPath(state) });
}

export default async function NewsPage({ searchParams }: Props) {
  const { state, industries, industryName } = await readState(searchParams);
  const feed = await getNewsFeed({
    type: state.type ?? undefined,
    industry: state.industry ?? undefined,
    pages: state.page,
  });
  const filtered = hasNewsFilters(state);
  const shown = feed.items.length;
  const heading = newsViewMeta(state, industryName).title;
  // Is there any post at all? A filtered view with no match asks the unfiltered feed once.
  const anyPosts = feed.total > 0 || (filtered && (await getNewsFeed({})).total > 0);

  return (
    <>
      <Band tone="surface" aria-labelledby="news-title">
        <SectionHeader
          as="h1"
          id="news-title"
          title="News from local employers"
          intro="Openings, updates and events from member employers in Ventura County, in their own words."
        />
        {anyPosts ? (
          <NewsFilters
            type={state.type}
            industry={state.industry}
            industries={industries.map((i) => ({ slug: i.slug, name: i.name }))}
          />
        ) : null}
      </Band>

      <Band tone="warm" aria-label={heading} containerClassName="flex flex-col gap-6">
        {anyPosts ? (
          <p aria-live="polite" className="type-body-sm text-ink-muted">
            {feedCountLine(shown, feed.total)}
          </p>
        ) : null}
        {!anyPosts ? (
          <NewsStartsSoon />
        ) : shown === 0 ? (
          <NewsFeedEmpty />
        ) : (
          <>
            <NewsGrid items={feed.items.map(toNewsCardData)} headingLevel={2} numbered />
            <LoadMoreFocus shown={shown} />
            {feed.hasMore ? (
              <div>
                <Button
                  variant="ghost"
                  href={newsHref({ ...state, page: state.page + 1 }, feedItemId(shown + 1))}
                  scroll={false}
                >
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </Band>
    </>
  );
}
