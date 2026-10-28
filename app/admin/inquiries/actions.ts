"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardNoteKey, withNote } from "@/components/admin/ops/notes";
import { adminForWrite } from "@/lib/auth/session";
import { isInquiryKind, setInquiryHandled } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";

/**
 * Mark an inquiry handled, or open again (SPEC 10.5 "Inquiries"). adminForWrite first (demo mode
 * refuses); the change and its admin_audit row happen together in admin_set_inquiry_handled.
 */
const PATH = "/admin/inquiries";

export async function setInquiryHandledAction(formData: FormData): Promise<void> {
  const show = formData.get("show") === "all" ? "all" : null;
  const kind = formData.get("kind");
  const keep = { show };
  const guard = await adminForWrite();
  if (!guard.ok) redirect(withNote(PATH, guardNoteKey(guard.error), keep));
  if (!isInquiryKind(kind)) redirect(withNote(PATH, "not_found", keep));

  const handled = formData.get("handled") === "true";
  const result = await setInquiryHandled(opsServiceDb(guard.admin), kind, String(formData.get("id") ?? ""), handled, guard.admin);
  if (!result.ok) redirect(withNote(PATH, result.code, keep));
  revalidatePath(PATH);
  redirect(`${withNote(PATH, handled ? "handled" : "reopened", keep)}#inquiries-${kind}`);
}
