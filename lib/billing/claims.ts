/**
 * Claim verification by email domain (SPEC 10.2 step 3). A purchaser who claims an existing basic
 * listing is attached at once when their email domain is the listing's domain (employers.email_domain,
 * derived from the website), or a subdomain of it. Anything else waits for admin approval.
 *
 * Pure: no IO. The webhook planner (lib/billing/webhooks.ts) calls these.
 */

/** Hosts in front of the organization's own domain that say nothing about who owns it. */
const SITE_PREFIX = /^(?:www\d*|careers|jobs|join|apply|work)\./;

/**
 * Free and consumer mailbox providers. An address there proves nothing about an employer, so it
 * never verifies a claim, and it is never stored as a new employer's email_domain.
 */
export const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "aol.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "zoho.com",
  "yandex.com",
  "fastmail.com",
  "hey.com",
  "att.net",
  "sbcglobal.net",
  "pacbell.net",
  "comcast.net",
  "verizon.net",
  "cox.net",
  "charter.net",
  "spectrum.net",
  "earthlink.net",
  "frontier.com",
]);

/**
 * Domains a listing's website can sit on without the organization owning the domain (social pages,
 * site builders, link pages). A matching address there does not prove the claim.
 */
export const SHARED_SITE_DOMAINS: ReadonlySet<string> = new Set([
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "yelp.com",
  "google.com",
  "sites.google.com",
  "business.site",
  "wixsite.com",
  "squarespace.com",
  "godaddysites.com",
  "weebly.com",
  "wordpress.com",
  "blogspot.com",
  "linktr.ee",
  "github.io",
  "vercel.app",
  "netlify.app",
]);

const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A bare, lowercase domain from a domain, URL or address, or null when it is not one. */
export function normalizeDomain(value: string | null | undefined): string | null {
  if (!value) return null;
  let host = value.trim().toLowerCase();
  if (!host) return null;
  if (host.includes("@")) host = host.slice(host.lastIndexOf("@") + 1);
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(host)) {
    try {
      host = new URL(host).hostname;
    } catch {
      return null;
    }
  }
  host = host.split(/[/?#:]/)[0] ?? "";
  host = host.replace(/\.$/, "");
  while (SITE_PREFIX.test(host) && host.split(".").length > 2) host = host.replace(SITE_PREFIX, "");
  return DOMAIN.test(host) ? host : null;
}

/** The domain of an email address, lowercased, or null when the address is malformed. */
export function emailDomain(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at <= 0 || at === trimmed.length - 1) return null;
  const domain = trimmed.slice(at + 1);
  return DOMAIN.test(domain) ? domain : null;
}

export function isFreeMailDomain(domain: string | null | undefined): boolean {
  const d = normalizeDomain(domain);
  return d !== null && FREE_MAIL_DOMAINS.has(d);
}

function isSharedSite(domain: string): boolean {
  for (const shared of SHARED_SITE_DOMAINS) {
    if (domain === shared || domain.endsWith(`.${shared}`)) return true;
  }
  return false;
}

export type ClaimDomainResult =
  | { match: true; emailDomain: string; employerDomain: string }
  | {
      match: false;
      emailDomain: string | null;
      employerDomain: string | null;
      reason: "no_email_domain" | "no_employer_domain" | "free_mail" | "shared_site" | "different_domain";
    };

/**
 * Does this purchaser's address prove they work for the listing? True when the address's domain is
 * the listing's domain or a subdomain of it (jane@haascnc.com or jane@mail.haascnc.com for
 * haascnc.com). Free mail and shared site domains never match.
 */
export function checkClaimDomain(email: string | null | undefined, employerDomain: string | null | undefined): ClaimDomainResult {
  const fromEmail = emailDomain(email);
  const listing = normalizeDomain(employerDomain);
  if (!fromEmail) return { match: false, emailDomain: null, employerDomain: listing, reason: "no_email_domain" };
  if (!listing) return { match: false, emailDomain: fromEmail, employerDomain: null, reason: "no_employer_domain" };
  if (FREE_MAIL_DOMAINS.has(fromEmail) || FREE_MAIL_DOMAINS.has(listing)) {
    return { match: false, emailDomain: fromEmail, employerDomain: listing, reason: "free_mail" };
  }
  if (isSharedSite(listing)) return { match: false, emailDomain: fromEmail, employerDomain: listing, reason: "shared_site" };
  if (fromEmail === listing || fromEmail.endsWith(`.${listing}`)) {
    return { match: true, emailDomain: fromEmail, employerDomain: listing };
  }
  return { match: false, emailDomain: fromEmail, employerDomain: listing, reason: "different_domain" };
}

export function emailDomainMatches(email: string | null | undefined, employerDomain: string | null | undefined): boolean {
  return checkClaimDomain(email, employerDomain).match;
}

/**
 * The email_domain to store for a brand-new employer created at checkout: the purchaser's domain,
 * unless it is a free mail or shared domain (then null, and a later claim goes to admin).
 */
export function employerDomainFromPurchaser(email: string | null | undefined): string | null {
  const domain = emailDomain(email);
  if (!domain || FREE_MAIL_DOMAINS.has(domain) || isSharedSite(domain)) return null;
  return domain;
}
