import { describe, expect, it } from "vitest";
import {
  billingProblemAdminEmail,
  claimReviewAdminEmail,
  formatEmailDate,
  lapsedEmail,
  paymentFailedEmail,
  renewalReminderEmail,
  welcomeOwnerEmail,
  type WelcomeClaimState,
} from "./billing";

const all = () => {
  const welcome = (["new", "attached", "pending", "review"] as WelcomeClaimState[]).map((claim) =>
    welcomeOwnerEmail({
      to: "owner@example.com",
      employerName: "Example Co",
      tierName: "Annual",
      signInLink: "https://vccareer.test/auth/callback?token_hash=x&type=magiclink&next=%2Fdashboard",
      signInPageUrl: "https://vccareer.test/sign-in",
      claim,
    }),
  );
  return [
    ...welcome,
    claimReviewAdminEmail({ employerName: "Example Co", employerSlug: "example-co", requestedEmail: "x@gmail.com", employerDomain: "example.com", reason: "domain_mismatch", tierName: "Monthly", adminUrl: "https://vccareer.test/admin/claims" }),
    billingProblemAdminEmail({ title: "a checkout could not be applied", details: ["Line one."] }),
    paymentFailedEmail({ to: ["owner@example.com"], employerName: "Example Co", graceUntil: "2026-11-15T08:00:00Z", dashboardUrl: "https://vccareer.test/dashboard" }),
    renewalReminderEmail({ to: "owner@example.com", employerName: "Example Co", tierName: "Weekly", periodEnd: "2026-11-15T08:00:00Z", ending: false, dashboardUrl: "https://vccareer.test/dashboard" }),
    renewalReminderEmail({ to: "owner@example.com", employerName: "Example Co", tierName: "Weekly", periodEnd: "2026-11-15T08:00:00Z", ending: true, dashboardUrl: "https://vccareer.test/dashboard" }),
    lapsedEmail({ to: "owner@example.com", employerName: "Example Co", joinUrl: "https://vccareer.test/join" }),
  ];
};

describe("billing email copy", () => {
  it("has no exclamation points, no amounts and no emoji", () => {
    for (const message of all()) {
      const text = `${message.subject}\n${message.text}`;
      expect(text, message.subject).not.toMatch(/!/);
      expect(text, message.subject).not.toMatch(/\$\s?\d/);
      expect(text, message.subject).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("uses sentence case subjects and the right article", () => {
    for (const message of all()) {
      const words = message.subject.split(" ").slice(1);
      // Only proper nouns are capitalized after the first word.
      for (const w of words) if (/^[A-Z]/.test(w)) expect(["VC", "Careers", "Example", "Co", "Annual", "Monthly", "Weekly", "November"], message.subject).toContain(w.replace(/[^A-Za-z]/g, ""));
    }
    expect(all()[0]!.text).toContain("with an Annual membership");
  });

  it("formats dates in Pacific time", () => {
    expect(formatEmailDate("2026-11-15T07:30:00Z")).toBe("November 14, 2026");
    expect(formatEmailDate(new Date("2026-11-15T09:00:00Z"))).toBe("November 15, 2026");
  });
});
