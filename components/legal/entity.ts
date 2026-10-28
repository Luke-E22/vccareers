/**
 * Facts about who runs VC Careers, for the legal pages and /contact. Nothing here is typed from
 * memory: every value that is not confirmed is null, and the pages render neutral text instead
 * (the name "VC Careers", no address, no governing law line, no public email).
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */

/** What the pages call the operator in running text. Neutral until the legal entity is confirmed. */
export const OPERATOR_NAME = "VC Careers";

/**
 * The legal entity that operates the site, as it should appear in the terms. Null renders
 * OPERATOR_NAME only.
 * [CONFIRM: legal name and tax line for VC Careers, and the Startup Ventura relationship (SPEC 15 item 4)]
 */
export const LEGAL_ENTITY_NAME: string | null = null;

/**
 * Public contact email shown on /contact and the legal pages. Null shows the contact form only.
 * [CONFIRM: public contact email (SPEC 15 item 5). Do not use the owner's personal address.]
 */
export const PUBLIC_CONTACT_EMAIL: string | null = null;

/**
 * Mailing address for legal notices and privacy requests by mail. Null shows nothing.
 * [CONFIRM: public mailing address]
 */
export const MAILING_ADDRESS: readonly string[] | null = null;

/**
 * The law that governs the Terms and Employer terms, in the words counsel gives. Null leaves the
 * line out.
 * [CONFIRM: governing law and venue for disputes]
 */
export const GOVERNING_LAW: string | null = null;

/** The date each legal page last changed (ISO date). Shown as "Last updated". */
export const PRIVACY_LAST_UPDATED = "2026-10-28";
export const TERMS_LAST_UPDATED = "2026-10-28";
export const EMPLOYER_TERMS_LAST_UPDATED = "2026-10-28";

/** "October 28, 2026" for an ISO date, read as a calendar date (no time zone shift). */
export function formatLegalDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error(`formatLegalDate: expected YYYY-MM-DD, got ${isoDate}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }).format(date);
}

/** The operator as the terms name it: the legal entity when confirmed, otherwise the site name. */
export function operatorLegalName(): string {
  return LEGAL_ENTITY_NAME ?? OPERATOR_NAME;
}
