import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComposerPage } from "@/components/dashboard/ComposerPage";
import { DeleteDraftForm } from "@/components/dashboard/DeleteDraftForm";
import { PostComposer } from "@/components/dashboard/PostComposer";
import { requireEmployer } from "@/lib/auth/session";
import { getDashboardPost, getDashboardPosts } from "@/lib/data/dashboard";
import { excerptFromBody } from "@/lib/data/news";
import { pageMetadata } from "@/lib/seo/metadata";
import { membershipForQuota, type DashboardContext } from "../../_lib/context";
import { toPacificLocalInput } from "../../_lib/dates";
import { DEMO_PREVIEW_NOTE } from "../../_lib/form-state";
import { composerQuota, DEFAULT_LINK_LABEL, LINK_LABELS, takenPeriodKeys, type LinkLabel } from "../../_lib/post-rules";
import { deleteDraft, savePost } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata({
    title: "Edit post",
    description: "Edit a news post or draft on your VC Careers listing.",
    path: `/dashboard/posts/${encodeURIComponent(id)}`,
    noindex: true,
  });
}

function asLinkLabel(value: string | null, fallback: LinkLabel): LinkLabel {
  return (LINK_LABELS as readonly string[]).includes(value ?? "") ? (value as LinkLabel) : fallback;
}

/**
 * The composer for an existing post (SPEC 10.3). A draft can be published or deleted; a published
 * post can be edited inside its period without using another post; a post hidden by moderation,
 * or one whose period has ended, is shown read-only.
 */
export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx: DashboardContext = await requireEmployer();
  const now = new Date();
  const [post, posts] = await Promise.all([getDashboardPost(ctx.employer.id, id), getDashboardPosts(ctx.employer.id)]);
  if (!post) notFound();

  const quota = composerQuota({
    membership: membershipForQuota(ctx.membership),
    takenPeriodKeys: takenPeriodKeys(posts, post.id),
    now,
    editing: post,
  });
  const mode = post.status === "published" ? "published" : "draft";
  // An excerpt the composer filled in from the body shows as blank, so it follows later body edits.
  const ownExcerpt = post.excerpt && post.excerpt !== excerptFromBody(post.body) ? post.excerpt : "";

  return (
    <ComposerPage
      employerName={ctx.employer.name}
      title={post.status === "draft" ? "Edit draft" : "Edit post"}
      intro={
        post.status === "published"
          ? "Changes show right away. Editing inside this post's period does not use another post."
          : "Finish the draft and publish it, or save it for later."
      }
      quota={quota}
      demoMessage={ctx.demo ? DEMO_PREVIEW_NOTE : null}
      after={post.status === "draft" && !ctx.demo ? <DeleteDraftForm action={deleteDraft} postId={post.id} /> : null}
    >
      <PostComposer
        action={savePost}
        postId={post.id}
        mode={mode}
        canPublish={quota.canPublish}
        publishHint={quota.publishHint}
        readOnly={quota.readOnly}
        initial={{
          title: post.title,
          type: post.type,
          body: post.body,
          excerpt: ownExcerpt,
          linkUrl: post.linkUrl ?? "",
          linkLabel: asLinkLabel(post.linkLabel, DEFAULT_LINK_LABEL[post.type]),
          eventStartsAt: toPacificLocalInput(post.eventStartsAt),
          eventLocation: post.eventLocation ?? "",
        }}
      />
    </ComposerPage>
  );
}
