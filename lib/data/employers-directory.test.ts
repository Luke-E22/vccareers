/**
 * The Phase 4 helpers at the end of lib/data/employers.ts, in seed mode on the real files in data/:
 * getPublishedEmployerSlugs, getEmployersInIndustry and getEmployerCountsByIndustry.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import {
  getEmployerCountsByIndustry,
  getEmployersInIndustry,
  getPublishedEmployerSlugs,
  searchEmployers,
} from "@/lib/data/employers";
import { getIndustries } from "@/lib/data/industries";

/** The whole directory, across pages: searchEmployers serves at most 100 rows at a time. */
async function wholeDirectory() {
  const first = await searchEmployers({ page: 1, perPage: 100 });
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page += 1) {
    const next = await searchEmployers({ page, perPage: 100 });
    if (next.items.length === 0) break;
    items.push(...next.items);
  }
  return { items, total: first.total };
}

describe("getPublishedEmployerSlugs", () => {
  it("returns every public employer once, sorted, matching the directory", async () => {
    const slugs = await getPublishedEmployerSlugs();
    const directory = await wholeDirectory();
    expect(slugs).toEqual([...slugs].sort());
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.length).toBe(directory.total);
    expect([...slugs].sort()).toEqual(directory.items.map((e) => e.slug).sort());
  });
});

describe("getEmployersInIndustry", () => {
  it("returns each industry's employers, members first, and together every employer once", async () => {
    const all = new Set<string>();
    for (const industry of await getIndustries()) {
      const employers = await getEmployersInIndustry(industry.slug);
      for (const e of employers) {
        expect(e.industrySlug).toBe(industry.slug);
        expect(all.has(e.slug)).toBe(false);
        all.add(e.slug);
      }
      const firstBasic = employers.findIndex((e) => e.status === "basic");
      const lastMember = employers.map((e) => e.status).lastIndexOf("member");
      if (firstBasic >= 0 && lastMember >= 0) expect(lastMember).toBeLessThan(firstBasic);
    }
    const withIndustry = (await wholeDirectory()).items.filter((e) => e.industrySlug);
    expect(all.size).toBe(withIndustry.length);
  });

  it("returns nothing for an unknown industry", async () => {
    expect(await getEmployersInIndustry("no-such-industry")).toEqual([]);
  });
});

describe("getEmployerCountsByIndustry", () => {
  it("counts each industry's public employers, in the order asked, matching the industry list", async () => {
    const industries = await getIndustries();
    const slugs = industries.map((i) => i.slug);
    const counts = await getEmployerCountsByIndustry(slugs);
    expect(counts.map((c) => c.industrySlug)).toEqual(slugs);
    for (const { industrySlug, employers } of counts) {
      expect(employers).toBe((await getEmployersInIndustry(industrySlug)).length);
    }
    const withIndustry = (await wholeDirectory()).items.filter((e) => e.industrySlug).length;
    expect(counts.reduce((sum, c) => sum + c.employers, 0)).toBe(withIndustry);
  });

  it("counts zero for an unknown industry and nothing for an empty list", async () => {
    expect(await getEmployerCountsByIndustry(["no-such-industry"])).toEqual([
      { industrySlug: "no-such-industry", employers: 0 },
    ]);
    expect(await getEmployerCountsByIndustry([])).toEqual([]);
  });
});
