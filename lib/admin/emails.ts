/**
 * The emails admin decisions send (SPEC 10.2 step 3): to the owner when a claim is approved, to
 * the requester when it is rejected. Plain text, sentence case, you and we, no exclamation points,
 * no amounts (Stripe sends receipts and refunds). Pure: lib/email/send.ts delivers.
 */
import type { EmailMessage } from "@/lib/email/send";

const SIGN_OFF = ["", "VC Careers", "venturacountycareers.com"];

function lines(...parts: (string | false | null | undefined)[]): string {
  return [...parts.filter((p): p is string => typeof p === "string"), ...SIGN_OFF].join("\n");
}

export function claimApprovedEmail(input: { to: string; employerName: string; signInUrl: string }): EmailMessage {
  return {
    to: input.to,
    subject: `Your ${input.employerName} listing is ready to edit`,
    text: lines(
      `We confirmed your claim of the ${input.employerName} listing on VC Careers.`,
      "",
      "You can now edit the listing, add your logo and the career types you hire for, and your news posts show on the site.",
      "",
      `Sign in with your email address here: ${input.signInUrl}`,
    ),
  };
}

/**
 * `membershipEnded`: we ended the membership bought for the listing. Refunds are decided by hand in
 * Stripe, so the email promises none. [CONFIRM: refund policy for a rejected claim]
 */
export function claimRejectedEmail(input: { to: string; employerName: string; membershipEnded: boolean; replyTo?: string }): EmailMessage {
  return {
    to: input.to,
    subject: `About your claim of the ${input.employerName} listing`,
    text: lines(
      `We could not confirm that you manage the ${input.employerName} listing on VC Careers, so we did not attach it to your account.`,
      input.membershipEnded ? "" : null,
      input.membershipEnded ? "We ended the membership you bought for it. We will write to you separately about the payment." : null,
      "",
      `If you do work for ${input.employerName}, reply to this email from an address at its website's domain, or tell us who can confirm it, and we will look again.`,
    ),
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  };
}
