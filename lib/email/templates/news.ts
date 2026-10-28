import type { EmailMessage } from "@/lib/email/send";
import { absoluteUrl } from "@/lib/seo/metadata";

/**
 * News emails (SPEC 5 "Email", 10.3). Plain text, sentence case, no exclamation points. Each
 * returns the subject and body; lib/email/send.ts delivers them.
 */
export interface EmailContent {
  subject: string;
  text: string;
}

export interface HiddenForReviewInput {
  title: string;
  employerName: string;
  slug: string;
  reportedCount: number;
}

/**
 * To the admin (notifyAdmin) when reader reports hide a post. The post stays hidden until an admin
 * reviews it. [CONFIRM: notification address for reports (SPEC 15 item 5)]
 */
export function postHiddenForReviewEmail({ title, employerName, slug, reportedCount }: HiddenForReviewInput): EmailContent {
  return {
    subject: `Post hidden for review: ${title}`,
    text: [
      `A news post reached ${reportedCount} reader reports and is now hidden until someone reviews it.`,
      "",
      `Post: ${title}`,
      `Employer: ${employerName}`,
      `Reports: ${reportedCount}`,
      `Page (hidden from the public until restored): ${absoluteUrl(`/news/${slug}`)}`,
      "",
      `Review it in the admin news queue: ${absoluteUrl("/admin")}`,
      "To restore the post, set its status back to published and its report count to 0.",
    ].join("\n"),
  };
}

export interface PostPublishedInput {
  to: string;
  employerName: string;
  title: string;
  /** Absolute URL of the post page. */
  postUrl: string;
  /** "Monday, November 2", when the next posting period opens; null when unknown. */
  nextOpensOn: string | null;
}

/**
 * To the employer user who published a post ("post published", SPEC 5). The post's words are the
 * employer's and are not repeated beyond the title they wrote. Sent by the composer's Server Action
 * (app/dashboard/posts/actions.ts) when a publish uses the period's post.
 */
export function postPublishedEmail({ to, employerName, title, postUrl, nextOpensOn }: PostPublishedInput): EmailMessage {
  return {
    to,
    subject: "Your post is live on VC Careers",
    text: [
      `${employerName}'s post "${title}" is live in the VC Careers news feed and on your profile.`,
      "",
      `See it: ${postUrl}`,
      "",
      "You can edit it from your dashboard until this posting period ends. Edits do not use another post.",
      ...(nextOpensOn ? ["", `Your next post opens on ${nextOpensOn}.`] : []),
    ].join("\n"),
  };
}
