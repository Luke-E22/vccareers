/**
 * School inquiry form constants and types the browser needs (the form on /about/schools). No zod
 * here: components/about/school-inquiry.ts holds the schema for the Server Action, so the page's
 * client bundle stays small (SPEC 13.3).
 */

export const SCHOOL_INQUIRY_FIELDS = ["name", "organization", "role", "email", "message"] as const;
export type SchoolInquiryField = (typeof SCHOOL_INQUIRY_FIELDS)[number];
export type SchoolInquiryValues = Record<SchoolInquiryField, string>;

/** Longest value each field takes, in characters. */
export const SCHOOL_INQUIRY_MAX: Record<SchoolInquiryField, number> = {
  name: 120,
  organization: 160,
  role: 120,
  email: 254,
  message: 2000,
};

/** The honeypot input's name. People never see or fill it; a value means a bot sent the form. */
export const SCHOOL_INQUIRY_HONEYPOT = "website";

/** What the Server Action returns to the form. Never echoes what was sent. */
export type SchoolInquiryState =
  | { status: "idle" }
  /** preview: seed mode (no database), so nothing was stored or sent, and the visitor is told so. */
  | { status: "success"; preview?: boolean }
  | { status: "error"; fieldErrors: Partial<Record<SchoolInquiryField, string>>; formError?: string };

export const SCHOOL_INQUIRY_IDLE: SchoolInquiryState = { status: "idle" };

export const SCHOOL_INQUIRY_EMPTY: SchoolInquiryValues = { name: "", organization: "", role: "", email: "", message: "" };

export const SCHOOL_INQUIRY_COPY = {
  button: "Bring VC Careers to your school",
  formTitle: "Tell us about your school",
  formIntro: "A few lines is enough. We write back to the email you give us.",
  submit: "Send message",
  pending: "Sending...",
  successTitle: "Thanks. We got your message.",
  successBody: "We read every message and will write back to the email you gave us.",
  previewTitle: "Message checked",
  previewBody: "This preview does not store messages, so nothing was sent. On the live site we would write back to the email you gave us.",
  tryLater: "We couldn't send your message right now. Try again in a few minutes.",
  tooMany: "Too many tries from here. Wait a few minutes and try again.",
} as const;
