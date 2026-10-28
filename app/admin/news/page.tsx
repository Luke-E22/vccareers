import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { AdminTable, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { ActionButton } from "@/components/admin/ops/ActionButton";
import { EmptyState } from "@/components/admin/ops/EmptyState";
import { opsNote, type OpsNote } from "@/components/admin/ops/notes";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Tag, type StaticTagProps } from "@/components/ui/Tag";
import { formatAdminDate, plural } from "@/lib/admin/format";
import { DEMO_WRITE_ERROR } from "@/lib/auth/config";
import { isDemo, requireAdmin } from "@/lib/auth/session";
import {
  ADMIN_POSTS_LIMIT,
  getModerationQueue,
  listAdminNewsPosts,
  NO_DATABASE_ERROR,
  parseNewsFilters,
  type AdminNewsFilters,
  type AdminNewsPost,
} from "@/lib/data/admin-ops";
import { REPORT_HIDE_THRESHOLD } from "@/lib/data/news";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { pageMetadata } from "@/lib/seo/metadata";
import { moderatePostAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: news moderation",
  description: "Review reported news posts, hide posts that break the Employer terms and restore posts after review.",
  path: "/admin/news",
  noindex: true,
});

const NOTES: Record<string, OpsNote> = {
  hidden: { tone: "success", text: "The post is hidden. Its reports are cleared, and the audit log keeps the count." },
  "hidden-emailed": { tone: "success", text: "The post is hidden and the employer's owners were emailed." },
  "hidden-no-owner": { tone: "success", text: "The post is hidden. The listing has no signed-up owner, so no email went out." },
  "hidden-email-failed": { tone: "error", text: "The post is hidden, but the email to the employer did not send. Write to them yourself." },
  restored: { tone: "success", text: "The post is published again and its reports are cleared." },
  cleared: { tone: "success", text: "The reports are cleared. The post stays published." },
  unchanged: { tone: "info", text: "Nothing changed: the post was already in that state." },
};

const STATUS_TAG: Record<AdminNewsPost["status"], { label: string; variant: NonNullable<StaticTagProps["variant"]> }> = {
  published: { label: "Published", variant: "success" },
  hidden: { label: "Hidden", variant: "default" },
  draft: { label: "Draft", variant: "muted" },
};

const TYPE_LABEL: Record<string, string> = { opening: "Opening", update: "Update", event: "Event" };

/** One row action: a small form that posts to moderatePostAction and keeps the filters. */
function ModerateForm({ post, action, label, filters, readOnly }: { post: AdminNewsPost; action: "hide" | "restore"; label: string; filters: AdminNewsFilters; readOnly: boolean }) {
  return (
    <form action={moderatePostAction}>
      <input type="hidden" name="id" value={post.id} />
      <input type="hidden" name="action" value={action} />
      {filters.status !== "all" ? <input type="hidden" name="status" value={filters.status} /> : null}
      {filters.employer ? <input type="hidden" name="employer" value={filters.employer} /> : null}
      <ActionButton label={label} context={post.title} variant={action === "hide" ? "secondary" : "ghost"} disabled={readOnly} />
    </form>
  );
}

function PostRow({ post, filters, readOnly, inQueue }: { post: AdminNewsPost; filters: AdminNewsFilters; readOnly: boolean; inQueue: boolean }) {
  const tag = STATUS_TAG[post.status];
  return (
    <tr>
      <RowHeader>
        {post.status === "published" ? (
          <Link className="vcc-link font-semibold" href={`/news/${post.slug}`}>
            {post.title}
          </Link>
        ) : (
          <span className="font-semibold">{post.title}</span>
        )}
        <span className="block text-ink-muted">
          {post.employer ? post.employer.name : "Employer not found"} · {TYPE_LABEL[post.type] ?? post.type}
        </span>
      </RowHeader>
      <Td>
        <Tag variant={tag.variant} size="sm">
          {post.hiddenByReports ? "Hidden by reports" : tag.label}
        </Tag>
      </Td>
      <Td className="text-right tabular-nums">{post.reportedCount}</Td>
      <Td className="whitespace-nowrap">{formatAdminDate(post.publishedAt) ?? "Not published"}</Td>
      <Td>
        {post.status === "draft" ? (
          <span className="text-ink-muted">Only the employer can publish a draft.</span>
        ) : (
          <div className="flex flex-wrap gap-2">
            {post.status === "hidden" ? (
              <>
                <ModerateForm post={post} action="restore" label="Restore" filters={filters} readOnly={readOnly} />
                {inQueue ? <ModerateForm post={post} action="hide" label="Keep hidden" filters={filters} readOnly={readOnly} /> : null}
              </>
            ) : (
              <>
                <ModerateForm post={post} action="hide" label="Hide" filters={filters} readOnly={readOnly} />
                {post.reportedCount > 0 ? <ModerateForm post={post} action="restore" label="Clear reports" filters={filters} readOnly={readOnly} /> : null}
              </>
            )}
          </div>
        )}
      </Td>
    </tr>
  );
}

function PostHead() {
  return (
    <thead>
      <tr>
        <Th>Post</Th>
        <Th>Status</Th>
        <Th className="text-right">Reports</Th>
        <Th>Published</Th>
        <Th>Actions</Th>
      </tr>
    </thead>
  );
}

/**
 * News moderation (SPEC 10.3, 10.5): the reported queue (reader reports admin has not reviewed,
 * including posts the third report hid) and every post with status and employer filters. Hide
 * and Restore are Server Actions with an audit row each; a hide emails the employer's owners.
 * Demo and seed mode: no posts exist without a database, so both lists show their empty states.
 */
export default async function AdminNewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const filters = parseNewsFilters(params);
  // Null in demo mode: the demo admin never reads with the service role.
  const db = opsServiceDb(admin);
  const demo = isDemo();
  const readOnly = demo || !db;
  const [queue, list] = await Promise.all([getModerationQueue(db), listAdminNewsPosts(db, filters)]);
  const note = opsNote(params.note, NOTES);
  const filtered = filters.status !== "all" || filters.employer !== null;

  return (
    <AdminPage
      title="News moderation"
      id="admin-news-title"
      intro={`Readers can report a post. At ${REPORT_HIDE_THRESHOLD} reports it hides itself until someone here reviews it. Hide takes a post down and emails the employer; Restore puts it back. Both clear the reports.`}
    >
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {readOnly ? (
        <Notice tone="info" live={false}>
          {demo ? DEMO_WRITE_ERROR : NO_DATABASE_ERROR}
        </Notice>
      ) : null}

      <AdminSection title="Reported posts" id="news-queue" intro="Posts hidden by reports come first, then the most reported.">
        {queue.length === 0 ? (
          <EmptyState title="No reported posts">{db ? "When a reader reports a post, it shows here." : "No database is connected, so there are no posts or reports yet."}</EmptyState>
        ) : (
          <AdminTable id="news-queue-table" caption={plural(queue.length, "reported post")} captionHidden>
            <PostHead />
            <tbody>
              {queue.map((post) => (
                <PostRow key={post.id} post={post} filters={filters} readOnly={readOnly} inQueue />
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>

      <AdminSection title="All posts" id="news-all" intro={`Newest first, up to ${ADMIN_POSTS_LIMIT}.`}>
        <form method="get" action="/admin/news" className="flex flex-col gap-4 md:flex-row md:items-end" aria-label="Filter posts">
          <Field
            as="select"
            label="Status"
            name="status"
            defaultValue={filters.status === "all" ? "" : filters.status}
            options={[
              { value: "", label: "All statuses" },
              { value: "published", label: "Published" },
              { value: "hidden", label: "Hidden" },
              { value: "draft", label: "Draft" },
            ]}
            className="md:w-56"
          />
          <Field
            as="select"
            label="Employer"
            name="employer"
            defaultValue={filters.employer ?? ""}
            options={[{ value: "", label: "All employers" }, ...list.employers.map((e) => ({ value: e.slug, label: e.name }))]}
            className="md:w-72"
          />
          <div className="flex gap-2">
            <button type="submit" className={buttonClasses({ variant: "secondary" })}>
              Apply filters
            </button>
            {filtered ? (
              <Link href="/admin/news" className={buttonClasses({ variant: "ghost" })}>
                Clear
              </Link>
            ) : null}
          </div>
        </form>
        {list.unknownEmployer ? (
          <Notice tone="info" live={false}>
            No employer with that name has posts. Choose one from the list.
          </Notice>
        ) : null}
        {list.posts.length === 0 ? (
          <EmptyState title={filtered ? "No posts match these filters" : "No posts yet"}>
            {db ? (filtered ? "Try another status or employer." : "Member posts show here once they are written.") : "No database is connected, so there are no posts to show."}
          </EmptyState>
        ) : (
          <AdminTable
            id="news-all-table"
            caption={`${plural(list.posts.length, "post")}${list.truncated ? ", the newest shown" : ""}${filtered ? " matching the filters" : ""}`}
          >
            <PostHead />
            <tbody>
              {list.posts.map((post) => (
                <PostRow key={post.id} post={post} filters={filters} readOnly={readOnly} inQueue={false} />
              ))}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>
    </AdminPage>
  );
}
