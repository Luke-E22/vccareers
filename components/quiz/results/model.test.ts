import { describe, expect, it } from "vitest";
import type { CareerType, EmployerMatch } from "@/lib/data/types";
import { scoreQuiz, topFive } from "@/lib/quiz/scoring";
import { buildAnswers } from "@/lib/quiz/test-helpers";
import { FEATURED_EMPLOYER_LABEL } from "@/components/ui/EmployerCard";
import {
  buildResultsView,
  directoryHrefFor,
  employerCard,
  orderShownEmployers,
  pickFeatured,
  resultHiringFor,
  type BuildResultsInput,
  type ResultsSessionInput,
} from "./model";

/**
 * Fictional career types and employers that exercise the page rules. Real data is covered by
 * lib/data's seed tests and e2e/quiz-results.spec.ts.
 */
function careerType(slug: string, over: Partial<CareerType> = {}): CareerType {
  return {
    id: `id-${slug}`,
    slug,
    title: slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()),
    industry: "trades",
    summary: `What a ${slug} does here.`,
    description: null,
    day_in_life: [],
    skills: [],
    onet_codes: [],
    riasec: { r: 6.5, i: 3, a: 1.5, s: 2, e: 2.5, c: 3.5 },
    riasec_source: "fixture",
    education_level: "high_school",
    training_years_min: 1,
    training_years_max: 2,
    paid_training: false,
    setting: "field",
    schedule: "regular",
    median_pay_annual: 60000,
    entry_pay_annual: null,
    pay_source: "fixture",
    pay_as_of: "2025-05-01",
    openings_annual: null,
    openings_source: null,
    openings_as_of: null,
    in_demand: false,
    in_demand_basis: null,
    related_slugs: [],
    published: true,
    ...over,
  };
}

const TYPES = [
  careerType("fixture-electrician", { in_demand: true, paid_training: true }),
  careerType("fixture-machinist", { setting: "workshop_lab" }),
  careerType("fixture-lineworker"),
  careerType("fixture-engineer", { industry: "engineering", education_level: "bachelor", median_pay_annual: null }),
  careerType("fixture-nurse", { industry: "healthcare", education_level: "associate", riasec: { r: 2.5, i: 4.5, a: 1.5, s: 6.6, e: 2.5, c: 3.5 }, setting: "clinic_classroom" }),
  careerType("fixture-designer", { industry: "design", riasec: { r: 1.8, i: 3.5, a: 6.8, s: 2.2, e: 3, c: 2.8 }, setting: "office" }),
  careerType("fixture-accountant", { industry: "finance", riasec: { r: 1.2, i: 3.8, a: 1.3, s: 2, e: 3.8, c: 6.8 }, setting: "office" }),
];

/** All hands-on, wants a certificate at most (Q34 B), in high school (Q33 A). */
const ANSWERS = buildAnswers({ interests: { r: 5 }, interestDefault: 1, practical: { 33: "A", 34: "B" } });
const RESULT = scoreQuiz(ANSWERS, TYPES);
const FIVE = topFive(RESULT);

function employer(slug: string, over: Partial<EmployerMatch> = {}): EmployerMatch {
  return {
    slug,
    href: `/directory/${slug}`,
    name: slug.replace(/-/g, " "),
    city: "Oxnard",
    cities: ["Oxnard"],
    region: ["west"],
    industry: "Construction",
    industrySlug: "trades",
    summary: "Builds things in Ventura County.",
    logoUrl: null,
    status: "basic",
    hiringFor: ["Fixture electrician"],
    matchedCareerTypes: [FIVE[0]!],
    inRegion: false,
    ...over,
  };
}

function input(session: Partial<ResultsSessionInput> = {}, employers: EmployerMatch[] = []): BuildResultsInput {
  return {
    session: {
      id: "l1-test",
      resultSlugs: [...RESULT.top3, ...RESULT.more],
      featuredEmployerSlug: null,
      employerSlugsShown: employers.map((e) => e.slug),
      currentStatus: "high_school",
      createdAt: null,
      ...session,
    },
    result: RESULT,
    careerTypes: new Map(TYPES.map((ct) => [ct.slug, ct])),
    industryNames: new Map([
      ["trades", "Construction and trades"],
      ["engineering", "Engineering"],
    ]),
    firstStepInstitutions: new Map([[RESULT.top3[0]!, "Ventura College"]]),
    employers: new Map(employers.map((e) => [e.slug, e])),
  };
}

describe("career type cards", () => {
  const view = buildResultsView(input());

  it("shows the stored top three, the first as Top match, and three more", () => {
    expect(view.top.map((c) => c.slug)).toEqual(RESULT.top3);
    expect(view.more.map((c) => c.slug)).toEqual(RESULT.more);
    expect(view.top.map((c) => c.topMatch)).toEqual([true, false, false]);
    // The three more are compact rows (audit Q8), each a link to its career page.
    for (const row of view.more) {
      expect(row.href).toBe(`/quiz/careers/${row.slug}`);
      expect("topMatch" in row).toBe(false);
    }
  });

  it("explains the top three only, naming the first step's institution", () => {
    expect(view.top[0]!.whyThisFits).toContain("You can start this path at Ventura College.");
    expect(view.top.every((c) => (c.whyThisFits?.length ?? 0) > 0)).toBe(true);
    expect(view.more.every((c) => !("whyThisFits" in c))).toBe(true);
  });

  it("leads every top card with a line from the answers, never the median pay", () => {
    for (const card of view.top) {
      expect(card.whyThisFits![0]).toMatch(/^(You picked |You like |You said |You want |Your answers )/);
      expect(card.whyThisFits!.join(" ")).not.toMatch(/Median pay/);
    }
  });

  it("names the first step only when it differs between the top cards", () => {
    const same = buildResultsView({
      ...input(),
      firstStepInstitutions: new Map(RESULT.top3.map((slug) => [slug, "Ventura College"])),
    });
    expect(same.top.flatMap((c) => c.whyThisFits ?? []).join(" ")).not.toContain("Ventura College");
  });

  it("quotes Q36 only when the session carries the answers", () => {
    const outside = "You picked working outside or on a job site, and this job keeps you out of the office.";
    const withAnswers = buildResultsView(input({ answers: buildAnswers({ interests: { r: 5 }, interestDefault: 1, practical: { 33: "A", 34: "B", 36: "A" } }) }));
    const without = buildResultsView(input());
    const fieldCard = (v: typeof without) => v.top.find((c) => TYPES.find((t) => t.slug === c.slug)?.setting === "field");
    expect(fieldCard(withAnswers)!.whyThisFits!.join(" ")).toContain(outside);
    expect(without.top.flatMap((c) => c.whyThisFits ?? []).join(" ")).not.toContain(outside);
  });

  it("tags With more school when the type is above the education the taker wants", () => {
    const all = [...view.top, ...view.more];
    for (const card of all) {
      const ct = TYPES.find((t) => t.slug === card.slug)!;
      expect(card.moreSchool, card.slug).toBe(["associate", "bachelor", "graduate"].includes(ct.education_level));
    }
  });

  it("shows median pay and training time, and Not published (null) without a figure", () => {
    const electrician = view.top.find((c) => c.slug === "fixture-electrician")!;
    expect(electrician.stats).toEqual([
      { value: "$60k", label: "Median pay" },
      { value: "1 to 2 yrs", label: "Training" },
    ]);
    expect(electrician.eyebrow).toBe("Construction and trades");
    expect(electrician.href).toBe("/quiz/careers/fixture-electrician");
    const engineer = view.more.find((c) => c.slug === "fixture-engineer")!;
    expect(engineer).toMatchObject({ title: "Fixture engineer", pay: null, training: "1 to 2 yrs", moreSchool: true });
  });

  it("skips result slugs that are no longer published", () => {
    const v = buildResultsView(input({ resultSlugs: ["gone", ...RESULT.top3, ...RESULT.more] }));
    expect(v.top.map((c) => c.slug)).toEqual(RESULT.top3);
    expect(v.more.map((c) => c.slug)).toEqual(RESULT.more);
    expect(v.top[0]!.topMatch).toBe(true);
  });

  it("links the directory to the top career type, says so, and keeps the results sentence", () => {
    expect(view.directoryHref).toBe(`/directory?career_type=${RESULT.top3[0]}`);
    const topTitle = TYPES.find((t) => t.slug === RESULT.top3[0])!.title.toLowerCase();
    expect(view.directoryLabel).toBe(`See every employer hiring ${topTitle}s`);
    expect(view.sentence).toMatch(/^Your answers lean toward hands-on/);
    expect(view.topFive).toEqual(FIVE);
  });
});

describe("featured employer", () => {
  const featured = employer("fixture-featured", { status: "member", matchedCareerTypes: [FIVE[1]!] });
  const member = employer("fixture-member", { status: "member" });
  const basic = employer("fixture-basic");

  it("comes first, as the featured variant, and only once", () => {
    const view = buildResultsView(
      input({ featuredEmployerSlug: featured.slug, employerSlugsShown: [featured.slug, member.slug, basic.slug] }, [
        featured,
        member,
        basic,
      ]),
    );
    expect(view.featured?.slug).toBe(featured.slug);
    expect(view.featured?.card.status).toBe("featured");
    expect(view.featured?.card.href).toBe("/directory/fixture-featured?from=featured");
    expect(view.employers.map((e) => e.slug)).toEqual([member.slug, basic.slug]);
    // Labeled by EmployerCard's featured variant, and it says which of the taker's types it hires for.
    expect(view.featured?.card.hiringFor).toEqual([TYPES.find((t) => t.slug === FIVE[1])!.title]);
    // The featured employer is never one of the career type matches.
    expect([...view.top, ...view.more].some((c) => c.slug === featured.slug)).toBe(false);
    expect(FEATURED_EMPLOYER_LABEL).toBe("Featured employer");
  });

  it("is dropped when it no longer hires for any of the top five (fit gate)", () => {
    const off = { ...featured, matchedCareerTypes: ["not-in-top-five"] };
    expect(pickFeatured(off.slug, new Map([[off.slug, off]]), FIVE)).toBeNull();
    expect(pickFeatured(featured.slug, new Map(), FIVE)).toBeNull();
    expect(pickFeatured(null, new Map([[featured.slug, featured]]), FIVE)).toBeNull();
    const view = buildResultsView(input({ featuredEmployerSlug: off.slug, employerSlugsShown: [off.slug] }, [off]));
    expect(view.featured).toBeNull();
  });

  it("when dropped, never comes back as an unlabeled card at the head of its group", () => {
    // Hires for one of the six result types but none of the top five: the page drops the card.
    const off = { ...featured, matchedCareerTypes: ["not-in-top-five"] };
    const view = buildResultsView(
      input({ featuredEmployerSlug: off.slug, employerSlugsShown: [off.slug, member.slug, basic.slug] }, [off, member, basic]),
    );
    expect(view.featured).toBeNull();
    expect(view.employers.map((e) => e.slug)).toEqual([member.slug, basic.slug]);
  });

  it("shows no featured card when the session chose none", () => {
    expect(buildResultsView(input({}, [member, basic])).featured).toBeNull();
  });
});

describe("employer order and cards", () => {
  it("puts members before basic listings, drops unknown slugs and repeats, and caps at nine with the featured card", () => {
    const list = Array.from({ length: 12 }, (_, i) => employer(`fixture-${i}`, { status: i % 3 === 0 ? "member" : "basic" }));
    const map = new Map(list.map((e) => [e.slug, e]));
    const shown = ["missing", ...list.map((e) => e.slug), "fixture-1"];
    const withFeatured = orderShownEmployers(shown, map, { exclude: "fixture-0", featuredShown: true });
    expect(withFeatured).toHaveLength(8);
    expect(withFeatured.some((e) => e.slug === "fixture-0")).toBe(false);
    const firstBasic = withFeatured.findIndex((e) => e.status === "basic");
    expect(withFeatured.slice(firstBasic).every((e) => e.status === "basic")).toBe(true);
    expect(orderShownEmployers(shown, map, { exclude: null, featuredShown: false })).toHaveLength(9);
  });

  it("shows six members at most, then basic listings, nine in all (patterns.md)", () => {
    const list = [
      ...Array.from({ length: 8 }, (_, i) => employer(`member-${i}`, { status: "member" })),
      ...Array.from({ length: 5 }, (_, i) => employer(`basic-${i}`)),
    ];
    const map = new Map(list.map((e) => [e.slug, e]));
    const out = orderShownEmployers(
      list.map((e) => e.slug),
      map,
      { exclude: null, featuredShown: false },
    );
    expect(out.filter((e) => e.status === "member")).toHaveLength(6);
    expect(out).toHaveLength(9);
    expect(out.slice(6).every((e) => e.status === "basic")).toBe(true);
  });

  it("links every card to the employer profile, never to Join", () => {
    const basic = employerCard(employer("fixture-basic"), ["Fixture electrician"]);
    expect(basic).toMatchObject({ status: "basic", href: "/directory/fixture-basic", hiringFor: ["Fixture electrician"] });
    expect("claimHref" in basic).toBe(false);
    const member = employerCard(employer("fixture-member", { status: "member" }), ["Fixture electrician"]);
    expect(member).toMatchObject({ status: "member", href: "/directory/fixture-member", hiringFor: ["Fixture electrician"] });
    for (const card of [basic, member]) expect(card.href).not.toMatch(/^\/join/);
  });

  it("says which of the taker's top five each card hires for, best-ranked first, basic listings too (audit Q9)", () => {
    const titles = new Map(TYPES.map((t) => [t.slug, t]));
    const e = employer("fixture-multi", { matchedCareerTypes: ["not-in-top-five", FIVE[3]!, FIVE[0]!] });
    expect(resultHiringFor(e, FIVE, titles)).toEqual([titles.get(FIVE[0]!)!.title, titles.get(FIVE[3]!)!.title]);
    const view = buildResultsView(input({}, [e]));
    expect(view.employers[0]!.card).toMatchObject({ status: "basic", hiringFor: [titles.get(FIVE[0]!)!.title, titles.get(FIVE[3]!)!.title] });
  });

  it("fills a missing city or industry with plain words, never a made-up fact", () => {
    expect(employerCard(employer("x", { city: null, industry: null, summary: null }), [])).toMatchObject({
      city: "Ventura County",
      industry: "Employer",
      summary: "",
    });
  });

  it("builds the directory link", () => {
    expect(directoryHrefFor(undefined)).toBe("/directory");
  });
});
