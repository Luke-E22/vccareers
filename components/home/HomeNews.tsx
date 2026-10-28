import { NewsGrid } from "@/components/news/NewsGrid";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import type { NewsCardData } from "@/lib/data/news";

/** How many NewsCards the home band shows (brand patterns.md "Home" 4). */
export const HOME_NEWS_COUNT = 3;

/**
 * Home band 5 (brand patterns.md "Home" 4): the three newest posts from the public feed as
 * NewsCards, or a plain empty state before the first post, and a ghost Button `All news`. The feed
 * already hides past events and posts from lapsed memberships (SPEC 10.3).
 */
export function HomeNews({ tone, posts }: { tone: BandTone; posts: readonly NewsCardData[] }) {
  const shown = posts.slice(0, HOME_NEWS_COUNT);
  return (
    <Band tone={tone} id="latest-news" aria-labelledby="latest-news-title">
      <SectionHeader
        id="latest-news-title"
        eyebrow="News"
        title="Latest news"
        intro="Openings, updates and events, in the words of the employers who post them."
        action={
          <Button href="/news" variant="ghost">
            All news
          </Button>
        }
      />
      {shown.length > 0 ? (
        <NewsGrid items={shown} headingLevel={3} />
      ) : (
        <p className="type-body max-w-measure text-ink-muted" data-testid="home-news-empty">
          No news yet. When member employers post openings, updates or events, the newest three show here.
        </p>
      )}
    </Band>
  );
}
