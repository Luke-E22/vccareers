import { describe, expect, it } from "vitest";
import {
  CONFIRM_TOKEN_TTL_SECONDS,
  EMAIL_ERROR,
  NEWSLETTER_AUDIENCES,
  confirmUrl,
  confirmationEmail,
  isHoneypotFilled,
  isNewsletterAudience,
  newsletterFormSchema,
  signConfirmToken,
  verifyConfirmToken,
} from "./newsletter";

const SECRET = "test-secret-0123456789abcdef";
const ID = "3f2a9c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b";
const NOW = new Date("2026-10-28T12:00:00Z");

describe("newsletterFormSchema", () => {
  it("trims and lowercases the email and keeps a known audience", () => {
    const parsed = newsletterFormSchema.parse({ email: "  Pat.Lee@Example.COM ", audience: "parent_counselor" });
    expect(parsed).toEqual({ email: "pat.lee@example.com", audience: "parent_counselor", source: "quiz_results" });
  });

  it("treats a missing or empty audience as none", () => {
    expect(newsletterFormSchema.parse({ email: "a@b.co" }).audience).toBeNull();
    expect(newsletterFormSchema.parse({ email: "a@b.co", audience: "" }).audience).toBeNull();
  });

  it("rejects an invalid email with the field message", () => {
    for (const email of ["", "not-an-email", "a@b", `${"x".repeat(250)}@example.com`]) {
      const result = newsletterFormSchema.safeParse({ email });
      expect(result.success, email).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(EMAIL_ERROR);
    }
  });

  it("rejects an audience outside the enum and an unknown source", () => {
    expect(newsletterFormSchema.safeParse({ email: "a@b.co", audience: "teacher" }).success).toBe(false);
    expect(newsletterFormSchema.safeParse({ email: "a@b.co", source: "home" }).success).toBe(false);
  });
});

describe("audiences and honeypot", () => {
  it("lists the five audiences in the patterns.md order with sentence-case labels", () => {
    expect(NEWSLETTER_AUDIENCES.map((a) => a.label)).toEqual([
      "High school",
      "College",
      "Early career",
      "Parent or counselor",
      "Employer",
    ]);
    expect(isNewsletterAudience("college")).toBe(true);
    expect(isNewsletterAudience("College")).toBe(false);
  });

  it("flags a filled honeypot only", () => {
    expect(isHoneypotFilled(null)).toBe(false);
    expect(isHoneypotFilled("")).toBe(false);
    expect(isHoneypotFilled("   ")).toBe(false);
    expect(isHoneypotFilled("https://spam.example")).toBe(true);
  });
});

describe("confirmation tokens", () => {
  it("round-trips a subscriber id and reports the expiry", async () => {
    const token = await signConfirmToken(ID, SECRET, { now: NOW });
    const result = await verifyConfirmToken(token, SECRET, { now: NOW });
    expect(result).toEqual({
      ok: true,
      subscriberId: ID,
      expiresAt: new Date(NOW.getTime() + CONFIRM_TOKEN_TTL_SECONDS * 1000),
    });
  });

  it("is URL safe and never contains the email or the raw id", async () => {
    const token = await signConfirmToken(ID, SECRET, { now: NOW });
    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(token).not.toContain(ID);
    expect(token).not.toContain("@");
  });

  it("is deterministic for the same id, secret and time", async () => {
    expect(await signConfirmToken(ID, SECRET, { now: NOW })).toBe(await signConfirmToken(ID, SECRET, { now: NOW }));
  });

  it("expires after the TTL", async () => {
    const token = await signConfirmToken(ID, SECRET, { now: NOW, ttlSeconds: 60 });
    const justBefore = new Date(NOW.getTime() + 59_000);
    const atExpiry = new Date(NOW.getTime() + 60_000);
    expect((await verifyConfirmToken(token, SECRET, { now: justBefore })).ok).toBe(true);
    expect(await verifyConfirmToken(token, SECRET, { now: atExpiry })).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signConfirmToken(ID, "another-secret-0123456789", { now: NOW });
    expect(await verifyConfirmToken(token, SECRET, { now: NOW })).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects a tampered payload or signature", async () => {
    const token = await signConfirmToken(ID, SECRET, { now: NOW });
    const [v, body, sig] = token.split(".") as [string, string, string];
    const forgedBody = btoa(JSON.stringify({ sid: ID, exp: 9_999_999_999 })).replace(/=+$/, "");
    expect((await verifyConfirmToken(`${v}.${forgedBody}.${sig}`, SECRET, { now: NOW })).ok).toBe(false);
    const flipped = sig.startsWith("A") ? `B${sig.slice(1)}` : `A${sig.slice(1)}`;
    expect(await verifyConfirmToken(`${v}.${body}.${flipped}`, SECRET, { now: NOW })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  it("rejects malformed input without throwing", async () => {
    for (const bad of [null, undefined, "", "v1", "v1.a", "v2.a.b", "v1.@@.b", "v1.e30.short", "x".repeat(600)]) {
      expect(await verifyConfirmToken(bad, SECRET, { now: NOW })).toMatchObject({ ok: false });
    }
  });

  it("refuses a short secret and a non-uuid id", async () => {
    await expect(signConfirmToken(ID, "short")).rejects.toThrow(/at least 16/);
    await expect(signConfirmToken("pat@example.com", SECRET)).rejects.toThrow(/uuid/);
  });
});

describe("confirmUrl and confirmationEmail", () => {
  it("builds the confirm link on the site origin with the token as a query parameter", () => {
    expect(confirmUrl("https://venturacountycareers.com", "v1.abc.def")).toBe("https://venturacountycareers.com/newsletter/confirm?token=v1.abc.def");
  });

  it("puts the link in both bodies, escaped in HTML, with no exclamation points", () => {
    const link = "https://venturacountycareers.com/newsletter/confirm?token=v1.a&x=<b>";
    const email = confirmationEmail(link);
    expect(email.subject).toBe("Confirm your VC Careers sign-up");
    expect(email.text).toContain(link);
    expect(email.html).toContain("token=v1.a&amp;x=&lt;b>");
    expect(`${email.subject}${email.text}${email.html}`).not.toContain("!");
  });
});
