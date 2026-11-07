import { describe, expect, it } from "vitest";
import { hashKey, orderResultEmployers, passesFitGate, selectFeatured, type ResultEmployer } from "./featured";

const TOP_FIVE = ["software-developer", "data-analyst", "accountant", "recruiter", "dispatcher"];

const curriLike = { employerSlug: "founding-partner", weight: 1, careerTypeSlugs: ["truck-driver-cdl", "data-analyst"] };
const other = { employerSlug: "other-featured", weight: 3, careerTypeSlugs: ["accountant"] };
const noOverlap = { employerSlug: "no-overlap", weight: 10, careerTypeSlugs: ["registered-nurse"] };

const ctx = (over: Partial<Parameters<typeof selectFeatured>[1]> = {}) => ({
  topFive: TOP_FIVE,
  sessionId: "00000000-0000-4000-8000-000000000000",
  schoolSession: false,
  featuredInSchoolSessions: true,
  ...over,
});

describe("featured fit gate", () => {
  it("passes only with at least one career type in the top five", () => {
    expect(passesFitGate(curriLike, TOP_FIVE)).toBe(true);
    expect(passesFitGate(noOverlap, TOP_FIVE)).toBe(false);
  });

  it("never shows a featured employer with no overlap", () => {
    for (let i = 0; i < 200; i++) {
      expect(selectFeatured([noOverlap], ctx({ sessionId: `s-${i}` }))).toBeNull();
      expect(selectFeatured([noOverlap, curriLike], ctx({ sessionId: `s-${i}` }))).toBe("founding-partner");
    }
  });

  it("returns at most one employer", () => {
    const pick = selectFeatured([curriLike, other], ctx());
    expect(typeof pick).toBe("string");
  });

  it("ignores paused placements (weight 0)", () => {
    expect(selectFeatured([{ ...curriLike, weight: 0 }], ctx())).toBeNull();
  });
});

describe("featured rotation", () => {
  it("is deterministic per session id", () => {
    for (let i = 0; i < 50; i++) {
      const id = `session-${i}`;
      expect(selectFeatured([curriLike, other], ctx({ sessionId: id }))).toBe(
        selectFeatured([other, curriLike], ctx({ sessionId: id })),
      );
    }
  });

  it("rotates in proportion to weight", () => {
    const counts: Record<string, number> = {};
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const pick = selectFeatured([curriLike, other], ctx({ sessionId: crypto.randomUUID() }))!;
      counts[pick] = (counts[pick] ?? 0) + 1;
    }
    expect(counts["other-featured"]! / n).toBeGreaterThan(0.7);
    expect(counts["other-featured"]! / n).toBeLessThan(0.8);
  });

  it("hashKey is a stable 32-bit value", () => {
    expect(hashKey("abc")).toBe(hashKey("abc"));
    expect(hashKey("abc")).not.toBe(hashKey("abd"));
    expect(hashKey("x")).toBeLessThan(2 ** 32);
  });
});

describe("school sessions (SPEC 9.5)", () => {
  it("shows the card when allowed", () => {
    expect(selectFeatured([curriLike, other], ctx({ schoolSession: true }))).not.toBeNull();
  });
  it("with FEATURED_IN_SCHOOL_SESSIONS=false, shows only a sole fitting placement", () => {
    const off = ctx({ schoolSession: true, featuredInSchoolSessions: false });
    expect(selectFeatured([curriLike, noOverlap], off)).toBe("founding-partner");
    expect(selectFeatured([curriLike, other], off)).toBeNull();
  });
  it("non-school sessions ignore the switch", () => {
    expect(selectFeatured([curriLike, other], ctx({ featuredInSchoolSessions: false }))).not.toBeNull();
  });
});

describe("orderResultEmployers (SPEC 9.1)", () => {
  const e = (slug: string, status: "member" | "basic", cts: string[], regions: ResultEmployer["regions"] = [], latestNewsAt: string | null = null): ResultEmployer => ({
    slug,
    name: slug,
    status,
    careerTypeSlugs: cts,
    regions,
    latestNewsAt,
  });
  const employers = [
    e("basic-east", "basic", ["accountant"], ["east"]),
    e("basic-west", "basic", ["accountant", "data-analyst"], ["west"]),
    e("member-one-match", "member", ["recruiter"], ["west"]),
    e("member-two-match", "member", ["recruiter", "dispatcher"], ["east"]),
    e("member-news", "member", ["recruiter"], ["west"], "2026-10-20T00:00:00Z"),
    e("founding-partner", "member", ["data-analyst"], ["west"]),
    e("no-match", "member", ["registered-nurse"], ["west"]),
  ];

  it("puts the featured card first, members next, basic last, and never duplicates the featured employer", () => {
    const out = orderResultEmployers(employers, { topFive: TOP_FIVE, region: null, featuredSlug: "founding-partner" });
    expect(out.featured).toBe("founding-partner");
    expect(out.members).not.toContain("founding-partner");
    expect(out.shown[0]).toBe("founding-partner");
    expect(out.members).toEqual(["member-two-match", "member-news", "member-one-match"]);
    expect(out.basic).toEqual(["basic-west", "basic-east"]);
    expect(out.shown).not.toContain("no-match");
  });

  it("prefers the taker's region but never drops the rest", () => {
    const out = orderResultEmployers(employers, { topFive: TOP_FIVE, region: "east", featuredSlug: null });
    expect(out.members[0]).toBe("member-two-match");
    expect(out.basic).toEqual(["basic-east", "basic-west"]);
    expect(out.shown).toHaveLength(6);
  });

  it("drops a featured slug that does not match the top five", () => {
    const out = orderResultEmployers(employers, { topFive: TOP_FIVE, region: null, featuredSlug: "no-match" });
    expect(out.featured).toBeNull();
  });

  it("shows up to nine", () => {
    const many = Array.from({ length: 20 }, (_, i) => e(`m-${String(i).padStart(2, "0")}`, i % 2 ? "member" : "basic", ["accountant"]));
    const out = orderResultEmployers(many, { topFive: TOP_FIVE, region: null, featuredSlug: "m-01" });
    expect(out.shown).toHaveLength(9);
    expect(out.members.length + out.basic.length).toBe(8);
  });
});

describe("top-3 coverage in the nine (audit Q9)", () => {
  const e = (slug: string, status: "member" | "basic", cts: string[], regions: ResultEmployer["regions"] = ["east"]): ResultEmployer => ({
    slug,
    name: slug,
    status,
    careerTypeSlugs: cts,
    regions,
    latestNewsAt: null,
  });

  /**
   * Mirrors the seed result behind e2e GATE_FAILS (East County taker): eleven basic listings, and
   * Haas Automation, the only CNC machinist employer, sorts last (no East County site).
   */
  const FAILS_FIVE = ["medical-assistant", "cnc-machinist", "registered-nurse", "elementary-teacher", "electrician"];
  const seedLike = [
    e("county-of-ventura", "basic", ["medical-assistant", "registered-nurse", "electrician"]),
    e("adventist-health", "basic", ["medical-assistant", "registered-nurse"]),
    e("community-memorial", "basic", ["medical-assistant", "registered-nurse"]),
    e("oxnard-school-district", "basic", ["elementary-teacher", "electrician"]),
    e("conejo-valley-usd", "basic", ["elementary-teacher"]),
    e("moorpark-college", "basic", ["electrician"]),
    e("simi-valley-usd", "basic", ["elementary-teacher"]),
    e("city-of-camarillo", "basic", ["electrician"]),
    e("city-of-oxnard", "basic", ["electrician"]),
    e("dignity-health", "basic", ["registered-nurse"]),
    e("haas-automation", "basic", ["cnc-machinist"], ["west"]),
  ];
  const matchCount = (slug: string, list: readonly ResultEmployer[], five: readonly string[]) =>
    list.find((x) => x.slug === slug)!.careerTypeSlugs.filter((s) => five.includes(s)).length;

  it("keeps Haas, the only CNC machinist employer, in the nine", () => {
    const out = orderResultEmployers(seedLike, { topFive: FAILS_FIVE, region: "east", featuredSlug: null });
    expect(out.shown).toHaveLength(9);
    expect(out.shown).toContain("haas-automation");
    // The lowest-placed card made room: Moorpark College, which matches only #5 Electrician here.
    expect(out.shown).toEqual([
      "county-of-ventura",
      "adventist-health",
      "community-memorial",
      "oxnard-school-district",
      "city-of-camarillo",
      "city-of-oxnard",
      "conejo-valley-usd",
      "dignity-health",
      "haas-automation",
    ]);
    for (const type of FAILS_FIVE.slice(0, 3)) {
      expect(out.shown.some((slug) => seedLike.find((x) => x.slug === slug)!.careerTypeSlugs.includes(type)), type).toBe(true);
    }
  });

  it("keeps the SPEC display order after a swap: region, then matching types desc, then name", () => {
    const out = orderResultEmployers(seedLike, { topFive: FAILS_FIVE, region: "east", featuredSlug: null });
    expect(out.basic.at(-1)).toBe("haas-automation");
    const east = out.basic.slice(0, -1);
    const counts = east.map((slug) => matchCount(slug, seedLike, FAILS_FIVE));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    const ones = east.filter((slug) => matchCount(slug, seedLike, FAILS_FIVE) === 1);
    expect(ones).toEqual([...ones].sort());
  });

  it("never swaps out the only card for another top-3 type", () => {
    const five = ["a", "b", "c", "d", "e"];
    const list = [
      ...Array.from({ length: 8 }, (_, i) => e(`filler-${i}`, "basic", ["d", "e"])),
      e("only-a", "basic", ["a"]),
      e("only-b", "basic", ["b"]),
      e("only-c", "basic", ["c"]),
    ];
    const out = orderResultEmployers(list, { topFive: five, region: null, featuredSlug: null });
    expect(out.shown).toHaveLength(9);
    expect(out.shown).toEqual(expect.arrayContaining(["only-a", "only-b", "only-c"]));
    expect(out.shown.filter((s) => s.startsWith("filler-"))).toHaveLength(6);
  });

  it("does not count the featured card toward coverage, and keeps it first, once", () => {
    const five = ["software-developer", "data-analyst", "accountant", "recruiter", "dispatcher"];
    const list = [
      e("founding-partner", "member", ["software-developer", "data-analyst"]),
      ...Array.from({ length: 9 }, (_, i) => e(`acct-${i}`, "basic", ["accountant", "recruiter", "software-developer"])),
      e("only-analyst", "basic", ["data-analyst"]),
    ];
    const out = orderResultEmployers(list, { topFive: five, region: null, featuredSlug: "founding-partner" });
    expect(out.featured).toBe("founding-partner");
    expect(out.shown[0]).toBe("founding-partner");
    expect(out.shown.filter((s) => s === "founding-partner")).toHaveLength(1);
    expect(out.members).not.toContain("founding-partner");
    expect(out.shown).toHaveLength(9);
    // Data analyst's only non-featured employer is shown even though the featured card hires for it.
    expect(out.shown).toContain("only-analyst");
  });

  it("changes nothing when a top type has no other employer, or every top type is already covered", () => {
    const five = ["a", "b", "c", "d", "e"];
    const list = Array.from({ length: 12 }, (_, i) => e(`card-${String(i).padStart(2, "0")}`, "basic", ["a", "b", "c"]));
    const out = orderResultEmployers(list, { topFive: five, region: null, featuredSlug: null });
    expect(out.shown).toEqual(list.slice(0, 9).map((x) => x.slug));
    const onlyFeatured = [e("feat", "member", ["b"]), ...list.map((x) => ({ ...x, careerTypeSlugs: ["a", "c"] }))];
    const withFeatured = orderResultEmployers(onlyFeatured, { topFive: five, region: null, featuredSlug: "feat" });
    expect(withFeatured.shown).toEqual(["feat", ...list.slice(0, 8).map((x) => x.slug)]);
  });
});
