import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { NewsCard } from "@/components/ui/NewsCard";
import { getNewsPosts, toNewsCardData } from "@/lib/data/news";
import type { EmployerProfile, NewsPost } from "@/lib/data/types";
import { storageLogoUrl } from "./employerLogo";
import { isMemberProfile } from "./ProfileHeader";

/** Posts shown on a profile: two rows of three at desktop. */
export const PROFILE_NEWS_LIMIT = 6;

/**
 * The posts a profile shows: a member's newest PROFILE_NEWS_LIMIT, through getNewsPosts (which
 * hides events past their date and posts of lapsed memberships). Basic and lapsed listings have no
 * news band, so nothing is read for them.
 */
export async function loadProfileNews(employer: Pick<EmployerProfile, "slug" | "status">): Promise<NewsPost[]> {
  if (!isMemberProfile(employer)) return [];
  const { items } = await getNewsPosts({ employer: employer.slug, perPage: PROFILE_NEWS_LIMIT });
  return items.slice(0, PROFILE_NEWS_LIMIT);
}

/**
 * A member profile's `Latest news` band: their published posts as NewsCards, newest first, mapped
 * with toNewsCardData so each card reads exactly as it does on /news. With none, an empty state
 * that says what to do next.
 */
export function ProfileNews({ employerName, posts }: { employerName: string; posts: NewsPost[] }) {
  const shown = posts.slice(0, PROFILE_NEWS_LIMIT).map(toNewsCardData);
  return (
    <Band tone="warm" aria-labelledby="news-heading">
      <SectionHeader
        as="h2"
        id="news-heading"
        title="Latest news"
        eyebrow={`From ${employerName}`}
        action={
          shown.length > 0 ? (
            <Button href="/news" variant="ghost">
              All news
            </Button>
          ) : undefined
        }
      />
      {shown.length === 0 ? (
        <div className="flex max-w-measure flex-col items-start gap-4">
          <p className="type-body-lg text-ink-muted">
            No news from {employerName} yet. See what other Ventura County employers are posting.
          </p>
          <Button href="/news" variant="secondary">
            See all news
          </Button>
        </div>
      ) : (
        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((card) => (
            <li key={card.id} className="flex">
              <NewsCard
                href={card.href}
                // The logo URL is employer-written: only this project's logo bucket reaches next/image.
                employer={{ name: card.employer.name, logoUrl: storageLogoUrl(card.employer.logoUrl) }}
                date={card.date}
                title={card.title}
                excerpt={card.excerpt}
                type={card.type}
                linkLabel={card.linkLabel}
                className="flex-1"
              />
            </li>
          ))}
        </ul>
      )}
    </Band>
  );
}
