/**
 * The pure parts of lib/data/admin-ops.ts with fixtures: the quiz stats shaping (zero-filled
 * days, completion rate from the first counted start, rankings), form and URL parsing, the ladder
 * label rule, and seed mode (no database: empty stats, read-only careers review from data/public).
 * The database paths are tested against the migrations in supabase/tests/admin-ops.test.ts.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  addDays,
  campusPath,
  completionRate,
  createSchoolCode,
  fillDailySeries,
  formatMonth,
  formatRate,
  getCareersReview,
  getQuizStats,
  hideNeedsOwnerEmail,
  ladderStepLabel,
  listInquiries,
  listSchoolCodes,
  moderateNewsPost,
  monthStart,
  parseCareersReviewQuery,
  parseNewsFilters,
  parseSchoolCodeForm,
  parseStatsRange,
  rangeDates,
  rankCareerTypes,
  REVIEW_PAGE_SIZE,
  reviewGovItem,
  rpcFailure,
  seedCareersReview,
  setInquiryHandled,
  setSchoolCodeActive,
  shapeFeaturedAppearances,
  shapeSchoolMonths,
  summarizeDaily,
  type ModerationOutcome,
} from "./admin-ops";
import { getGovSeedCatalog } from "./gov-store";

const ADMIN = { email: "admin-test@example.com" };

function form(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

describe("dates", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-10-28", 4)).toBe("2026-11-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("finds the first of a month some months back", () => {
    expect(monthStart("2026-10-28", 0)).toBe("2026-10-01");
    expect(monthStart("2026-10-28", 11)).toBe("2025-11-01");
    expect(monthStart("2026-03-31", 1)).toBe("2026-02-01");
  });

  it("ranges end on today in Ventura County, not UTC", () => {
    // 06:30 UTC on Oct 29 is still Oct 28 in Ventura County (PDT).
    expect(rangeDates(30, new Date("2026-10-29T06:30:00Z"))).toEqual({ from: "2026-09-29", to: "2026-10-28" });
    expect(rangeDates(90, new Date("2026-10-29T08:00:00Z"))).toEqual({ from: "2026-08-01", to: "2026-10-29" });
  });

  it("parses the range, defaulting to 30 days", () => {
    expect(parseStatsRange("90")).toBe(90);
    expect(parseStatsRange(["90", "30"])).toBe(90);
    expect(parseStatsRange("365")).toBe(30);
    expect(parseStatsRange(undefined)).toBe(30);
  });

  it("names a month", () => {
    expect(formatMonth("2026-10")).toBe("October 2026");
  });
});

describe("quiz stats shaping", () => {
  it("fills every day of the range with zeros where the database had no row", () => {
    const points = fillDailySeries(
      [
        { day: "2026-10-02", sessions: 3, starts: 5 },
        { day: "2026-10-04T00:00:00.000Z", sessions: 1, starts: 0 },
      ],
      "2026-10-01",
      "2026-10-05",
    );
    expect(points).toEqual([
      { date: "2026-10-01", sessions: 0, starts: 0 },
      { date: "2026-10-02", sessions: 3, starts: 5 },
      { date: "2026-10-03", sessions: 0, starts: 0 },
      { date: "2026-10-04", sessions: 1, starts: 0 },
      { date: "2026-10-05", sessions: 0, starts: 0 },
    ]);
  });

  it("computes the completion rate only when starts were counted, and never caps it", () => {
    expect(completionRate(7, 10)).toBe(0.7);
    expect(completionRate(3, 0)).toBeNull();
    expect(completionRate(12, 10)).toBe(1.2);
    expect(formatRate(0.704)).toBe("70%");
    expect(formatRate(null)).toBeNull();
  });

  it("measures completion from the first day with a counted start", () => {
    const summary = summarizeDaily([
      { date: "2026-10-01", sessions: 40, starts: 0 },
      { date: "2026-10-02", sessions: 7, starts: 10 },
      { date: "2026-10-03", sessions: 3, starts: 5 },
    ]);
    expect(summary).toEqual({ sessions: 50, starts: 15, completionRate: 10 / 15, startsCountedFrom: "2026-10-02" });
    expect(summarizeDaily([{ date: "2026-10-01", sessions: 4, starts: 0 }])).toEqual({ sessions: 4, starts: 0, completionRate: null, startsCountedFrom: null });
    expect(summarizeDaily([])).toEqual({ sessions: 0, starts: 0, completionRate: null, startsCountedFrom: null });
  });

  it("ranks career types by top-three appearances, then top matches, with titles", () => {
    const ranked = rankCareerTypes(
      [
        { career_type_slug: "welder", top_match: 1, in_top_three: 4 },
        { career_type_slug: "nurse", top_match: 2, in_top_three: 4 },
        { career_type_slug: "retired-type", top_match: 0, in_top_three: 1 },
        { career_type_slug: "never", top_match: 0, in_top_three: 0 },
      ],
      new Map([
        ["nurse", "Registered nurse"],
        ["welder", "Welder"],
      ]),
      2,
    );
    expect(ranked).toEqual([
      { slug: "nurse", title: "Registered nurse", topMatch: 2, inTopThree: 4 },
      { slug: "welder", title: "Welder", topMatch: 1, inTopThree: 4 },
    ]);
  });

  it("shapes school months newest first, with the rate per row", () => {
    const rows = shapeSchoolMonths(
      [
        { school_code: "b-high", month: "2026-09", sessions: 5, starts: 8 },
        { school_code: "a-high", month: "2026-10", sessions: 2, starts: 0 },
        { school_code: "b-high", month: "2026-10", sessions: 4, starts: 5 },
      ],
      new Map([["b-high", "B Test High School"]]),
    );
    expect(rows).toEqual([
      { code: "a-high", schoolName: null, month: "2026-10", sessions: 2, starts: 0, completionRate: null },
      { code: "b-high", schoolName: "B Test High School", month: "2026-10", sessions: 4, starts: 5, completionRate: 0.8 },
      { code: "b-high", schoolName: "B Test High School", month: "2026-09", sessions: 5, starts: 8, completionRate: 5 / 8 },
    ]);
  });

  it("shapes featured appearances with their share of sessions", () => {
    expect(
      shapeFeaturedAppearances(
        [
          { employer_id: "1", employer_slug: "b-co", employer_name: "B Co", appearances: 2 },
          { employer_id: "2", employer_slug: "a-co", employer_name: "A Co", appearances: 6 },
        ],
        8,
      ),
    ).toEqual([
      { slug: "a-co", name: "A Co", appearances: 6, share: 0.75 },
      { slug: "b-co", name: "B Co", appearances: 2, share: 0.25 },
    ]);
    expect(shapeFeaturedAppearances([{ employer_id: "1", employer_slug: "a", employer_name: "A", appearances: 1 }], 0)[0]!.share).toBeNull();
  });

  it("seed mode returns the empty shape and no made-up numbers", async () => {
    const stats = await getQuizStats(null, { range: 30, now: new Date("2026-10-28T20:00:00Z"), careerTitles: new Map() });
    expect(stats.available).toBe(false);
    expect(stats.daily).toHaveLength(30);
    expect(stats.daily.every((d) => d.sessions === 0 && d.starts === 0)).toBe(true);
    expect(stats.summary.completionRate).toBeNull();
    expect(stats.careerTypes).toEqual([]);
    expect(stats.schoolMonths).toEqual([]);
    expect(stats.schoolMonthsFrom).toBe("2025-11-01");
    expect(stats.featured).toEqual([]);
  });
});

describe("school code form", () => {
  it("normalizes the code and blanks to null", () => {
    const parsed = parseSchoolCodeForm(form({ code: "  Test-High ", schoolName: " Test High School ", district: "", contactName: " ", contactEmail: "Counselor@Example.COM", active: "on" }));
    expect(parsed).toEqual({
      ok: true,
      data: { code: "test-high", schoolName: "Test High School", district: null, contactName: null, contactEmail: "counselor@example.com", active: true },
    });
    const inactive = parseSchoolCodeForm(form({ code: "test-high", schoolName: "Test High School" }));
    expect(inactive.ok && inactive.data.active).toBe(false);
  });

  it("says what to fix, field by field", () => {
    const parsed = parseSchoolCodeForm(form({ code: "Test High!", schoolName: "", contactEmail: "not-an-email" }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.fieldErrors.code).toMatch(/lowercase letters, numbers and single hyphens/);
    expect(parsed.fieldErrors.schoolName).toBe("Enter the school's name.");
    expect(parsed.fieldErrors.contactEmail).toMatch(/Enter an email address/);
    expect(parseSchoolCodeForm(form({ code: "", schoolName: "X" })).ok).toBe(false);
    expect(parseSchoolCodeForm(form({ code: "a".repeat(65), schoolName: "X" })).ok).toBe(false);
  });

  it("builds the campus link path", () => {
    expect(campusPath("oxnard-high")).toBe("/s/oxnard-high");
  });
});

describe("URL parsing", () => {
  it("news filters keep only known statuses and slug-shaped employers", () => {
    expect(parseNewsFilters({ status: "hidden", employer: "Example-Clinic" })).toEqual({ status: "hidden", employer: "example-clinic" });
    expect(parseNewsFilters({ status: "deleted", employer: "../etc" })).toEqual({ status: "all", employer: null });
    expect(parseNewsFilters({})).toEqual({ status: "all", employer: null });
  });

  it("careers review query defaults to edges, all agencies, page 1", () => {
    expect(parseCareersReviewQuery({})).toEqual({ view: "edges", agency: null, page: 1 });
    expect(parseCareersReviewQuery({ view: "links", agency: "county-of-ventura", page: "3" })).toEqual({ view: "links", agency: "county-of-ventura", page: 3 });
    expect(parseCareersReviewQuery({ view: "x", agency: "Not a slug", page: "-2" })).toEqual({ view: "edges", agency: null, page: 1 });
  });
});

describe("ladder labels", () => {
  it("calls a step official only when approved and based on the official minimum qualifications", () => {
    expect(ladderStepLabel({ basisSection: "minimum_qualifications", reviewStatus: "approved" })).toBe("official");
    expect(ladderStepLabel({ basisSection: "minimum_qualifications", reviewStatus: "proposed" })).toBe("inferred");
    expect(ladderStepLabel({ basisSection: "title_pattern", reviewStatus: "approved" })).toBe("inferred");
    expect(ladderStepLabel({ basisSection: "career_path", reviewStatus: "approved" })).toBe("inferred");
  });
});

describe("moderation email rule", () => {
  const base: ModerationOutcome = {
    changed: true,
    fromStatus: "published",
    toStatus: "hidden",
    reportedCount: 0,
    postSlug: "x",
    postTitle: "X",
    employer: { id: "e", slug: "e", name: "E" },
  };
  it("emails the owner when a hide takes a post down or confirms a hide by reports", () => {
    expect(hideNeedsOwnerEmail(base)).toBe(true);
    expect(hideNeedsOwnerEmail({ ...base, fromStatus: "hidden", reportedCount: 3 })).toBe(true);
    expect(hideNeedsOwnerEmail({ ...base, fromStatus: "hidden", reportedCount: 0 })).toBe(false);
    expect(hideNeedsOwnerEmail({ ...base, changed: false })).toBe(false);
    expect(hideNeedsOwnerEmail({ ...base, toStatus: "published" })).toBe(false);
  });
});

describe("rpc error codes", () => {
  it("maps the admin functions' codes to notes", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(rpcFailure("t", { message: "x", code: "P0002" }, "nf", "cf")).toEqual({ ok: false, code: "not_found", error: "nf" });
    expect(rpcFailure("t", { message: "x", code: "55000" }, "nf", "cf")).toEqual({ ok: false, code: "conflict", error: "cf" });
    expect(rpcFailure("t", { message: "x", code: "22023" }, "nf", "cf")).toMatchObject({ ok: false, code: "invalid" });
    expect(rpcFailure("t", { message: "boom" }, "nf", "cf")).toMatchObject({ ok: false, code: "failed" });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

describe("seed mode (no database)", () => {
  it("every write refuses with no_database", async () => {
    const input = { code: "test-high", schoolName: "Test High School", district: null, contactName: null, contactEmail: null, active: true };
    expect(await createSchoolCode(null, input, ADMIN)).toMatchObject({ ok: false, code: "no_database" });
    expect(await setSchoolCodeActive(null, "test-high", false, ADMIN)).toMatchObject({ ok: false, code: "no_database" });
    expect(await setInquiryHandled(null, "school", "00000000-0000-4000-8000-000000000001", true, ADMIN)).toMatchObject({ ok: false, code: "no_database" });
    expect(await moderateNewsPost(null, "00000000-0000-4000-8000-000000000001", "hide", ADMIN)).toMatchObject({ ok: false, code: "no_database" });
    expect(await reviewGovItem(null, "edges", "00000000-0000-4000-8000-000000000001", "approved", ADMIN)).toMatchObject({ ok: false, code: "no_database" });
  });

  it("lists nothing it does not have: no school codes file, no inquiries", async () => {
    expect(await listSchoolCodes(null)).toEqual([]);
    expect(await listInquiries(null, "contact")).toEqual({ items: [], truncated: false });
  });

  it("the careers review reads the proposed edges and unreviewed links from data/public, read-only", async () => {
    const cat = getGovSeedCatalog();
    const proposed = cat.records.edges.filter((e) => e.reviewStatus === "proposed");
    const unreviewed = cat.records.links.filter((l) => l.reviewStatus === "unreviewed");
    expect(proposed.length).toBeGreaterThan(0);

    const review = await getCareersReview(null, { view: "edges", agency: null, page: 1 }, new Map());
    expect(review.mode).toBe("seed");
    expect(review.edgeTotal).toBe(proposed.length);
    expect(review.linkTotal).toBe(unreviewed.length);
    expect(review.edges).toHaveLength(Math.min(REVIEW_PAGE_SIZE, proposed.length));
    expect(review.pageCount).toBe(Math.ceil(proposed.length / REVIEW_PAGE_SIZE));
    expect(review.edges.every((e) => e.id === null && e.reviewStatus === "proposed")).toBe(true);
    // Every edge in the catalog today is inferred from titles and pay.
    expect(review.edges.every((e) => e.basisSection === "title_pattern" && ladderStepLabel(e) === "inferred")).toBe(true);
    expect(review.agencies.map((a) => a.slug)).toContain("county-of-ventura");
  });

  it("filters the seed review by agency and pages through links", () => {
    const cat = getGovSeedCatalog();
    const agency = cat.agencies.find((a) => cat.records.edges.some((e) => e.agencySlug === a.slug && e.reviewStatus === "proposed"))!;
    const review = seedCareersReview(cat, { view: "edges", agency: agency.slug, page: 1 }, new Map());
    expect(review.agency).toBe(agency.slug);
    expect(review.edges.every((e) => e.agencySlug === agency.slug && e.agencyName === agency.name)).toBe(true);

    const links = seedCareersReview(cat, { view: "links", agency: null, page: 999 }, new Map([["registered-nurse", "Registered nurse"]]));
    expect(links.edges).toEqual([]);
    expect(links.page).toBe(links.pageCount);
    expect(links.links.length).toBeGreaterThan(0);
    const nurse = seedCareersReview(cat, { view: "links", agency: null, page: 1 }, new Map([["registered-nurse", "Registered nurse"]])).links.find((l) => l.careerTypeSlug === "registered-nurse");
    if (nurse) expect(nurse.careerTypeTitle).toBe("Registered nurse");

    expect(seedCareersReview(cat, { view: "edges", agency: "no-such-agency", page: 1 }, new Map()).agency).toBeNull();
  });
});
