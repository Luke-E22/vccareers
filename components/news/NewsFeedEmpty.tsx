import { Button } from "@/components/ui/Button";

export type NewsFeedEmptyProps = {
  /** Where "See all news" goes (the feed without filters). Default `/news`. */
  clearHref?: string;
};

/**
 * The feed's empty state when a filter matches nothing but other posts exist. It says what to do
 * next (brand README "Content fundamentals"): clear a filter. Before the first post the page shows
 * NewsStartsSoon instead, with no filters (audit Q14/G9).
 */
export function NewsFeedEmpty({ clearHref = "/news" }: NewsFeedEmptyProps) {
  return (
    <div className="flex max-w-measure flex-col gap-3 rounded-lg border border-line bg-surface-raised p-6">
      <h2 className="type-h3 text-ink">No posts match these filters</h2>
      <p className="type-body text-ink-muted">Clear a filter, or see all the news from local employers.</p>
      <div className="mt-2 flex flex-wrap gap-3">
        <Button href={clearHref} variant="secondary" scroll={false}>
          See all news
        </Button>
      </div>
    </div>
  );
}
