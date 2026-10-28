/**
 * Shared shapes for the dashboard's Server Action forms (useActionState). Kept out of the
 * "use server" files, which may export only async functions.
 */

/** The one message every write returns in demo mode (the AUTH contract wording, lib/auth/config). */
export { DEMO_WRITE_ERROR as DEMO_WRITE_MESSAGE } from "@/lib/auth/config";

/**
 * The note at the top of a demo form page. Worded differently from DEMO_WRITE_MESSAGE, which the
 * form shows after a save, so the page does not say the same sentence twice.
 */
export const DEMO_PREVIEW_NOTE = "This is a demo with no account system. You can fill in the form and check it, but nothing you save is kept.";

export type FieldErrorMap<F extends string> = Partial<Record<F, string>>;

export interface FormState<F extends string = string> {
  status: "idle" | "error" | "success";
  /** A sentence for the whole form, shown above the fields (errors in danger, success in success). */
  message: string | null;
  fieldErrors: FieldErrorMap<F>;
  /**
   * What was submitted, echoed back on an error so the form shows it again even when it was sent
   * before the page hydrated (progressive enhancement re-renders the page from this state).
   */
  values?: Record<string, string | string[]>;
}

export function idleState<F extends string = string>(): FormState<F> {
  return { status: "idle", message: null, fieldErrors: {} };
}

export function errorState<F extends string>(
  message: string,
  fieldErrors: FieldErrorMap<F> = {},
  values?: Record<string, string | string[]>,
): FormState<F> {
  return values ? { status: "error", message, fieldErrors, values } : { status: "error", message, fieldErrors };
}

/** A submitted string value, or the fallback. */
export function submittedString(values: FormState["values"], key: string, fallback: string): string {
  const v = values?.[key];
  return typeof v === "string" ? v : fallback;
}

/** A submitted list (checkbox group), or the fallback. */
export function submittedList(values: FormState["values"], key: string, fallback: string[]): string[] {
  const v = values?.[key];
  return Array.isArray(v) ? v : fallback;
}

export function successState<F extends string>(message: string): FormState<F> {
  return { status: "success", message, fieldErrors: {} };
}

/** The `?saved=` notes the dashboard shows after a redirect from a form. */
export const SAVED_NOTES = {
  draft: "Your draft is saved.",
  publish: "Your post is published. It shows in the news feed and on your profile.",
  "edit-published": "Your changes are saved. Editing did not use another post.",
  deleted: "The draft is deleted.",
  listing: "Your listing is saved.",
  joined: "You're on the team. You can edit the listing and write posts.",
} as const;

export type SavedNote = keyof typeof SAVED_NOTES;

export function savedNote(value: string | string[] | undefined): string | null {
  const key = Array.isArray(value) ? value[0] : value;
  return key && key in SAVED_NOTES ? SAVED_NOTES[key as SavedNote] : null;
}

/**
 * The `?billing=` notes the dashboard shows after the billing routes send the owner back
 * (app/dashboard/billing/portal and app/dashboard/billing/featured).
 */
export const BILLING_NOTES = {
  demo: { tone: "info", text: "Billing is off in the demo: no account system or Stripe account is connected." },
  "owner-only": { tone: "error", text: "Only the account owner can manage billing. Ask them to make the change." },
  unavailable: { tone: "error", text: "Billing is not available for this membership online. Write to us and we will help." },
  error: { tone: "error", text: "We could not open billing just now. Try again in a minute." },
  "featured-added": {
    tone: "success",
    text: "Featured placement is added to your membership. It shows here as active within a few minutes, once Stripe confirms the payment.",
  },
  "featured-failed": {
    tone: "error",
    text: "We could not add featured placement. Your card may have been declined. Check it under Manage billing, then try again.",
  },
  "featured-already": { tone: "info", text: "Your membership already includes featured placement." },
  "featured-claim-pending": { tone: "info", text: "You can add featured placement once we confirm your listing claim." },
  "featured-tier": { tone: "error", text: "Featured placement is available on Quarterly memberships and up." },
  "featured-inactive": { tone: "error", text: "Featured placement can be added while your membership is active. Check your payment under Manage billing." },
  "featured-no-subscription": { tone: "error", text: "This membership is not billed through Stripe. Write to us to add featured placement." },
  "featured-unavailable": { tone: "error", text: "Featured placement cannot be added online right now. Write to us and we will set it up." },
  "featured-invalid": { tone: "error", text: "Choose how you want featured placement billed, then try again." },
  "featured-busy": { tone: "error", text: "That was several tries in a short time. Wait a few minutes, then try again." },
} as const satisfies Record<string, { tone: "info" | "error" | "success"; text: string }>;

export function billingNote(value: string | string[] | undefined): { tone: "info" | "error" | "success"; text: string } | null {
  const key = Array.isArray(value) ? value[0] : value;
  return key && key in BILLING_NOTES ? BILLING_NOTES[key as keyof typeof BILLING_NOTES] : null;
}
