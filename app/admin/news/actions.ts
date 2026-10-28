"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardNoteKey, withNote } from "@/components/admin/ops/notes";
import { adminForWrite } from "@/lib/auth/session";
import { employerOwnerEmails, hideNeedsOwnerEmail, moderateNewsPost, parseNewsFilters } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { sendEmail } from "@/lib/email/send";
import { postHiddenByAdminEmail } from "./email";

/**
 * News moderation (SPEC 10.3, 10.5): Hide and Restore. adminForWrite first (demo mode refuses);
 * the write and its admin_audit row happen together in admin_moderate_news_post. A hide that takes
 * a post off the site emails the employer's owners. Redirects back to the queue with a note and
 * the filters the admin had set.
 */
const PATH = "/admin/news";

function keep(formData: FormData): Record<string, string | null> {
  const filters = parseNewsFilters({
    status: String(formData.get("status") ?? ""),
    employer: String(formData.get("employer") ?? ""),
  });
  return { status: filters.status === "all" ? null : filters.status, employer: filters.employer };
}

export async function moderatePostAction(formData: FormData): Promise<void> {
  const filters = keep(formData);
  const guard = await adminForWrite();
  if (!guard.ok) redirect(withNote(PATH, guardNoteKey(guard.error), filters));

  const action = formData.get("action") === "hide" ? "hide" : "restore";
  const db = opsServiceDb(guard.admin);
  const result = await moderateNewsPost(db, String(formData.get("id") ?? ""), action, guard.admin);
  if (!result.ok) redirect(withNote(PATH, result.code, filters));

  // The news feed, the post page and the employer's profile all read the post's status.
  revalidatePath("/news");
  // Home shows the latest posts.
  revalidatePath("/");
  revalidatePath(`/news/${result.postSlug}`);
  revalidatePath(`/directory/${result.employer.slug}`);
  revalidatePath(PATH);

  if (!result.changed) redirect(withNote(PATH, "unchanged", filters));
  if (action === "restore") redirect(withNote(PATH, result.fromStatus === "hidden" ? "restored" : "cleared", filters));

  let note = "hidden";
  if (hideNeedsOwnerEmail(result)) {
    const owners = await employerOwnerEmails(db, result.employer.id);
    if (owners.length === 0) {
      note = "hidden-no-owner";
    } else {
      const sent = await sendEmail(postHiddenByAdminEmail({ to: owners, employerName: result.employer.name, title: result.postTitle }));
      note = sent.sent ? "hidden-emailed" : "hidden-email-failed";
      if (!sent.sent) console.error(`[admin/news] hide email not sent: ${sent.error ?? "unknown"}`);
    }
  }
  redirect(withNote(PATH, note, filters));
}
