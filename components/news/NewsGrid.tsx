import { NewsCard } from "@/components/ui/NewsCard";
import type { CardHeadingLevel } from "@/components/ui/CareerCard";
import type { NewsCardData } from "@/lib/data/news";
import { feedItemId } from "./filters";

export type NewsGridProps = {
  items: readonly NewsCardData[];
  /** Card title level: 2 under the page h1 (the feed), 3 under a band's h2. */
  headingLevel?: CardHeadingLevel;
  /** Give each item the id feedItemId(n), so "Load more" can jump to the first new card. */
  numbered?: boolean;
  /** The date the NewsCard year rule compares against. Default: now. */
  now?: Date;
};

/** NewsCards 3-up at 1024px and wider, 2-up from 768px, 1-up below, in the order given (newest first). */
export function NewsGrid({ items, headingLevel = 3, numbered = false, now }: NewsGridProps) {
  return (
    <ul role="list" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {items.map((item, i) => (
        <li key={item.id} id={numbered ? feedItemId(i + 1) : undefined} className="flex scroll-mt-24">
          <NewsCard
            className="w-full"
            href={item.href}
            employer={item.employer}
            date={item.date}
            title={item.title}
            excerpt={item.excerpt}
            type={item.type}
            linkLabel={item.linkLabel}
            headingLevel={headingLevel}
            now={now}
          />
        </li>
      ))}
    </ul>
  );
}
