/**
 * Newsletter constants and types the browser needs (the form on the results page). No zod and no
 * crypto here: lib/newsletter.ts holds the schema and the confirmation tokens and re-exports all of
 * this, so server code keeps one import. Client code imports this file, which keeps zod out of the
 * results page bundle (SPEC 13.3).
 */

/** subscribers.audience (the `audience` enum), in the order the filter Tags show them. */
export const NEWSLETTER_AUDIENCES = [
  { value: "high_school", label: "High school" },
  { value: "college", label: "College" },
  { value: "early_career", label: "Early career" },
  { value: "parent_counselor", label: "Parent or counselor" },
  { value: "employer", label: "Employer" },
] as const;

export type NewsletterAudience = (typeof NEWSLETTER_AUDIENCES)[number]["value"];

/** The audience values, as a non-empty tuple (z.enum needs one). */
export const NEWSLETTER_AUDIENCE_VALUES = NEWSLETTER_AUDIENCES.map((a) => a.value) as [
  NewsletterAudience,
  ...NewsletterAudience[],
];

/** subscribers.source values this build writes: the results page, and /news before its first post. */
export const NEWSLETTER_SOURCES = ["quiz_results", "news"] as const;
export type NewsletterSource = (typeof NEWSLETTER_SOURCES)[number];

/** The honeypot input's name. People never see or fill it; a value means a bot sent the form. */
export const NEWSLETTER_HONEYPOT = "website";

export const EMAIL_ERROR = "Enter an email address like name@example.com.";

export function isNewsletterAudience(value: unknown): value is NewsletterAudience {
  return typeof value === "string" && (NEWSLETTER_AUDIENCE_VALUES as readonly string[]).includes(value);
}

/** What the server action returns to the form. Never echoes the email. */
export type NewsletterState =
  | { status: "idle" }
  | { status: "success"; audience: NewsletterAudience | null; stored: boolean }
  | { status: "error"; fieldError?: string; formError?: string };

export const NEWSLETTER_IDLE: NewsletterState = { status: "idle" };
