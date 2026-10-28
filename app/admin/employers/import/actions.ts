"use server";

import { revalidatePath } from "next/cache";
import { ADMIN_WRITE_FAILED, adminError, adminSuccess, type AdminFormState } from "@/lib/admin/form-state";
import { MAX_IMPORT_BYTES, applySweepImport, parseSweepUpload, previewSweepImport, summarizeReport } from "@/lib/admin/import";
import { idleImportState, type ImportPreviewState } from "@/lib/admin/import-state";
import { NOT_ADMIN_WRITE_ERROR, adminForWrite, getAdminUser } from "@/lib/auth/session";
import { adminImportExecutor, recordAdminAudit } from "@/lib/data/admin-employers";

type Upload = { ok: true; text: string | null; name: string | null } | { ok: false; error: string };

async function readUpload(value: FormDataEntryValue | null, label: string, required: boolean): Promise<Upload> {
  if (!(value instanceof File) || value.size === 0) {
    return required ? { ok: false, error: `Choose the ${label} to upload.` } : { ok: true, text: null, name: null };
  }
  if (!/\.csv$/i.test(value.name)) return { ok: false, error: `The ${label} must be a .csv file.` };
  if (value.size > MAX_IMPORT_BYTES) return { ok: false, error: `The ${label} is over 900 KB. Split it into smaller files.` };
  return { ok: true, text: await value.text(), name: value.name };
}

function errorState(message: string): ImportPreviewState {
  return { ...idleImportState(), status: "error", message };
}

/**
 * Step 1: validate the upload with the seed schema and run the importer with writes only recorded
 * (lib/admin/import.ts). A read, so it also runs in demo mode (against the seed files).
 */
export async function previewImportAction(_prev: ImportPreviewState, formData: FormData): Promise<ImportPreviewState> {
  const admin = await getAdminUser();
  if (!admin) return errorState(NOT_ADMIN_WRITE_ERROR);
  const employers = await readUpload(formData.get("employers_file"), "employers CSV", true);
  if (!employers.ok) return errorState(employers.error);
  const links = await readUpload(formData.get("links_file"), "career type links CSV", false);
  if (!links.ok) return errorState(links.error);

  try {
    const parsed = parseSweepUpload({ employersCsv: employers.text ?? "", linksCsv: links.text });
    const preview = await previewSweepImport(parsed, adminImportExecutor(admin));
    const message = preview.canApply
      ? "Here is what the import would do. Nothing is saved until you apply it."
      : "This file cannot be imported. Fix the errors below and upload it again.";
    return {
      status: preview.canApply ? "success" : "error",
      message,
      preview,
      employersCsv: employers.text,
      linksCsv: links.text,
      fileNames: { employers: employers.name, links: links.name },
    };
  } catch (err) {
    console.error(`[admin] import preview failed: ${err instanceof Error ? err.message : String(err)}`);
    return errorState(ADMIN_WRITE_FAILED);
  }
}

/** Step 2: run the sweep importer for real on the previewed text, then audit it. */
export async function applyImportAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const employersCsv = formData.get("employers_csv");
  const linksCsv = formData.get("links_csv");
  if (typeof employersCsv !== "string" || !employersCsv.trim()) return adminError("Upload and preview a file first.");
  if (employersCsv.length > MAX_IMPORT_BYTES * 2) return adminError("The file is too large. Split it into smaller files.");

  let started = false;
  try {
    const parsed = parseSweepUpload({ employersCsv, linksCsv: typeof linksCsv === "string" ? linksCsv : null });
    if (parsed.issues.some((i) => i.level === "error" && (i.path === "" || i.path === "line 1"))) {
      return adminError("This file cannot be imported. Upload it again and check the preview.");
    }
    if (parsed.data.rejectedSweepRows.length > 0 && formData.get("skip_rejected") !== "on") {
      return adminError("Some rows were rejected. Fix them, or check Import the valid rows only.");
    }
    started = true;
    const report = await applySweepImport(parsed, adminImportExecutor(guard.admin));
    const summary = summarizeReport(report);
    await recordAdminAudit(guard.admin, {
      action: "employer.import",
      targetTable: "employers",
      targetId: null,
      changes: { ...summary, rejected: parsed.data.rejectedSweepRows.length },
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/directory", "layout");
    revalidatePath("/");
    const e = summary.employers;
    const l = summary.employer_career_types;
    return adminSuccess(
      `Imported. Employers: ${e?.inserted ?? 0} new, ${e?.updated ?? 0} updated, ${e?.unchanged ?? 0} unchanged, ${e?.skipped ?? 0} left alone. Career type links: ${l?.inserted ?? 0} new, ${l?.updated ?? 0} updated.`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[admin] import failed: ${message}`);
    if (started) {
      // Rows written before the error stay saved, so the partial import is audited too.
      await recordAdminAudit(guard.admin, {
        action: "employer.import",
        targetTable: "employers",
        targetId: null,
        changes: { partial: true, error: message.slice(0, 200) },
      });
      revalidatePath("/admin", "layout");
      revalidatePath("/directory", "layout");
      revalidatePath("/");
    }
    return adminError("The import stopped part way. Rows before the error are saved; run the preview again to see what is left.");
  }
}
