import { ArrowUpRight, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tag, type TagVariant } from "@/components/ui/Tag";
import { NEWS_TYPE_TAG } from "@/components/ui/NewsCard";
import type { DashboardPost } from "@/lib/data/dashboard";
import { formatDay, formatEventDate, isoDay, periodLabel } from "@/app/dashboard/_lib/dates";

const STATUS_TAG: Record<DashboardPost["status"], { label: string; variant: Exclude<TagVariant, "filter"> }> = {
  draft: { label: "Draft", variant: "muted" },
  published: { label: "Published", variant: "success" },
  hidden: { label: "Hidden after review", variant: "default" },
};

/**
 * The employer's posts with status and period (SPEC 10.4 "Posts"). Each row links to the composer;
 * published rows also link to the public post.
 */
export function PostList({ posts, headingLevel = 3 }: { posts: readonly DashboardPost[]; headingLevel?: 3 | 4 }) {
  if (posts.length === 0) {
    return <p className="type-body m-0 text-ink-muted">No posts yet. Write one to show up in the news feed and on your profile.</p>;
  }
  const Heading = `h${headingLevel}` as const;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Your posts">
      {posts.map((post) => {
        const status = STATUS_TAG[post.status];
        const type = NEWS_TYPE_TAG[post.type];
        const period = periodLabel(post.periodKey);
        const published = formatDay(post.publishedAt);
        const event = post.type === "event" ? formatEventDate(post.eventStartsAt) : null;
        return (
          <li key={post.id} className="flex flex-col gap-3 rounded-lg border-thin border-line bg-surface-raised p-4 md:flex-row md:items-center md:justify-between md:p-5">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Tag variant={status.variant} size="sm">
                  {status.label}
                </Tag>
                <Tag variant={type.variant} size="sm">
                  {type.label}
                </Tag>
              </div>
              <Heading className="type-h4 m-0 break-words">{post.title}</Heading>
              <p className="type-body-sm m-0 text-ink-muted">
                {published ? (
                  <>
                    Published <time dateTime={isoDay(post.publishedAt)}>{published}</time>
                  </>
                ) : (
                  "Not published"
                )}
                {period ? <> · Period: {period}</> : null}
                {event ? <> · Event: {event}</> : null}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {post.status !== "hidden" ? (
                <Button href={`/dashboard/posts/${post.id}`} variant="secondary" size="sm" icon={PencilLine}>
                  {post.status === "draft" ? "Edit draft" : "Open"}
                  <span className="sr-only">: {post.title}</span>
                </Button>
              ) : null}
              {post.status === "published" ? (
                <Button href={`/news/${post.slug}`} variant="ghost" size="sm" icon={ArrowUpRight}>
                  View
                  <span className="sr-only">: {post.title}</span>
                </Button>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
