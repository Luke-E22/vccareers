"use server";

import { revalidatePath } from "next/cache";
import type { EmployerEditState } from "@/components/admin/EmployerEditForm";
import { parseEmployerEdit } from "@/lib/admin/employer-edit";
import { ADMIN_WRITE_FAILED, adminError, adminSuccess } from "@/lib/admin/form-state";
import { adminForWrite } from "@/lib/auth/session";
import { updateAdminEmployer, type AdminWriteResult } from "@/lib/data/admin-employers";

function failureMessage(result: Extract<AdminWriteResult<unknown>, { ok: false }>): string {
  if (result.code === "not_found") return "This listing no longer exists. Reload the page.";
  if (result.code === "conflict") return "This listing changed since you opened it. Reload the page, then make your change again.";
  if (result.code === "invalid" && /live membership/.test(result.message)) {
    return "Only a listing with a live membership can be a member. Choose basic or hidden.";
  }
  if (result.code === "invalid" && /career type/.test(result.message)) return "One of the career types no longer exists. Reload the page.";
  if (result.code === "invalid") return "That status change is not allowed here. Member and lapsed follow billing.";
  return ADMIN_WRITE_FAILED;
}

/** The inline editor on /admin/employers (SPEC 10.5). Admin only; demo mode saves nothing. */
export async function saveEmployerAction(_prev: EmployerEditState, formData: FormData): Promise<EmployerEditState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const parsed = parseEmployerEdit(formData);
  if (!parsed.ok) return adminError("Check the fields marked below, then save again.", parsed.fieldErrors);

  const result = await updateAdminEmployer(guard.admin, parsed);
  if (!result.ok) return adminError(failureMessage(result));

  const changed = Object.keys(result.value.changes);
  revalidatePath("/admin", "layout");
  if (changed.some((k) => k === "published" || k === "status" || k === "career_types")) {
    // The public listing, search, industry pages and quiz matches read these.
    revalidatePath("/directory", "layout");
    revalidatePath("/quiz/careers", "layout");
    revalidatePath("/about/featured");
    // Home lists employers and counts them.
    revalidatePath("/");
  }
  if (changed.length === 0) return adminSuccess("Nothing changed.");
  return adminSuccess(`Saved. ${changed.length === 1 ? "1 field" : `${changed.length} fields`} changed: ${changed.map((k) => k.replace(/_/g, " ")).join(", ")}.`);
}
