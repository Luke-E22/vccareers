/**
 * The contact form's constants and types (SPEC 6 `/contact`, 13.6 "CCPA request route via
 * /contact"). Client-safe: no zod and no server imports, so the form's bundle stays small.
 * contact-schema.ts holds the validation and imports everything from here.
 */

/** What a message is about, in the order the select shows them. */
export const CONTACT_TOPICS = [
  { value: "general", label: "General question" },
  { value: "listing", label: "Correct a listing" },
  { value: "privacy", label: "Privacy request about your data" },
  { value: "schools", label: "Schools and counselors" },
  { value: "employers", label: "Employers and membership" },
  { value: "problem", label: "Report a problem with the site" },
] as const;

export type ContactTopic = (typeof CONTACT_TOPICS)[number]["value"];

export const CONTACT_TOPIC_VALUES = CONTACT_TOPICS.map((t) => t.value) as [ContactTopic, ...ContactTopic[]];

/**
 * What a privacy request asks for (the CCPA rights the privacy page lists).
 * [CONFIRM: attorney review of the rights offered, and whether the CCPA applies to VC Careers at all]
 */
export const PRIVACY_REQUESTS = [
  { value: "access", label: "Tell me what you have about me" },
  { value: "correct", label: "Correct what you have about me" },
  { value: "delete", label: "Delete what you have about me" },
  { value: "opt_out", label: "Do not sell or share my information" },
] as const;

export type PrivacyRequest = (typeof PRIVACY_REQUESTS)[number]["value"];

export const PRIVACY_REQUEST_VALUES = PRIVACY_REQUESTS.map((r) => r.value) as [PrivacyRequest, ...PrivacyRequest[]];

/** Help under the message box, per topic: what to put in it so we can act on the first read. */
export const TOPIC_HELP: Record<ContactTopic, string> = {
  general: "Ask anything about the quiz, the directory or the news feed.",
  listing: "Name the employer or the page, and tell us what is wrong and what it should say.",
  privacy: "Tell us what you want us to do. If it is about saved quiz results, paste the results link.",
  schools: "Name your school or district, and tell us what you would like to do.",
  employers: "Name your organization. For a free public agency or school listing, say which one.",
  problem: "Tell us the page, what you did and what happened.",
};

/** Lengths. Technical defaults, not SPEC numbers. */
export const NAME_MAX = 120;
export const EMAIL_MAX = 254;
export const ORGANIZATION_MAX = 160;
export const MESSAGE_MAX = 5000;

/** The honeypot input's name. People never see or fill it; a value means a bot sent the form. */
export const CONTACT_HONEYPOT = "website";

export type ContactField = "name" | "email" | "topic" | "privacyRequest" | "organization" | "message";

/** What the form sends, as typed. */
export interface ContactValues {
  name: string;
  email: string;
  topic: string;
  privacyRequest: string;
  organization: string;
  message: string;
}

export const EMPTY_CONTACT_VALUES: ContactValues = {
  name: "",
  email: "",
  topic: "",
  privacyRequest: "",
  organization: "",
  message: "",
};

/**
 * What the Server Action returns. An error echoes what was typed back to the same browser so the
 * form keeps it, also without JavaScript. Success echoes nothing about the sender.
 */
export type ContactState =
  | { status: "idle" }
  | {
      status: "success";
      topic: ContactTopic;
      /** True on a preview without Supabase: nothing was stored or sent. */
      preview: boolean;
    }
  | {
      status: "error";
      fieldErrors: Partial<Record<ContactField, string>>;
      formError?: string;
      values: ContactValues;
    };

export const CONTACT_IDLE: ContactState = { status: "idle" };

export function isContactTopic(value: unknown): value is ContactTopic {
  return typeof value === "string" && (CONTACT_TOPIC_VALUES as readonly string[]).includes(value);
}

export function isPrivacyRequest(value: unknown): value is PrivacyRequest {
  return typeof value === "string" && (PRIVACY_REQUEST_VALUES as readonly string[]).includes(value);
}

export function topicLabel(topic: ContactTopic): string {
  return CONTACT_TOPICS.find((t) => t.value === topic)?.label ?? topic;
}

export function privacyRequestLabel(request: PrivacyRequest): string {
  return PRIVACY_REQUESTS.find((r) => r.value === request)?.label ?? request;
}

/** Field ids, so the error summary can link to each field. */
export const CONTACT_FIELD_IDS: Record<ContactField, string> = {
  name: "contact-name",
  email: "contact-email",
  topic: "contact-topic",
  privacyRequest: "contact-privacy-request",
  organization: "contact-organization",
  message: "contact-message",
};

/** The order fields appear in, for the error summary. */
export const CONTACT_FIELD_ORDER: readonly ContactField[] = ["name", "email", "topic", "privacyRequest", "organization", "message"];
