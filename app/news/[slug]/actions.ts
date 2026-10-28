"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { REPORT_HONEYPOT_FIELD, type ReportState } from "@/components/news/report-state";
import { recordNewsReport } from "@/lib/data/news";
import { notifyAdmin } from "@/lib/email/send";
import { postHiddenForReviewEmail } from "@/lib/email/templates/news";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";

const schema = z.object({
  postId: z.string().uuid(),
  slug: z
    .string()
    .max(160)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

/** Per reader: 10 reports an hour across all posts, and one report per post a day. */
const REPORTS_PER_HOUR = 10;
const HOUR = 60 * 60;
const DAY = 24 * HOUR;

const THANKS: ReportState = { status: "done", message: "Thanks. We will review this post." };

/**
 * A reader reports a news post (SPEC 10.3). Public form: a honeypot and rate limits, no account.
 * The count goes up with the service role (recordNewsReport); the third report hides the post
 * pending review, notifies the admin and refreshes the cached pages that list it.
 */
export async function reportNewsPost(_previous: ReportState, formData: FormData): Promise<ReportState> {
  const honeypot = formData.get(REPORT_HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") return THANKS;

  const parsed = schema.safeParse({ postId: formData.get("postId"), slug: formData.get("slug") });
  if (!parsed.success) {
    return { status: "error", message: "We could not send your report. Reload the page and try again." };
  }
  const { postId } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const reader = await hashKeyPart(ip);
  if (!(await allowRequest(`news-report:${reader}`, REPORTS_PER_HOUR, HOUR))) {
    return { status: "error", message: "You have sent several reports in a short time. Try again in an hour." };
  }
  if (!(await allowRequest(`news-report:${postId}:${reader}`, 1, DAY))) {
    return { status: "done", message: "Thanks. We already have your report on this post." };
  }

  let outcome: Awaited<ReturnType<typeof recordNewsReport>>;
  try {
    outcome = await recordNewsReport(postId);
  } catch (err) {
    console.error("reportNewsPost failed", err);
    return { status: "error", message: "We could not send your report. Try again in a few minutes." };
  }

  if (!outcome.ok) {
    if (outcome.reason === "not_found") return { status: "done", message: "Thanks. This post is no longer up." };
    if (outcome.reason === "unavailable") {
      return { status: "error", message: "Reports are not available on this preview site." };
    }
    return { status: "error", message: "We could not send your report. Try again in a few minutes." };
  }

  if (outcome.newlyHidden) {
    const { post, reportedCount } = outcome;
    const email = postHiddenForReviewEmail({
      title: post.title,
      employerName: post.employer.name,
      slug: post.slug,
      reportedCount,
    });
    await notifyAdmin(email.subject, email.text);
    revalidatePath(`/news/${post.slug}`);
    revalidatePath("/news");
    revalidatePath(`/directory/${post.employer.slug}`);
    revalidatePath("/"); // the home page's latest news
  }
  return THANKS;
}
