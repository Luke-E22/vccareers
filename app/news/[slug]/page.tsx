import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowLeft } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { EventDetails } from "@/components/news/EventDetails";
import { NewsGrid } from "@/components/news/NewsGrid";
import { PostBody } from "@/components/news/PostBody";
import { PostByline } from "@/components/news/PostByline";
import { PostJsonLd } from "@/components/news/PostJsonLd";
import { PostLinkButton } from "@/components/news/PostLinkButton";
import { PostViewBeacon } from "@/components/news/PostViewBeacon";
import { ReportPost } from "@/components/news/ReportPost";
import { formatPostDate } from "@/components/news/dates";
import {
  eventHasPassed,
  getMorePostsFromEmployer,
  getNewsPost,
  postExcerpt,
  postLinkLabel,
  safePostLink,
  toNewsCardData,
} from "@/lib/data/news";
import { pageMetadata } from "@/lib/seo/metadata";
import { reportNewsPost } from "./actions";

/**
 * A news post (SPEC 10.3, brand patterns.md "News"): the employer by-line, title, date, body, one
 * Button for the post's link, "More from {employer}", and Report. ISR: posts are cached for ten
 * minutes and rendered on first request; a post hidden by moderation is revalidated at once.
 */
export const revalidate = 600;

export function generateStaticParams(): { slug: string }[] {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

const loadPost = cache(getNewsPost);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await loadPost(slug);
  if (!post) return { title: "Post not found", robots: { index: false, follow: false } };
  return pageMetadata({
    title: `${post.title}: ${post.employer.name}`,
    description: postExcerpt(post),
    path: `/news/${post.slug}`,
    type: "article",
  });
}

export default async function NewsPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await loadPost(slug);
  if (!post) notFound();

  const more = await getMorePostsFromEmployer(post.employer.slug, post.slug, 3);
  const passed = eventHasPassed(post);
  const link = passed ? null : safePostLink(post.link_url);
  const posted = formatPostDate(post.published_at);
  const excerpt = postExcerpt(post);

  return (
    <>
      <PostJsonLd
        slug={post.slug}
        title={post.title}
        excerpt={excerpt}
        type={post.type}
        eventStartsAt={post.event_starts_at}
        eventLocation={post.event_location}
        employerName={post.employer.name}
      />
      <PostViewBeacon postId={post.id} postSlug={post.slug} employerSlug={post.employer.slug} />

      <Band tone="surface" as="div" containerClassName="flex flex-col gap-8">
        <div>
          <Button href="/news" variant="ghost" size="sm" className="-ml-3">
            <ArrowLeft size={20} aria-hidden="true" className="size-5 shrink-0" />
            All news
          </Button>
        </div>
        <article aria-labelledby="post-title" className="flex max-w-measure flex-col gap-6">
          <PostByline
            employer={{ slug: post.employer.slug, name: post.employer.name, logoUrl: post.employer.logo_url }}
            type={post.type}
          />
          <div className="flex flex-col gap-3">
            <h1 id="post-title" className="type-h1 text-ink">
              {post.title}
            </h1>
            {posted ? (
              <p className="type-body-sm text-ink-muted">
                Posted by {post.employer.name} on <time dateTime={post.published_at}>{posted}</time>
              </p>
            ) : null}
          </div>
          {post.type === "event" ? (
            <EventDetails startsAt={post.event_starts_at} location={post.event_location} passed={passed} />
          ) : null}
          <PostBody markdown={post.body} />
          {link ? (
            <div>
              <PostLinkButton
                href={link}
                label={postLinkLabel(post)}
                postId={post.id}
                postSlug={post.slug}
                employerSlug={post.employer.slug}
              />
            </div>
          ) : null}
          <div className="border-t border-line pt-6">
            <ReportPost postId={post.id} postSlug={post.slug} action={reportNewsPost} />
          </div>
        </article>
      </Band>

      {more.length > 0 ? (
        <Band tone="warm" aria-labelledby="more-from-title">
          <SectionHeader
            id="more-from-title"
            title={`More from ${post.employer.name}`}
            action={
              <Button href={`/directory/${post.employer.slug}`} variant="ghost">
                See their profile
              </Button>
            }
          />
          <NewsGrid items={more.map(toNewsCardData)} headingLevel={3} />
        </Band>
      ) : null}
    </>
  );
}
