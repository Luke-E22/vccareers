import { describe, expect, it } from "vitest";
import {
  FEATURED_DISCLOSURE,
  FEATURED_DISCLOSURE_HREF,
  FEATURED_NOTE,
  FEATURED_NOTE_LINK,
  NO_EMPLOYERS,
  RESULTS_ANCHORS,
  RESULTS_LINK_NOTE,
  directoryLinkLabel,
  moreIntro,
  pluralCareer,
  resultsCopy,
  resultsJumpLinks,
} from "./copy";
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

describe("audit fix 3 lines", () => {
  it("explains the featured card under the employers intro, in the approved words (Q10)", () => {
    expect(FEATURED_NOTE).toBe(
      "The first card is a featured employer. Featured employers pay to appear here, and only when they hire for your career types.",
    );
    expect(FEATURED_NOTE_LINK).toBe("How featured results work");
  });

  it("tells the student the results have their own link (Q20)", () => {
    expect(RESULTS_LINK_NOTE).toBe("Your results have their own link. Bookmark this page or tap Share to keep it.");
  });

  it("jumps only to sections that render (Q8)", () => {
    expect(resultsJumpLinks({ publicJobs: true })).toEqual([
      { href: `#${RESULTS_ANCHORS.employers}`, label: "Employers hiring" },
      { href: `#${RESULTS_ANCHORS.publicJobs}`, label: "Public jobs" },
      { href: `#${RESULTS_ANCHORS.share}`, label: "Share or print" },
    ]);
    expect(resultsJumpLinks({ publicJobs: false }).map((l) => l.label)).toEqual(["Employers hiring", "Share or print"]);
  });

  it("names the one career type the directory link filters to (Q21)", () => {
    expect(directoryLinkLabel("Software developer")).toBe("See every employer hiring software developers");
    expect(directoryLinkLabel("CNC machinist")).toBe("See every employer hiring CNC machinists");
    expect(directoryLinkLabel("Truck driver (CDL)")).toBe("See every employer hiring truck drivers (CDL)");
    expect(directoryLinkLabel("Warehouse operations")).toBe("See every employer hiring in warehouse operations");
    expect(directoryLinkLabel(null)).toBe("See all in the directory");
    expect(pluralCareer("Dispatcher")).toBe("dispatchers");
    expect(pluralCareer("Customer support specialist")).toBe("customer support specialists");
  });

  it("follows the copy rules: sentence case, no exclamation points", () => {
    for (const line of [FEATURED_NOTE, FEATURED_NOTE_LINK, RESULTS_LINK_NOTE, ...resultsJumpLinks({ publicJobs: true }).map((l) => l.label)]) {
      expect(line).not.toContain("!");
      expect(line.charAt(0)).toBe(line.charAt(0).toUpperCase());
      // Capitals only at the start of a sentence, plus the Share button's name.
      expect(line.replace(/(^|\. )[A-Z]/g, "").replace(/\bShare\b/g, "")).not.toMatch(/[A-Z]/);
    }
  });
});
