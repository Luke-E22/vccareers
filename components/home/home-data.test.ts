/**
 * loadHomeData in seed mode, on the real files in data/: every count on the home page is the live
 * count lib/data returns, and nothing is filled in when a count is not available.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import { getSiteCounts } from "@/lib/data/counts";
import { searchEmployers } from "@/lib/data/employers";
import { getGovAgencies, getStarterSeries } from "@/lib/data/gov";
import { loadHomeData } from "./home-data";
import { homeStatTiles } from "./stat-tiles";

describe("loadHomeData (seed mode)", () => {
  it("returns the live counts from lib/data, with quizzes null", async () => {
    const [data, site, agencies] = await Promise.all([loadHomeData(), getSiteCounts(), getGovAgencies()]);
    expect(data.counts.employersListed).toBe(site.employersListed);
    expect(data.counts.careerTypes).toBe(site.careerTypes);
    const withPay = agencies.filter((a) => a.available).reduce((n, a) => n + a.withPayCount, 0);
    expect(withPay).toBeGreaterThan(0);
    expect(data.counts.govJobsWithPay).toBe(withPay);
    expect(data.counts.govAgencies).toBe(agencies.filter((a) => a.available).length);
    expect(data.counts.quizzesTaken).toBeNull();

    const tiles = homeStatTiles(data.counts);
    expect(tiles.map((t) => t.id)).toEqual(["employers", "career-types", "gov-jobs"]);
    expect(tiles.map((t) => t.count)).toEqual([site.employersListed, site.careerTypes, withPay]);
  });

  it("reads six employers, members first, the same as the directory's first page", async () => {
    const [data, directory] = await Promise.all([loadHomeData(), searchEmployers({ perPage: 6 })]);
    expect(data.employers.map((e) => e.slug)).toEqual(directory.items.map((e) => e.slug));
    expect(data.employers.length).toBeLessThanOrEqual(6);
    const firstBasic = data.employers.findIndex((e) => e.status === "basic");
    if (firstBasic >= 0) expect(data.employers.slice(firstBasic).every((e) => e.status === "basic")).toBe(true);
  });

  it("reads the starter families in the catalog's order and the (empty) seed news feed", async () => {
    const [data, starters] = await Promise.all([loadHomeData(), getStarterSeries()]);
    expect(data.starters.map((s) => s.slug)).toEqual(starters.map((s) => s.slug));
    expect(data.news).toEqual([]);
  });
});
