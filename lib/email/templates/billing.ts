/**
 * Membership and billing emails (SPEC 5 "Email", 10.2). Plain text, short, sentence case, you and
 * we, no exclamation points. No amounts: Stripe sends receipts. Employer names are the employer's
 * own words, used as given.
 *
 * Pure: each function returns the message; lib/email/send.ts delivers it.
 */
import type { EmailMessage } from "@/lib/email/send";

const TIME_ZONE = "America/Los_Angeles";

/** "December 1, 2026" in Pacific time. */
export function formatEmailDate(at: Date | string): string {
  const date = typeof at === "string" ? new Date(at) : at;
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "long", day: "numeric", year: "numeric" }).format(date);
}

const SIGN_OFF = ["", "VC Careers", "venturacountycareers.com"];

/** "an Annual", "a Monthly". */
function withArticle(word: string): string {
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}

function lines(...parts: (string | false | null | undefined)[]): string {
  return [...parts.filter((p): p is string => typeof p === "string"), ...SIGN_OFF].join("\n");
}

export type WelcomeClaimState = "new" | "attached" | "pending" | "review";

/**
 * To the purchaser after checkout: the one-time link to the welcome page, where they set up and
 * publish the listing (SPEC 10.2 step 4). `claim` says what happened to the listing: a new
 * listing, a claim attached at once, a claim waiting on our check, or a purchase we review by hand
 * (the listing already has a member, is on hold, or has another claim waiting). A hand review gets
 * no sign-in link: there is nothing to sign in to until we decide.
 */
export function welcomeOwnerEmail(input: {
  to: string;
  employerName: string;
  tierName: string;
  signInLink: string;
  signInPageUrl: string;
  claim: WelcomeClaimState;
}): EmailMessage {
  const { employerName, tierName } = input;
  const listingLine =
    input.claim === "new"
      ? `We made a listing for ${employerName}. It stays hidden until you finish it and select Publish listing on the welcome page.`
      : input.claim === "attached"
        ? `The ${employerName} listing is now yours to edit.`
        : input.claim === "pending"
          ? `Your email address is not at the ${employerName} website's domain, so we confirm the claim by hand. That takes up to one business day. You can sign in and draft news now. You can change the listing, and your news shows, once we confirm.`
          : `We review this purchase of the ${employerName} listing by hand, because the listing already has an account or is on hold. We write to you within one business day.`;
  if (input.claim === "review") {
    return {
      to: input.to,
      subject: `Your VC Careers ${tierName} membership`,
      text: lines(
        `Thanks for joining VC Careers with ${withArticle(tierName)} membership.`,
        "",
        listingLine,
        "",
        `Once we confirm, sign in at ${input.signInPageUrl} with this email address.`,
        "",
        "Stripe sends your receipt separately.",
      ),
    };
  }
  return {
    to: input.to,
    subject: `Your VC Careers ${tierName} membership`,
    text: lines(
      `Thanks for joining VC Careers with ${withArticle(tierName)} membership.`,
      "",
      listingLine,
      "",
      "Sign in and set up your listing with this link. It works once and expires soon:",
      input.signInLink,
      "",
      `If it has expired, request a new one at ${input.signInPageUrl} with this email address.`,
      "",
      "Stripe sends your receipt separately.",
    ),
  };
}

export type AdminClaimReason = "domain_mismatch" | "listing_has_member" | "listing_hidden" | "claim_already_pending";

/** To ADMIN_NOTIFY_EMAIL when a claim needs approval (SPEC 10.2 step 3, 10.5 claim-pending queue). */
export function claimReviewAdminEmail(input: {
  employerName: string;
  employerSlug: string;
  requestedEmail: string;
  employerDomain: string | null;
  reason: AdminClaimReason;
  tierName: string;
  adminUrl: string;
}): { subject: string; text: string } {
  const why =
    input.reason === "domain_mismatch"
      ? `The purchaser's email domain does not match the listing's domain (${input.employerDomain ?? "none on file"}).`
      : input.reason === "listing_has_member"
        ? "The listing already has a member. The purchaser was not given access."
        : input.reason === "claim_already_pending"
          ? "Another unverified claim on this listing is already waiting for review. The purchaser was not given access."
          : "The listing is hidden. The purchaser was not given access.";
  return {
    subject: `Claim to review: ${input.employerName}`,
    text: lines(
      `${input.requestedEmail} bought ${withArticle(input.tierName)} membership for ${input.employerName} (${input.employerSlug}).`,
      why,
      "",
      "The membership is active. Approve or reject the claim within one business day:",
      input.adminUrl,
    ),
  };
}

/** To ADMIN_NOTIFY_EMAIL when a webhook could not be applied as expected. */
export function billingProblemAdminEmail(input: { title: string; details: string[] }): { subject: string; text: string } {
  return {
    subject: `Billing needs a look: ${input.title}`,
    text: lines(...input.details),
  };
}

/** To the owners when a renewal payment fails (invoice.payment_failed). */
export function paymentFailedEmail(input: {
  to: string | string[];
  employerName: string;
  graceUntil: Date | string | null;
  dashboardUrl: string;
}): EmailMessage {
  return {
    to: input.to,
    subject: `Payment failed for your VC Careers membership`,
    text: lines(
      `We could not take the payment for the ${input.employerName} membership.`,
      "",
      "Update your card in Manage billing on your dashboard:",
      input.dashboardUrl,
      "",
      input.graceUntil
        ? `Your listing and news stay up until ${formatEmailDate(input.graceUntil)}. After that, the listing shows as a basic listing and your news is hidden until the membership is paid.`
        : "Until the membership is paid, your listing may show as a basic listing and your news may be hidden.",
    ),
  };
}

/** To the owners 14 days before the period ends (SPEC 10.2 step 5). Sent once per period. */
export function renewalReminderEmail(input: {
  to: string | string[];
  employerName: string;
  tierName: string;
  periodEnd: Date | string;
  /** True when the membership is set to end instead of renewing (cancel_at). */
  ending: boolean;
  dashboardUrl: string;
}): EmailMessage {
  const date = formatEmailDate(input.periodEnd);
  return input.ending
    ? {
        to: input.to,
        subject: `Your VC Careers membership ends on ${date}`,
        text: lines(
          `The ${input.tierName} membership for ${input.employerName} ends on ${date}. It is set not to renew.`,
          "",
          "Two weeks after that, the listing shows as a basic listing and your news is hidden.",
          "",
          "To keep it, turn renewal back on in Manage billing on your dashboard:",
          input.dashboardUrl,
        ),
      }
    : {
        to: input.to,
        subject: `Your VC Careers membership renews on ${date}`,
        text: lines(
          `The ${input.tierName} membership for ${input.employerName} renews on ${date}. Stripe charges the card on file.`,
          "",
          "To change your card or cancel, open Manage billing on your dashboard:",
          input.dashboardUrl,
        ),
      };
}

/** To the owners when a membership lapses after its grace period. `joinUrl` renews this listing (/join?employer=). */
export function lapsedEmail(input: { to: string | string[]; employerName: string; joinUrl: string }): EmailMessage {
  return {
    to: input.to,
    subject: `Your VC Careers membership has ended`,
    text: lines(
      `The membership for ${input.employerName} has ended.`,
      "",
      "Your listing now shows as a basic listing, your news is hidden and any featured placement has stopped. Nothing is deleted.",
      "",
      "Join again any time to bring it all back:",
      input.joinUrl,
    ),
  };
}
