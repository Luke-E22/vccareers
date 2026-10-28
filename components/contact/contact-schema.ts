import { z } from "zod";
import {
  CONTACT_TOPIC_VALUES,
  EMAIL_MAX,
  MESSAGE_MAX,
  NAME_MAX,
  ORGANIZATION_MAX,
  PRIVACY_REQUEST_VALUES,
  privacyRequestLabel,
  topicLabel,
  type ContactField,
  type ContactTopic,
  type ContactValues,
  type PrivacyRequest,
} from "./contact-shared";

/**
 * Validation and message formatting for the contact form. Pure: runs in the Server Action
 * (app/contact/actions.ts) and in unit tests. Error messages say what to do next.
 *
 * contact_messages has no topic column, so the topic (and, for a privacy request, what it asks
 * for) is the first lines of the stored message. A column would need lib/data/database.types.ts
 * to change with it (supabase/tests/database-types.test.ts keeps the two exact).
 */

export const CONTACT_ERRORS = {
  name: "Enter your name.",
  nameLong: `Use ${NAME_MAX} characters or fewer for your name.`,
  email: "Enter an email address like name@example.com.",
  topic: "Choose what your message is about.",
  privacyRequest: "Choose what you want us to do with your information.",
  organization: `Use ${ORGANIZATION_MAX} characters or fewer for the organization.`,
  message: "Write your message.",
  messageLong: `Keep your message under ${MESSAGE_MAX.toLocaleString("en-US")} characters.`,
} as const;

/** Control characters other than tab and line feed. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** One-line text: control characters out, runs of space and line breaks collapsed. */
export function oneLine(value: string): string {
  return value.replace(CONTROL, "").replace(/\s+/g, " ").trim();
}

/** Multi-line text: CRLF to LF, control characters out, trimmed. */
export function multiLine(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();
}

const schema = z.object({
  name: z.string().transform(oneLine).pipe(z.string().min(1, CONTACT_ERRORS.name).max(NAME_MAX, CONTACT_ERRORS.nameLong)),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(EMAIL_MAX, { message: CONTACT_ERRORS.email })
    .pipe(z.email({ message: CONTACT_ERRORS.email })),
  topic: z.enum(CONTACT_TOPIC_VALUES, { message: CONTACT_ERRORS.topic }),
  privacyRequest: z.union([z.enum(PRIVACY_REQUEST_VALUES), z.literal("")], { message: CONTACT_ERRORS.privacyRequest }),
  organization: z.string().transform(oneLine).pipe(z.string().max(ORGANIZATION_MAX, CONTACT_ERRORS.organization)),
  message: z
    .string()
    .transform(multiLine)
    .pipe(z.string().min(1, CONTACT_ERRORS.message).max(MESSAGE_MAX, CONTACT_ERRORS.messageLong)),
});

/** A message ready for contact_messages and the admin notice. */
export interface ContactMessage {
  name: string;
  email: string;
  topic: ContactTopic;
  /** Set only for the privacy topic. */
  privacyRequest: PrivacyRequest | null;
  organization: string | null;
  message: string;
}

export type ContactValidation =
  | { ok: true; data: ContactMessage }
  | { ok: false; fieldErrors: Partial<Record<ContactField, string>> };

/** The six fields as strings, from a submitted form. A missing field is an empty string. */
export function contactValuesFrom(formData: FormData): ContactValues {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    email: text("email"),
    topic: text("topic"),
    privacyRequest: text("privacyRequest"),
    organization: text("organization"),
    message: text("message"),
  };
}

/**
 * Checks the fields and returns the first problem with each one. A privacy request must say what
 * it asks for; any other topic ignores that field.
 */
export function validateContactForm(values: ContactValues): ContactValidation {
  const isPrivacy = values.topic === "privacy";
  const parsed = schema.safeParse({ ...values, privacyRequest: isPrivacy ? values.privacyRequest : "" });
  const fieldErrors: Partial<Record<ContactField, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ContactField | undefined;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
  }
  // Checked here rather than in a zod refinement, so it reports alongside the other field errors.
  if (isPrivacy && !fieldErrors.privacyRequest && values.privacyRequest === "") {
    fieldErrors.privacyRequest = CONTACT_ERRORS.privacyRequest;
  }
  if (!parsed.success || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const data = parsed.data;
  return {
    ok: true,
    data: {
      name: data.name,
      email: data.email,
      topic: data.topic,
      privacyRequest: data.topic === "privacy" && data.privacyRequest !== "" ? data.privacyRequest : null,
      organization: data.organization === "" ? null : data.organization,
      message: data.message,
    },
  };
}

/** contact_messages.message: the topic line (and the request line), a blank line, then the message. */
export function formatStoredMessage(message: Pick<ContactMessage, "topic" | "privacyRequest" | "message">): string {
  const lines = [`Topic: ${topicLabel(message.topic)}`];
  if (message.privacyRequest) lines.push(`Request: ${privacyRequestLabel(message.privacyRequest)}`);
  return `${lines.join("\n")}\n\n${message.message}`;
}

/**
 * The notice to ADMIN_NOTIFY_EMAIL. The subject names the topic only; the sender's details are
 * in the body, and replies go to the sender (reply-to).
 */
export function contactAdminEmail(message: ContactMessage): { subject: string; text: string } {
  const subject = message.topic === "privacy" ? "Contact form: privacy request" : `Contact form: ${topicLabel(message.topic)}`;
  const text = [
    "A new message came in through the VC Careers contact form.",
    "",
    `Topic: ${topicLabel(message.topic)}`,
    ...(message.privacyRequest ? [`Request: ${privacyRequestLabel(message.privacyRequest)}`] : []),
    `Name: ${message.name}`,
    `Email: ${message.email}`,
    `Organization: ${message.organization ?? "not given"}`,
    "",
    "Message:",
    message.message,
    "",
    // [CONFIRM: how privacy requests are verified and the deadline for answering them (attorney review)]
    ...(message.topic === "privacy"
      ? ["This is a privacy request. Answer it from the address on file and keep a note of what you did.", ""]
      : []),
    "Reply to this email to answer them. The message is also in admin under Inquiries.",
  ].join("\n");
  return { subject, text };
}
