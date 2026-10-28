"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardNoteKey, withNote } from "@/components/admin/ops/notes";
import type { SchoolCodeFormField, SchoolCodeFormState } from "@/components/admin/ops/form-state";
import { adminForWrite } from "@/lib/auth/session";
import { campusPath, createSchoolCode, normalizeCodeParam, parseSchoolCodeForm, setSchoolCodeActive } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";

/**
 * School code Server Actions (SPEC 10.5 "School codes (create, deactivate)"). Each starts with
 * adminForWrite (ADMIN_EMAILS re-checked; demo mode refuses), validates with zod, and writes
 * through the admin_* functions with the service role, which record the admin_audit row.
 */

const PATH = "/admin/schools";
const FIELDS: SchoolCodeFormField[] = ["code", "schoolName", "district", "contactName", "contactEmail"];

function echo(formData: FormData): SchoolCodeFormState["values"] {
  const values: SchoolCodeFormState["values"] = {};
  for (const key of [...FIELDS, "active"] as const) {
    const v = formData.get(key);
    if (typeof v === "string") values[key] = v.slice(0, 300);
  }
  return values;
}

export async function createSchoolCodeAction(prev: SchoolCodeFormState, formData: FormData): Promise<SchoolCodeFormState> {
  const values = echo(formData);
  const error = (message: string, fieldErrors: SchoolCodeFormState["fieldErrors"] = {}): SchoolCodeFormState => ({
    status: "error",
    message,
    fieldErrors,
    values,
    created: null,
    version: prev.version,
  });

  const guard = await adminForWrite();
  if (!guard.ok) return error(guard.error);

  const parsed = parseSchoolCodeForm(formData);
  if (!parsed.ok) {
    const { active: _active, ...fieldErrors } = parsed.fieldErrors;
    return error("Check the fields marked below, then try again.", fieldErrors);
  }

  const result = await createSchoolCode(opsServiceDb(guard.admin), parsed.data, guard.admin);
  if (!result.ok) {
    if (result.field === "code") return error("Check the fields marked below, then try again.", { code: result.error });
    return error(result.error);
  }
  revalidatePath(PATH);
  return {
    status: "success",
    message: `The code ${parsed.data.code} is ${parsed.data.active ? "live" : "saved, inactive for now"}. Its campus link is ${campusPath(parsed.data.code)}.`,
    fieldErrors: {},
    values: {},
    created: parsed.data.code,
    version: prev.version + 1,
  };
}

/** Deactivate or Reactivate from the codes table. Redirects back with a note. */
export async function setSchoolCodeActiveAction(formData: FormData): Promise<void> {
  const guard = await adminForWrite();
  if (!guard.ok) redirect(withNote(PATH, guardNoteKey(guard.error)));
  const code = normalizeCodeParam(formData.get("code"));
  const active = formData.get("active") === "true";
  const result = code ? await setSchoolCodeActive(opsServiceDb(guard.admin), code, active, guard.admin) : null;
  if (!result) redirect(withNote(PATH, "not_found"));
  if (!result.ok) redirect(withNote(PATH, result.code));
  revalidatePath(PATH);
  redirect(withNote(PATH, active ? "reactivated" : "deactivated"));
}
