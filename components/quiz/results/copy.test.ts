import { describe, expect, it } from "vitest";
import { FEATURED_DISCLOSURE, FEATURED_DISCLOSURE_HREF, NO_EMPLOYERS, moreIntro, resultsCopy } from "./copy";
import { isNewsletterAudience } from "@/lib/newsletter-shared";

const STATUSES = ["high_school", "college", "working", "between", null, undefined] as const;

describe("resultsCopy", () => {
  it("has every line for every current status, including none", () => {
    for (const status of STATUSES) {
      const copy = resultsCopy(status);
      for (const line of [copy.intro, copy.employersIntro, copy.shareBody]) {
        expect(line.trim().length, String(status)).toBeGreaterThan(20);
        // UI copy rules: no exclamation points, sentences end with a period, sentence case.
        expect(line).not.toContain("!");
        expect(line.endsWith(".")).toBe(true);
        expect(line.charAt(0)).toBe(line.charAt(0).toUpperCase());
      }
    }
  });

  it("changes with the status", () => {
    expect(resultsCopy("high_school").intro).toContain("high school");
    expect(resultsCopy("college").intro).not.toBe(resultsCopy("high_school").intro);
    expect(resultsCopy("working").shareBody).not.toBe(resultsCopy("high_school").shareBody);
  });

  it("presses a newsletter audience only where the status maps to one", () => {
    expect(resultsCopy("high_school").defaultAudience).toBe("high_school");
    expect(resultsCopy("college").defaultAudience).toBe("college");
    expect(resultsCopy("working").defaultAudience).toBe("early_career");
    expect(resultsCopy("between").defaultAudience).toBeNull();
    expect(resultsCopy(null).defaultAudience).toBeNull();
    for (const status of STATUSES) {
      const audience = resultsCopy(status).defaultAudience;
      if (audience !== null) expect(isNewsletterAudience(audience)).toBe(true);
    }
  });

  it("never names a number, a price or an employer", () => {
    for (const status of STATUSES) {
      const copy = resultsCopy(status);
      expect(`${copy.intro} ${copy.employersIntro} ${copy.shareBody}`).not.toMatch(/\d|\$/);
    }
  });
});

describe("moreIntro", () => {
  it("says other fields only when no industry repeats", () => {
    expect(moreIntro(["healthcare", "trades"], ["technology", "education"])).toMatch(/other fields/);
    expect(moreIntro(["healthcare"], ["healthcare", "education"])).not.toMatch(/other fields/);
    expect(moreIntro(["healthcare"], [])).not.toMatch(/other fields/);
  });
});

describe("fixed lines", () => {
  it("keeps the SPEC 9.2 disclosure word for word and links it to /about/featured", () => {
    expect(FEATURED_DISCLOSURE).toBe(
      "Featured employers pay for placement and appear only when they hire for your top career types.",
    );
    expect(FEATURED_DISCLOSURE_HREF).toBe("/about/featured");
  });

  it("gives the empty employers state a next step", () => {
    expect(NO_EMPLOYERS).toMatch(/Browse the directory/);
  });
});
