import { describe, expect, it } from "vitest";
import {
  QUIZ_TILE_MIN,
  countsAsOf,
  govAgenciesInCatalog,
  govJobsWithPay,
  homeStatTiles,
  quizTileCount,
  tileCount,
  type HomeCounts,
} from "./stat-tiles";

const ALL: HomeCounts = {
  employersListed: 20,
  careerTypes: 20,
  govJobsWithPay: 1528,
  govAgencies: 6,
  quizzesTaken: 3412,
};

describe("homeStatTiles", () => {
  it("shows every tile, in order, with the numbers from the inputs", () => {
    const tiles = homeStatTiles(ALL);
    expect(tiles.map((t) => t.id)).toEqual(["employers", "career-types", "gov-jobs", "quizzes"]);
    expect(tiles.map((t) => t.count)).toEqual([20, 20, 1528, 3412]);
    expect(tiles.map((t) => t.value)).toEqual(["20", "20", "1,528", "3,412"]);
    expect(tiles.map((t) => t.label)).toEqual([
      "Employers listed",
      "Career types in the quiz",
      "City and County jobs with pay",
      "Quizzes taken",
    ]);
  });

  it("follows the inputs when they change, so no number is fixed in the code", () => {
    const tiles = homeStatTiles({ employersListed: 437, careerTypes: 45, govJobsWithPay: 2611, govAgencies: 11, quizzesTaken: 250 });
    expect(Object.fromEntries(tiles.map((t) => [t.id, t.value]))).toEqual({
      employers: "437",
      "career-types": "45",
      "gov-jobs": "2,611",
      quizzes: "250",
    });
    expect(tiles.find((t) => t.id === "gov-jobs")?.source).toBe("From the pay schedules of 11 agencies");
  });

  it.each([
    ["employersListed", "employers"],
    ["careerTypes", "career-types"],
    ["govJobsWithPay", "gov-jobs"],
    ["quizzesTaken", "quizzes"],
  ] as const)("hides the tile when %s is null", (key, id) => {
    const tiles = homeStatTiles({ ...ALL, [key]: null });
    expect(tiles.map((t) => t.id)).not.toContain(id);
    expect(tiles).toHaveLength(3);
  });

  it.each([
    ["employersListed", "employers"],
    ["careerTypes", "career-types"],
    ["govJobsWithPay", "gov-jobs"],
    ["quizzesTaken", "quizzes"],
  ] as const)("hides the tile when %s is 0, so no tile reads 0 (audit Q4/G7)", (key, id) => {
    const tiles = homeStatTiles({ ...ALL, [key]: 0 });
    expect(tiles.map((t) => t.id)).not.toContain(id);
    expect(tiles.map((t) => t.value)).not.toContain("0");
    expect(tiles).toHaveLength(3);
  });

  it("hides the quizzes tile below QUIZ_TILE_MIN and shows it from there up", () => {
    expect(QUIZ_TILE_MIN).toBe(100);
    for (const n of [1, 12, QUIZ_TILE_MIN - 1]) {
      expect(homeStatTiles({ ...ALL, quizzesTaken: n }).map((t) => t.id)).not.toContain("quizzes");
    }
    const at = homeStatTiles({ ...ALL, quizzesTaken: QUIZ_TILE_MIN }).find((t) => t.id === "quizzes");
    expect(at?.value).toBe(String(QUIZ_TILE_MIN));
    expect(at?.label).toBe("Quizzes taken");
  });

  it("shows no tiles when no count is available (seed mode with every read failing)", () => {
    expect(
      homeStatTiles({ employersListed: null, careerTypes: null, govJobsWithPay: null, govAgencies: null, quizzesTaken: null }),
    ).toEqual([]);
  });

  it("hides the quizzes tile in seed mode, where the count is null", () => {
    const tiles = homeStatTiles({ ...ALL, quizzesTaken: null });
    expect(tiles.map((t) => t.label)).toEqual(["Employers listed", "Career types in the quiz", "City and County jobs with pay"]);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 2.5])("treats %s as not available rather than showing it", (bad) => {
    const tiles = homeStatTiles({ employersListed: bad, careerTypes: bad, govJobsWithPay: bad, govAgencies: 6, quizzesTaken: bad });
    expect(tiles).toEqual([]);
  });

  it("uses the singular label for a count of one (the quiz count is under its threshold there)", () => {
    const tiles = homeStatTiles({ employersListed: 1, careerTypes: 1, govJobsWithPay: 1, govAgencies: 1, quizzesTaken: 1 });
    expect(tiles.map((t) => t.label)).toEqual(["Employer listed", "Career type in the quiz", "City and County job with pay"]);
    expect(tiles.find((t) => t.id === "gov-jobs")?.source).toBe("From the pay schedules of 1 agency");
  });

  it("captions every tile with where its number comes from", () => {
    for (const t of homeStatTiles(ALL)) expect(t.source.length).toBeGreaterThan(0);
    // Without an agency count the jobs tile still names its source, without a number.
    const tiles = homeStatTiles({ ...ALL, govAgencies: null });
    expect(tiles.find((t) => t.id === "gov-jobs")?.source).toBe("From each agency's own pay schedule");
  });
});

describe("tileCount and quizTileCount", () => {
  it("accept whole counts above 0, and the quiz count from QUIZ_TILE_MIN", () => {
    expect([null, undefined, 0, -1, 2.5, Number.NaN].map(tileCount)).toEqual([false, false, false, false, false, false]);
    expect([1, 20].map(tileCount)).toEqual([true, true]);
    expect([0, 99, 100, 3412].map(quizTileCount)).toEqual([false, false, true, true]);
  });
});

describe("govJobsWithPay", () => {
  it("sums withPayCount over the agencies in the catalog", () => {
    expect(
      govJobsWithPay([
        { available: true, withPayCount: 1132 },
        { available: true, withPayCount: 60 },
        { available: false, withPayCount: 0 },
        { available: true, withPayCount: 336 },
      ]),
    ).toBe(1528);
  });

  it("ignores agencies that are not in the catalog, even if they carry a count", () => {
    expect(
      govJobsWithPay([
        { available: true, withPayCount: 10 },
        { available: false, withPayCount: 99 },
      ]),
    ).toBe(10);
  });

  it("is null when no agency is in the catalog, or the list could not be read", () => {
    expect(govJobsWithPay([{ available: false, withPayCount: 0 }])).toBeNull();
    expect(govJobsWithPay([])).toBeNull();
    expect(govJobsWithPay(null)).toBeNull();
  });

  it("counts an agency in the catalog with no pay rows as 0", () => {
    expect(govJobsWithPay([{ available: true, withPayCount: 0 }])).toBe(0);
  });
});

describe("govAgenciesInCatalog", () => {
  it("counts the agencies whose classes are in the catalog", () => {
    expect(govAgenciesInCatalog([{ available: true }, { available: false }, { available: true }])).toBe(2);
    expect(govAgenciesInCatalog(null)).toBeNull();
  });
});

describe("countsAsOf", () => {
  it("prints the date in Ventura County's time zone", () => {
    // 2026-10-29 03:00 UTC is still Oct 28 in Pacific time.
    expect(countsAsOf(new Date("2026-10-29T03:00:00Z"))).toBe("Oct 28, 2026");
    expect(countsAsOf(new Date("2026-10-29T08:00:00Z"))).toBe("Oct 29, 2026");
  });
});
