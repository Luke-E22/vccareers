/** Form state for /admin/employers/import (client-safe: types only from lib/admin/import). */
import type { ImportPreview } from "./import";

export interface ImportPreviewState {
  status: "idle" | "error" | "success";
  message: string | null;
  preview: ImportPreview | null;
  /** The validated upload, sent back with Apply so the import runs on exactly what was previewed. */
  employersCsv: string | null;
  linksCsv: string | null;
  fileNames: { employers: string | null; links: string | null };
}

export function idleImportState(): ImportPreviewState {
  return { status: "idle", message: null, preview: null, employersCsv: null, linksCsv: null, fileNames: { employers: null, links: null } };
}
