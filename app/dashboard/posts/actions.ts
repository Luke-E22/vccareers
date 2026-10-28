"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getEmployerContext, SIGNED_OUT_WRITE_ERROR } from "@/lib/auth/session";
import { nextPeriodStart } from "@/lib/billing/quotas";
import { tierInfo } from "@/lib/billing/tiers";
import {
  deleteDraftPost,
  getDashboardPosts,
  insertPost,
  isUuid,
  updatePost,
  type DashboardPost,
  type PostWrite,
  type WriteResult,
} from "@/lib/data/dashboard";
import { excerptFromBody, postSlug, withSlugSuffix } from "@/lib/data/news";
import { sendEmail } from "@/lib/email/send";
import { postPublishedEmail } from "@/lib/email/templates/news";
import { siteUrl } from "@/lib/env";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { membershipForQuota } from "../_lib/context";
import { formatOpensOn } from "../_lib/dates";
import { DEMO_WRITE_MESSAGE, errorState, type FormState } from "../_lib/form-state";
import {
  decidePostSave,
  EXCERPT_MAX,
  postFormRecord,
  parsePostForm,
  takenPeriodKeys,
  type PostDecision,
  type PostField,
  type PostInput,
  type PostIntent,
} from "../_lib/post-rules";

/**
 * Composer Server Actions (SPEC 10.3). Each one verifies the caller with getEmployerContext,
 * validates with zod, re-checks the quota on the server against the employer's posts, sets
 * period_key from the tier at publish, and writes through the cookie-bound client so RLS applies.
 * The unique index news_posts_one_per_period_idx is the last guard against a second post.
 */

const NOT_FOUND = "We couldn't find that post. Go back to your dashboard and open it again.";
const SAVE_FAILED = "We couldn't save the post. Try again in a minute.";
const SLUG_TRIES = 5;

function intentOf(formData: FormData): PostIntent {
  return formData.get("intent") === "publish" ? "publish" : "draft";
}

function postIdOf(formData: FormData): string | null {
  const raw = formData.get("id");
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

function autoExcerpt(input: PostInput): string | null {
  if (input.excerpt) return input.excerpt;
  if (!input.body.trim()) return null;
  const auto = excerptFromBody(input.body).trim();
  return auto ? auto.slice(0, EXCERPT_MAX) : null;
}

function rowFor(input: PostInput, decision: Extract<PostDecision, { ok: true }>, slug: string): PostWrite {
  return {
    slug,
    type: input.type,
    title: input.title,
    excerpt: autoExcerpt(input),
    body: input.body,
    link_url: input.linkUrl,
    link_label: input.linkUrl ? input.linkLabel : null,
    event_starts_at: input.type === "event" ? input.eventStartsAt : null,
    event_location: input.type === "event" ? input.eventLocation : null,
    status: decision.status,
    published_at: decision.publishedAt,
    period_key: decision.periodKey,
  };
}

/** Writes the row, trying slug-2, slug-3... when the slug is taken by another post. */
async function writeWithSlug(
  employerId: string,
  existing: DashboardPost | null,
  row: PostWrite,
  keepSlug: boolean,
): Promise<WriteResult<{ id: string; slug: string }>> {
  let result: WriteResult<{ id: string; slug: string }> = { ok: false, code: "failed", message: "not written" };
  for (let attempt = 1; attempt <= SLUG_TRIES; attempt++) {
    const slug = keepSlug ? row.slug : withSlugSuffix(row.slug, attempt);
    const next = { ...row, slug };
    result = existing ? await updatePost(employerId, existing.id, next) : await insertPost(employerId, next);
    if (result.ok || result.code !== "slug_taken" || keepSlug) return result;
  }
  return result;
}

export async function savePost(_prev: FormState<PostField>, formData: FormData): Promise<FormState<PostField>> {
  const now = new Date();
  const submitted = postFormRecord(formData);
  const ctx = await getEmployerContext();
  if (!ctx) return errorState(SIGNED_OUT_WRITE_ERROR, {}, submitted);

  const intent = intentOf(formData);
  const id = postIdOf(formData);
  const parsed = parsePostForm(submitted, intent, now);
  const fail = (message: string, fieldErrors: FormState<PostField>["fieldErrors"] = {}) => errorState(message, fieldErrors, submitted);

  // Demo mode: validate so the form can be reviewed, then save nothing.
  if (ctx.demo) return fail(DEMO_WRITE_MESSAGE, parsed.ok ? {} : parsed.fieldErrors);
  if (id && !isUuid(id)) return fail(NOT_FOUND);
  if (!parsed.ok) return fail("Check the fields marked below.", parsed.fieldErrors);

  if (!(await allowRequest(`dashboard-post:${await hashKeyPart(ctx.user.id)}`, 30, 3600))) {
    return fail("You've saved a lot of changes in a short time. Wait a few minutes and try again.");
  }

  // Re-check the quota on the server, against the posts as they are now.
  const posts = await getDashboardPosts(ctx.employer.id);
  const existing = id ? (posts.find((p) => p.id === id) ?? null) : null;
  if (id && !existing) return fail(NOT_FOUND);

  const membership = membershipForQuota(ctx.membership);
  const decision = decidePostSave({ intent, existing, membership, takenPeriodKeys: takenPeriodKeys(posts, id), now });
  if (!decision.ok) return fail(decision.error);

  // A published post keeps its address; a draft gets one from its title when it is published.
  const keepSlug = existing?.status === "published";
  const slug = keepSlug && existing ? existing.slug : postSlug(parsed.data.title, now);
  const result = await writeWithSlug(ctx.employer.id, existing, rowFor(parsed.data, decision, slug), keepSlug);

  if (!result.ok) {
    if (result.code === "period_taken") {
      return fail("Another post was just published for this period, so this one can't be. You can save it as a draft.");
    }
    if (result.code === "not_found") return fail(NOT_FOUND);
    if (result.code === "denied") return fail("Your account can't change this post. Ask your account owner, or sign in again.");
    return fail(SAVE_FAILED);
  }

  revalidatePath("/dashboard");
  if (decision.status === "published") {
    revalidatePath("/news");
    revalidatePath(`/news/${result.value.slug}`);
    revalidatePath(`/directory/${ctx.employer.slug}`);
    revalidatePath("/");
  }

  if (decision.consumesPost && membership) {
    const opens = formatOpensOn(nextPeriodStart(tierInfo(membership.tier).cadence, now), now);
    const sent = await sendEmail(
      postPublishedEmail({
        to: ctx.user.email,
        employerName: ctx.employer.name,
        title: parsed.data.title,
        postUrl: new URL(`/news/${result.value.slug}`, siteUrl).toString(),
        nextOpensOn: opens,
      }),
    ).catch(() => ({ sent: false }));
    if (!sent.sent && process.env.NODE_ENV === "production") console.warn("[dashboard] post published email not sent");
  }

  redirect(`/dashboard?saved=${decision.mode}#posts`);
}

export async function deleteDraft(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await getEmployerContext();
  if (!ctx) return errorState(SIGNED_OUT_WRITE_ERROR);
  if (ctx.demo) return errorState(DEMO_WRITE_MESSAGE);

  const id = postIdOf(formData);
  if (!id || !isUuid(id)) return errorState(NOT_FOUND);
  const posts = await getDashboardPosts(ctx.employer.id);
  const post = posts.find((p) => p.id === id);
  if (!post) return errorState(NOT_FOUND);
  if (post.status !== "draft") return errorState("Only drafts can be deleted. Published posts stay up for their period.");

  const result = await deleteDraftPost(ctx.employer.id, id);
  if (!result.ok) return errorState(result.code === "not_found" ? NOT_FOUND : "We couldn't delete the draft. Try again in a minute.");

  revalidatePath("/dashboard");
  redirect("/dashboard?saved=deleted#posts");
}
