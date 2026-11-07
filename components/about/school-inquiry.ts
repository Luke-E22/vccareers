import { z } from "zod";
import { SCHOOL_INQUIRY_HONEYPOT, SCHOOL_INQUIRY_MAX, type SchoolInquiryField } from "./school-inquiry-shared";

/**
 * Validation and the admin notice for the school inquiry form (/about/schools, SPEC 12). Used by
 * app/about/schools/actions.ts. Pure: no database, no email, no logging.
 */

const ERRORS: Record<SchoolInquiryField, { missing?: string; long: string; invalid?: string }> = {
  name: { missing: "Enter your name.", long: `Keep your name under ${SCHOOL_INQUIRY_MAX.name} characters.` },
  organization: {
    missing: "Enter your school, district or organization.",
    long: `Keep this under ${SCHOOL_INQUIRY_MAX.organization} characters.`,
  },
  role: { long: `Keep your role under ${SCHOOL_INQUIRY_MAX.role} characters.` },
  email: {
    missing: "Enter an email address like name@example.com.",
    invalid: "Enter an email address like name@example.com.",
    long: "Enter an email address like name@example.com.",
  },
  message: {
    missing: "Tell us a little about your school or what you need.",
    long: `Keep your message under ${SCHOOL_INQUIRY_MAX.message.toLocaleString("en-US")} characters.`,
  },
};

/** Trims, folds runs of spaces and tabs, and drops control characters (newlines stay in `message`). */
function clean(value: unknown, { multiline = false } = {}): string {
  if (typeof value !== "string") return "";
  const noControl = value.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, " ");
  return multiline
    ? noControl.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim()
    : noControl.replace(/\s+/g, " ").trim();
}

function required(field: SchoolInquiryField) {
  return z
    .string()
    .min(1, ERRORS[field].missing)
    .max(SCHOOL_INQUIRY_MAX[field], ERRORS[field].long);
}

export const schoolInquirySchema = z.object({
  name: required("name"),
  organization: required("organization"),
  role: z
    .string()
    .max(SCHOOL_INQUIRY_MAX.role, ERRORS.role.long)
    .transform((v) => (v === "" ? null : v)),
  email: required("email")
    .pipe(z.email(ERRORS.email.invalid))
    .transform((v) => v.toLowerCase()),
  message: required("message"),
});

/** A valid inquiry, shaped like a school_inquiries insert. */
export type SchoolInquiry = z.output<typeof schoolInquirySchema>;

export type SchoolInquiryParse =
  | { ok: true; data: SchoolInquiry }
  | { ok: false; fieldErrors: Partial<Record<SchoolInquiryField, string>> };

type FormLike = Pick<FormData, "get">;

/** Validates the submitted form. Every field error says what to do next. */
export function parseSchoolInquiry(form: FormLike): SchoolInquiryParse {
  const input = {
    name: clean(form.get("name")),
    organization: clean(form.get("organization")),
    role: clean(form.get("role")),
    email: clean(form.get("email")),
    message: clean(form.get("message"), { multiline: true }),
  };
  const parsed = schoolInquirySchema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fieldErrors: Partial<Record<SchoolInquiryField, string>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as SchoolInquiryField | undefined;
    if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  return { ok: false, fieldErrors };
}

/** True when the hidden honeypot field has any value. */
export function isHoneypotFilled(form: FormLike): boolean {
  const value = form.get(SCHOOL_INQUIRY_HONEYPOT);
  return typeof value === "string" ? value.trim() !== "" : value !== null;
}

/** The admin notice for a new inquiry (plain text). Goes to ADMIN_NOTIFY_EMAIL only. */
export function schoolInquiryNotice(inquiry: SchoolInquiry): { subject: string; text: string } {
  const subject = `School inquiry: ${inquiry.organization}`.slice(0, 150);
  const text = [
    "Someone asked about bringing VC Careers to their school (venturacountycareers.com/about/schools).",
    "",
    `Name: ${inquiry.name}`,
    `School or organization: ${inquiry.organization}`,
    `Role: ${inquiry.role ?? "(not given)"}`,
    `Email: ${inquiry.email}`,
    "",
    "Message:",
    inquiry.message,
    "",
    "Saved in school_inquiries. Reply to the email above.",
  ].join("\n");
  return { subject, text };
}
