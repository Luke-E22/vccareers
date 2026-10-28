import type { Metadata } from "next";
import { ComposerPage } from "@/components/dashboard/ComposerPage";
import { PostComposer } from "@/components/dashboard/PostComposer";
import { requireEmployer } from "@/lib/auth/session";
import { getDashboardPosts } from "@/lib/data/dashboard";
import { pageMetadata } from "@/lib/seo/metadata";
import { membershipForQuota, type DashboardContext } from "../../_lib/context";
import { DEMO_PREVIEW_NOTE } from "../../_lib/form-state";
import { composerQuota, DEFAULT_LINK_LABEL, takenPeriodKeys } from "../../_lib/post-rules";
import { savePost } from "../actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "New post",
  description: "Write a news post for your VC Careers listing: an opening, an update or an event.",
  path: "/dashboard/posts/new",
  noindex: true,
});

/** The news composer for a new post (SPEC 10.3). */
export default async function NewPostPage() {
  const ctx: DashboardContext = await requireEmployer();
  const now = new Date();
  const posts = await getDashboardPosts(ctx.employer.id);
  const quota = composerQuota({ membership: membershipForQuota(ctx.membership), takenPeriodKeys: takenPeriodKeys(posts), now });

  return (
    <ComposerPage
      employerName={ctx.employer.name}
      title="New post"
      intro="Share an opening, an update or an event. Your post shows in the news feed and on your profile, with your name and the date."
      quota={quota}
      demoMessage={ctx.demo ? DEMO_PREVIEW_NOTE : null}
    >
      <PostComposer
        action={savePost}
        postId={null}
        mode="new"
        canPublish={quota.canPublish}
        publishHint={quota.publishHint}
        initial={{
          title: "",
          type: "opening",
          body: "",
          excerpt: "",
          linkUrl: "",
          linkLabel: DEFAULT_LINK_LABEL.opening,
          eventStartsAt: "",
          eventLocation: "",
        }}
      />
    </ComposerPage>
  );
}
