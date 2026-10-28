import type { EmailMessage } from "@/lib/email/send";
import { absoluteUrl } from "@/lib/seo/metadata";

/**
 * To the employer's owners when an admin hides their post (SPEC 10.3 "Admin can hide any post").
 * Plain text, sentence case, no exclamation points. It names the rules, not a reason we did not
 * write down: the admin's judgment stays in the audit trail.
 * [CONFIRM: should the email include the admin's reason, and which address employers reply to
 * (EMAIL_FROM, SPEC 15 item 5)?]
 */
export function postHiddenByAdminEmail({ to, employerName, title }: { to: string[]; employerName: string; title: string }): EmailMessage {
  return {
    to,
    subject: "Your VC Careers post is hidden",
    text: [
      `We reviewed ${employerName}'s post "${title}" and hid it. It no longer shows in the VC Careers news feed or on your profile.`,
      "",
      "Posts must follow the Employer terms, which do not allow discriminatory language, multi-level marketing or ads for unpaid internships.",
      `Read the Employer terms: ${absoluteUrl("/employer-terms")}`,
      "",
      "The post stays in your dashboard, marked Hidden after review. If you think we got this wrong, reply to this email and tell us why.",
    ].join("\n"),
  };
}
