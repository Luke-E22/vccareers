import { Button } from "@/components/ui/Button";

export type NewsFeedEmptyProps = {
  /** A type or industry filter is on. */
  filtered: boolean;
  /** Where "See all news" goes (the feed without filters). Default `/news`. */
  clearHref?: string;
};

/**
 * The feed's empty state. It says what to do next (brand README "Content fundamentals"): clear a
 * filter, or, before the first post, browse the directory; employers are pointed to Join.
 */
export function NewsFeedEmpty({ filtered, clearHref = "/news" }: NewsFeedEmptyProps) {
  if (filtered) {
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
  return (
    <div className="flex max-w-measure flex-col gap-3 rounded-lg border border-line bg-surface-raised p-6">
      <h2 className="type-h3 text-ink">No news yet</h2>
      <p className="type-body text-ink-muted">
        Member employers post their openings, updates and events here. Until the first one goes up, browse the
        employers hiring in Ventura County.
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        <Button href="/join" variant="secondary">
          Post news as an employer
        </Button>
        <Button href="/directory" variant="primary">
          Browse the directory
        </Button>
      </div>
    </div>
  );
}
