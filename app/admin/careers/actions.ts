"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardNoteKey, withNote } from "@/components/admin/ops/notes";
import { adminForWrite } from "@/lib/auth/session";
import { isReviewDecision, parseCareersReviewQuery, reviewGovItem } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { GOV_BASE_PATH } from "@/lib/data/gov-types";

/**
 * Approve or Reject one proposed ladder edge or unreviewed career type link (public careers
 * review). adminForWrite first (demo mode refuses); the change and its admin_audit row happen
 * together in admin_review_gov_item. Redirects back to the same view, agency and page.
 */
const PATH = "/admin/careers";

export async function reviewGovItemAction(formData: FormData): Promise<void> {
  const q = parseCareersReviewQuery({
    view: String(formData.get("view") ?? ""),
    agency: String(formData.get("agency") ?? ""),
    page: String(formData.get("page") ?? "1"),
  });
  const keep = { view: q.view === "links" ? "links" : null, agency: q.agency, page: q.page > 1 ? String(q.page) : null };
  const guard = await adminForWrite();
  if (!guard.ok) redirect(withNote(PATH, guardNoteKey(guard.error), keep));

  const decision = formData.get("decision");
  if (!isReviewDecision(decision)) redirect(withNote(PATH, "invalid", keep));
  const result = await reviewGovItem(opsServiceDb(guard.admin), q.view, String(formData.get("id") ?? ""), decision, guard.admin);
  if (!result.ok) redirect(withNote(PATH, result.code, keep));
  revalidatePath(PATH);
  // Class and career pages read the review state the next time they render.
  revalidatePath(GOV_BASE_PATH, "layout");
  revalidatePath("/quiz/careers", "layout");
  redirect(withNote(PATH, decision, keep));
}
