/**
 * The state the create-school-code form shares with its Server Action (useActionState). Kept out
 * of the "use server" file, which may export only async functions.
 */
export type SchoolCodeFormField = "code" | "schoolName" | "district" | "contactName" | "contactEmail";

export interface SchoolCodeFormState {
  status: "idle" | "error" | "success";
  message: string | null;
  fieldErrors: Partial<Record<SchoolCodeFormField, string>>;
  /** What was sent, echoed back on an error so the fields keep it (also without JavaScript). */
  values: Partial<Record<SchoolCodeFormField | "active", string>>;
  /** The code just created, for the success message and its campus link. */
  created: string | null;
  /** Bumped on every success so the form remounts empty. */
  version: number;
}

export const IDLE_SCHOOL_CODE_FORM: SchoolCodeFormState = { status: "idle", message: null, fieldErrors: {}, values: {}, created: null, version: 0 };
