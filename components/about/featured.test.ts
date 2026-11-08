import { describe, expect, it } from "vitest";
import { schoolSessionRule, toFeaturedListItems } from "./featured";
import type { FeaturedPlacement } from "@/lib/data/types";

const titles = new Map([
  ["software-developer", "Software developer"],
  ["recruiter", "Recruiter"],
  ["registered-nurse", "Registered nurse"],
]);

const placement = (p: Partial<FeaturedPlacement> & Pick<FeaturedPlacement, "employerSlug" | "employerName">): FeaturedPlacement => ({
  weight: 1,
  notes: null,
  careerTypeSlugs: [],
  ...p,
});

describe("toFeaturedListItems", () => {
  it("lists each employer once, A to Z, with its profile link and career type titles, and no tag but the label", () => {
    const items = toFeaturedListItems(
      [
        placement({ employerSlug: "zeta-health", employerName: "Zeta Health", careerTypeSlugs: ["registered-nurse"] }),
        placement({ employerSlug: "curri", employerName: "Curri", careerTypeSlugs: ["software-developer", "recruiter"], notes: "Founding partner" }),
        placement({ employerSlug: "curri", employerName: "Curri", careerTypeSlugs: ["software-developer"] }),
      ],
      titles,
    );
    expect(items).toEqual([
      { slug: "curri", name: "Curri", href: "/directory/curri", careerTypes: ["Software developer", "Recruiter"] },
      { slug: "zeta-health", name: "Zeta Health", href: "/directory/zeta-health", careerTypes: ["Registered nurse"] },
    ]);
    // Placement notes stay admin text: "Founding partner" is never shown (Luke, 2026-11-07).
    expect(JSON.stringify(items)).not.toContain("Founding partner");
  });

  it("drops career types that are not published, and never shows placement notes", () => {
    const [item] = toFeaturedListItems(
      [placement({ employerSlug: "acme", employerName: "Acme", careerTypeSlugs: ["unpublished-type"], notes: "Internal: billed by invoice" })],
      titles,
    );
    expect(item).toEqual({ slug: "acme", name: "Acme", href: "/directory/acme", careerTypes: [] });
    expect(JSON.stringify(item)).not.toContain("Internal");
  });

  it("is empty when nothing is featured", () => {
    expect(toFeaturedListItems([], titles)).toEqual([]);
  });
});

describe("schoolSessionRule", () => {
  it("describes the rule for each FEATURED_IN_SCHOOL_SESSIONS setting (SPEC 9.5)", () => {
    expect(schoolSessionRule(true)).toMatch(/same rules apply/);
    expect(schoolSessionRule(false)).toMatch(/only when exactly one featured employer fits/);
    for (const on of [true, false]) expect(schoolSessionRule(on)).not.toMatch(/!/);
  });
});
