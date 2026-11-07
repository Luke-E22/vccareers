import { describe, expect, it } from "vitest";
import { orderResultEmployers, RESULT_EMPLOYER_LIMIT, type ResultEmployer } from "./featured";
import { orderResultEmployersCapped, RESULT_MEMBER_LIMIT } from "./result-employers";

const TOP_FIVE = ["software-developer", "data-analyst", "accountant", "recruiter", "dispatcher"];

const e = (slug: string, status: "member" | "basic", cts: string[], regions: ResultEmployer["regions"] = []): ResultEmployer => ({
  slug,
  name: slug,
  status,
  careerTypeSlugs: cts,
  regions,
  latestNewsAt: null,
});

const pad = (i: number) => String(i).padStart(2, "0");
const members = (n: number) => Array.from({ length: n }, (_, i) => e(`member-${pad(i)}`, "member", ["accountant"]));
const basics = (n: number) => Array.from({ length: n }, (_, i) => e(`basic-${pad(i)}`, "basic", ["accountant"]));

describe("orderResultEmployersCapped (SPEC 9.1, brand/patterns.md Quiz results)", () => {
  it("shows up to six members, then fills the nine with basic listings", () => {
    const out = orderResultEmployersCapped([...members(10), ...basics(10)], { topFive: TOP_FIVE, region: null, featuredSlug: null });
    expect(RESULT_MEMBER_LIMIT).toBe(6);
    expect(out.featured).toBeNull();
    expect(out.members).toHaveLength(6);
    expect(out.basic).toHaveLength(3);
    expect(out.shown).toHaveLength(RESULT_EMPLOYER_LIMIT);
    expect(out.shown).toEqual([...out.members, ...out.basic]);
  });

  it("puts the featured card first and outside the six members", () => {
    const all = [...members(10), ...basics(10)];
    const out = orderResultEmployersCapped(all, { topFive: TOP_FIVE, region: null, featuredSlug: "member-03" });
    expect(out.featured).toBe("member-03");
    expect(out.shown[0]).toBe("member-03");
    expect(out.members).toHaveLength(6);
    expect(out.members).not.toContain("member-03");
    expect(out.basic).toHaveLength(2);
    expect(out.shown).toHaveLength(9);
    expect(new Set(out.shown).size).toBe(9);
  });

  it("keeps orderResultEmployers' order and featured pick when six members or fewer match", () => {
    const all = [
      e("basic-east", "basic", ["accountant"], ["east"]),
      e("basic-west", "basic", ["accountant", "data-analyst"], ["west"]),
      e("member-one-match", "member", ["recruiter"], ["west"]),
      e("member-two-match", "member", ["accountant", "dispatcher"], []),
      e("no-match", "member", ["registered-nurse"], ["west"]),
      ...basics(8),
    ];
    for (const region of [null, "east", "west"] as const) {
      for (const featuredSlug of [null, "member-two-match", "no-match"]) {
        const opts = { topFive: TOP_FIVE, region, featuredSlug };
        expect(orderResultEmployersCapped(all, opts)).toEqual(orderResultEmployers(all, opts));
      }
    }
  });

  it("never shows an employer that hires for none of the top five", () => {
    const all = [...members(3), e("no-match", "basic", ["registered-nurse"]), ...basics(2)];
    const out = orderResultEmployersCapped(all, { topFive: TOP_FIVE, region: null, featuredSlug: null });
    expect(out.shown).not.toContain("no-match");
    expect(out.shown).toHaveLength(5);
  });

  it("honors a smaller limit and member limit", () => {
    const out = orderResultEmployersCapped([...members(5), ...basics(5)], {
      topFive: TOP_FIVE,
      region: null,
      featuredSlug: null,
      limit: 4,
      memberLimit: 1,
    });
    expect(out.members).toHaveLength(1);
    expect(out.basic).toHaveLength(3);
  });
});

describe("orderResultEmployersCapped top-3 coverage (audit Q9)", () => {
  it("swaps a member for a member when the six member places are full", () => {
    const five = ["a", "b", "c", "d", "e"];
    const all = [
      ...Array.from({ length: 7 }, (_, i) => e(`member-${pad(i)}`, "member", ["a", "d"])),
      e("member-zz-only-b", "member", ["b"]),
      e("member-zz-only-c", "member", ["c"]),
      ...Array.from({ length: 3 }, (_, i) => e(`basic-${pad(i)}`, "basic", ["a"])),
    ];
    const out = orderResultEmployersCapped(all, { topFive: five, region: null, featuredSlug: null });
    expect(out.members).toHaveLength(6);
    expect(out.members).toEqual(expect.arrayContaining(["member-zz-only-b", "member-zz-only-c"]));
    expect(out.basic).toEqual(["basic-00", "basic-01", "basic-02"]);
    expect(out.shown).toHaveLength(9);
  });
});
