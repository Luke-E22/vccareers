/**
 * What every admin Server Action returns to its form (useActionState). Kept out of the
 * "use server" files, which may export only async functions. Client-safe.
 */
export interface AdminFormState<F extends string = string> {
  status: "idle" | "success" | "error";
  /** One sentence for the whole form: what happened, or what to do next. */
  message: string | null;
  fieldErrors: Partial<Record<F, string>>;
}

export function idleAdminState<F extends string = string>(): AdminFormState<F> {
  return { status: "idle", message: null, fieldErrors: {} };
}

export function adminError<F extends string = string>(message: string, fieldErrors: Partial<Record<F, string>> = {}): AdminFormState<F> {
  return { status: "error", message, fieldErrors };
}

export function adminSuccess<F extends string = string>(message: string): AdminFormState<F> {
  return { status: "success", message, fieldErrors: {} };
}

/** The message when a write fails for a reason the admin cannot fix from the form. */
export const ADMIN_WRITE_FAILED = "That did not save. Try again, and if it fails twice, check the server log.";
