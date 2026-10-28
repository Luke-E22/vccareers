/**
 * The one-line notes the operations admin pages show after a row action redirects back
 * (`?note=<key>`). Fixed sentences only: a page never prints text taken from its URL.
 */
import { DEMO_WRITE_ERROR } from "@/lib/auth/config";

export type OpsNoteTone = "success" | "error" | "info";
export interface OpsNote {
  tone: OpsNoteTone;
  text: string;
}

/** Notes every operations page understands. */
export const COMMON_NOTES = {
  demo: { tone: "info", text: DEMO_WRITE_ERROR },
  "signed-out": { tone: "error", text: "Your admin session has ended. Sign in again, then try once more." },
  no_database: { tone: "info", text: "No database is connected, so nothing can be saved here. Connect Supabase to make changes." },
  not_found: { tone: "error", text: "We could not find that item. It may have been deleted. Reload the page to see the current list." },
  conflict: { tone: "error", text: "That item changed or was already reviewed. Reload the page to see the current list." },
  invalid: { tone: "error", text: "That action does not apply to this item." },
  failed: { tone: "error", text: "That did not save. Try again in a minute." },
  taken: { tone: "error", text: "That code is already in use. Choose another." },
} as const satisfies Record<string, OpsNote>;

export type CommonNoteKey = keyof typeof COMMON_NOTES;

/** The note for `?note=`, from the page's own notes first, then the common ones. Unknown keys show nothing. */
export function opsNote(value: string | string[] | undefined, pageNotes: Record<string, OpsNote> = {}): OpsNote | null {
  const key = Array.isArray(value) ? value[0] : value;
  if (!key) return null;
  if (Object.hasOwn(pageNotes, key)) return pageNotes[key]!;
  if (Object.hasOwn(COMMON_NOTES, key)) return COMMON_NOTES[key as CommonNoteKey];
  return null;
}

/** The ?note= key for a refused write: DEMO_WRITE_ERROR means demo, anything else signed out. */
export function guardNoteKey(error: string): CommonNoteKey {
  return error === DEMO_WRITE_ERROR ? "demo" : "signed-out";
}

/** A path with `note` set (and any other params kept), for redirects back to the page. */
export function withNote(path: string, note: string, keep: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(keep)) if (v) params.set(k, v);
  params.set("note", note);
  return `${path}?${params.toString()}`;
}
