import { describe, expect, it } from "vitest";
import { checkClaimDomain, emailDomain, emailDomainMatches, employerDomainFromPurchaser, normalizeDomain } from "./claims";

describe("normalizeDomain", () => {
  it("reduces URLs, addresses and hosts to the bare domain", () => {
    expect(normalizeDomain("https://www.example.com/careers?x=1")).toBe("example.com");
    expect(normalizeDomain("WWW.Example.COM.")).toBe("example.com");
    expect(normalizeDomain("careers.example.org")).toBe("example.org");
    expect(normalizeDomain("jane@Example.com")).toBe("example.com");
    expect(normalizeDomain("example.com:443")).toBe("example.com");
  });

  it("keeps a two-label domain whole and rejects junk", () => {
    expect(normalizeDomain("www.com")).toBe("www.com");
    expect(normalizeDomain("localhost")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
    expect(normalizeDomain(null)).toBeNull();
    expect(normalizeDomain("not a domain")).toBeNull();
  });
});

describe("emailDomain", () => {
  it("lowercases and validates", () => {
    expect(emailDomain(" Jane@Mail.Example.com ")).toBe("mail.example.com");
    expect(emailDomain("no-at-sign")).toBeNull();
    expect(emailDomain("@example.com")).toBeNull();
    expect(emailDomain("jane@")).toBeNull();
  });
});

describe("checkClaimDomain", () => {
  it("matches the listing domain and its subdomains", () => {
    expect(emailDomainMatches("jane@example.com", "example.com")).toBe(true);
    expect(emailDomainMatches("jane@mail.example.com", "example.com")).toBe(true);
    expect(emailDomainMatches("jane@example.com", "www.example.com")).toBe(true);
  });

  it("does not match a different domain, a lookalike or a parent domain", () => {
    expect(checkClaimDomain("jane@example.org", "example.com")).toMatchObject({ match: false, reason: "different_domain" });
    expect(emailDomainMatches("jane@notexample.com", "example.com")).toBe(false);
    expect(emailDomainMatches("jane@example.com.evil.test", "example.com")).toBe(false);
    expect(emailDomainMatches("jane@example.com", "shop.example.com")).toBe(false);
  });

  it("never matches free mail or shared site domains", () => {
    expect(checkClaimDomain("owner@gmail.com", "gmail.com")).toMatchObject({ match: false, reason: "free_mail" });
    expect(checkClaimDomain("someone@facebook.com", "facebook.com")).toMatchObject({ match: false, reason: "shared_site" });
    expect(checkClaimDomain("someone@wixsite.com", "example.wixsite.com")).toMatchObject({ match: false, reason: "shared_site" });
  });

  it("reports a missing domain on either side", () => {
    expect(checkClaimDomain("jane@example.com", null)).toMatchObject({ match: false, reason: "no_employer_domain" });
    expect(checkClaimDomain(null, "example.com")).toMatchObject({ match: false, reason: "no_email_domain" });
  });
});

describe("employerDomainFromPurchaser", () => {
  it("keeps an organization domain and drops free mail", () => {
    expect(employerDomainFromPurchaser("jane@example.org")).toBe("example.org");
    expect(employerDomainFromPurchaser("jane@gmail.com")).toBeNull();
    expect(employerDomainFromPurchaser("jane@outlook.com")).toBeNull();
    expect(employerDomainFromPurchaser("bad")).toBeNull();
  });
});
