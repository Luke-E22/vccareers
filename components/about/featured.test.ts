import { describe, expect, it } from "vitest";
import { schoolSessionRule, slugFromProfileHref, toFeaturedListItems } from "./featured";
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
  it("lists each employer once, A to Z, with its profile link and career type titles", () => {
    const items = toFeaturedListItems(
      [
        placement({ employerSlug: "zeta-health", employerName: "Zeta Health", careerTypeSlugs: ["registered-nurse"] }),
        placement({ employerSlug: "curri", employerName: "Curri", careerTypeSlugs: ["software-developer", "recruiter"], notes: "Founding partner" }),
        placement({ employerSlug: "curri", employerName: "Curri", careerTypeSlugs: ["software-developer"] }),
      ],
      titles,
      "curri",
    );
    expect(items).toEqual([
      { slug: "curri", name: "Curri", href: "/directory/curri", foundingPartner: true, careerTypes: ["Software developer", "Recruiter"] },
      { slug: "zeta-health", name: "Zeta Health", href: "/directory/zeta-health", foundingPartner: false, careerTypes: ["Registered nurse"] },
    ]);
  });

  it("drops career types that are not published, and never shows placement notes", () => {
    const [item] = toFeaturedListItems(
      [placement({ employerSlug: "acme", employerName: "Acme", careerTypeSlugs: ["unpublished-type"], notes: "Internal: billed by invoice" })],
      titles,
      "curri",
    );
    expect(item).toEqual({ slug: "acme", name: "Acme", href: "/directory/acme", foundingPartner: false, careerTypes: [] });
    expect(JSON.stringify(item)).not.toContain("Internal");
  });

  it("is empty when nothing is featured", () => {
    expect(toFeaturedListItems([], titles, "curri")).toEqual([]);
  });
});

describe("slugFromProfileHref", () => {
  it("reads the slug of a directory profile link", () => {
    expect(slugFromProfileHref("/directory/curri")).toBe("curri");
    expect(slugFromProfileHref("/directory")).toBeNull();
    expect(slugFromProfileHref("https://example.com/directory/curri")).toBeNull();
  });
});

describe("schoolSessionRule", () => {
  it("describes the rule for each FEATURED_IN_SCHOOL_SESSIONS setting (SPEC 9.5)", () => {
    expect(schoolSessionRule(true)).toMatch(/same rules apply/);
    expect(schoolSessionRule(false)).toMatch(/only when exactly one featured employer fits/);
    for (const on of [true, false]) expect(schoolSessionRule(on)).not.toMatch(/!/);
  });
});
