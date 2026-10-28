/**
 * Listing emails (SPEC 5 "Email", 10.2). Plain text, sentence case, no exclamation points. Each
 * returns the subject and body; lib/email/send.ts delivers them.
 */
export interface ListingEmailContent {
  subject: string;
  text: string;
}

export interface NewListingPublishedInput {
  employerName: string;
  employerSlug: string;
  /** The signed-in owner who published it. */
  ownerEmail: string;
  /** Absolute URL of the public profile. */
  profileUrl: string;
}

/**
 * To the admin (notifyAdmin) when a member publishes a listing for the first time from onboarding.
 * New listings go live at once; this asks a person to look, so a made-up or look-alike employer is
 * caught quickly. [CONFIRM: should new listings wait for admin review before they publish?]
 * [CONFIRM: notification address for claims and new listings (SPEC 15 item 5)]
 */
export function newListingPublishedAdminEmail({ employerName, employerSlug, ownerEmail, profileUrl }: NewListingPublishedInput): ListingEmailContent {
  return {
    subject: `New listing published: ${employerName}`,
    text: [
      `A member published the listing for ${employerName} (${employerSlug}). It is now in the directory.`,
      "",
      `Published by: ${ownerEmail}`,
      `Profile: ${profileUrl}`,
      "",
      "Check that the organization is real and that the name, website and logo belong to it. To take it down, set the listing to hidden in admin.",
    ].join("\n"),
  };
}
