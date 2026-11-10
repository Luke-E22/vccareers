/**
 * lib/data's public API in seed mode (no Supabase env vars), on the real files in data/.
 * Phase 4 acceptance: "oxnard" and "haas" find Haas Automation. Those tests skip, with a message,
 * until data/employers-sweep.csv has the haas-automation row.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import { getCareerType, getCareerTypes, getCareerTypesBySlugs } from "./careers";
import { getSiteCounts } from "./counts";
import { getActiveFeaturedPlacements, getEmployer, getEmployersForCareerTypes, searchEmployers } from "./employers";
import { getIndustries, getIndustry } from "./industries";
import { getInstitutions } from "./institutions";
import { getNewsPost, getNewsPosts } from "./news";
import { loadSeedData } from "./seed-load";

const data = loadSeedData(fileURLToPath(new URL("../../data", import.meta.url)));
const haas = data.employers.find((e) => e.slug === "haas-automation" && e.published);
if (!haas) console.warn("[employers.test] haas-automation is not a published row in data/employers-sweep.csv yet; Haas search tests are skipped");

const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

/** Every match, across pages: searchEmployers serves at most 100 rows at a time. */
async function everyMatch(params: Parameters<typeof searchEmployers>[0] = {}) {
  const first = await searchEmployers({ ...params, page: 1, perPage: 100 });
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page += 1) {
    const next = await searchEmployers({ ...params, page, perPage: 100 });
    if (next.items.length === 0) break;
    items.push(...next.items);
  }
  return { items, total: first.total };
}

describe("searchEmployers in seed mode", () => {
  it.skipIf(!haas)('finds Haas Automation for "haas"', async () => {
    const { items } = await searchEmployers({ q: "haas" });
    expect(slugs(items)).toContain("haas-automation");
  });

  it.skipIf(!haas)('finds Haas Automation for "oxnard"', async () => {
    const { items } = await everyMatch({ q: "oxnard" });
    expect(slugs(items)).toContain("haas-automation");
    // Every hit has "oxnard" in a city or the HQ (no employer name or industry contains it).
    for (const i of items) {
      const places = [...i.cities, i.city ?? ""].map((c) => c.toLowerCase());
      expect(places.some((c) => c.includes("oxnard")) || i.name.toLowerCase().includes("oxnard"), i.slug).toBe(true);
    }
  });

  it("lists members before basic listings", async () => {
    const { items } = await everyMatch();
    const firstBasic = items.findIndex((i) => i.status === "basic");
    const lastMember = items.map((i) => i.status).lastIndexOf("member");
    if (firstBasic >= 0 && lastMember >= 0) expect(lastMember).toBeLessThan(firstBasic);
  });

  it("round-trips every filter: each result satisfies it, and the filter never adds results", async () => {
    const all = (await everyMatch()).items;
    const sample = all.find((i) => i.industrySlug && i.cities.length > 0 && i.region.length > 0);
    if (!sample) return;
    const byIndustry = (await everyMatch({ industry: sample.industrySlug! })).items;
    expect(byIndustry.length).toBeGreaterThan(0);
    expect(byIndustry.every((i) => i.industrySlug === sample.industrySlug)).toBe(true);

    const city = sample.cities[0]!;
    const byCity = (await everyMatch({ city: city.toUpperCase() })).items;
    expect(byCity.every((i) => i.cities.some((c) => c.toLowerCase() === city.toLowerCase()))).toBe(true);
    expect(slugs(byCity)).toContain(sample.slug);

    const region = sample.region[0]!;
    const byRegion = (await everyMatch({ region })).items;
    expect(byRegion.every((i) => i.region.includes(region))).toBe(true);

    const members = (await everyMatch({ membersOnly: true })).items;
    expect(members.every((i) => i.status === "member")).toBe(true);
    expect(members.length).toBe(all.filter((i) => i.status === "member").length);

    for (const subset of [byIndustry, byCity, byRegion, members]) {
      expect(subset.every((i) => all.some((a) => a.slug === i.slug))).toBe(true);
    }
    expect((await searchEmployers({ hiringNow: true })).total).toBe(0);
  });

  it.skipIf(!haas)("filters by size and career type find Haas Automation", async () => {
    if (haas?.size) expect(slugs((await everyMatch({ size: haas.size })).items)).toContain("haas-automation");
    const links = data.employerCareerTypes.filter((l) => l.employer_slug === "haas-automation");
    for (const l of links) {
      expect(slugs((await everyMatch({ careerType: l.career_type_slug })).items)).toContain("haas-automation");
    }
  });

  it("pages consistently", async () => {
    const all = await everyMatch();
    const page2 = await searchEmployers({ perPage: 5, page: 2 });
    expect(page2.total).toBe(all.total);
    expect(slugs(page2.items)).toEqual(slugs(all.items.slice(5, 10)));
  });
});

describe("employer profiles and quiz matches in seed mode", () => {
  it.skipIf(!haas)("getEmployer returns Haas Automation with what it hires for and no members-only description", async () => {
    const profile = await getEmployer("haas-automation");
    expect(profile?.name).toBe("Haas Automation");
    expect(profile?.description).toBeNull();
    expect(profile?.hiringFor.length).toBe(
      data.employerCareerTypes.filter((l) => l.employer_slug === "haas-automation" && data.careerTypes.find((c) => c.slug === l.career_type_slug)?.published).length,
    );
  });

  it("getEmployer hides members-only fields for every non-member and returns null for unknown slugs", async () => {
    expect(await getEmployer("not-a-real-employer")).toBeNull();
    for (const m of data.members) {
      const profile = await getEmployer(m.employer_slug);
      if (profile && profile.status !== "member") expect(profile.description).toBeNull();
    }
  });

  it("getEmployersForCareerTypes returns members first, each matching a requested career type", async () => {
    const top = (await getCareerTypes()).slice(0, 5).map((c) => c.slug);
    const matches = await getEmployersForCareerTypes(top, { region: "west" });
    for (const m of matches) {
      expect(m.matchedCareerTypes.length).toBeGreaterThan(0);
      expect(m.matchedCareerTypes.every((s) => top.includes(s))).toBe(true);
    }
    const firstBasic = matches.findIndex((m) => m.status === "basic");
    const lastMember = matches.map((m) => m.status).lastIndexOf("member");
    if (firstBasic >= 0 && lastMember >= 0) expect(lastMember).toBeLessThan(firstBasic);
    expect(await getEmployersForCareerTypes([])).toEqual([]);
  });

  it("getActiveFeaturedPlacements returns featured.json's active rows for member employers", async () => {
    const placements = await getActiveFeaturedPlacements();
    const expected = data.featured
      .filter((f) => f.status === "active" && data.members.some((m) => m.employer_slug === f.employer_slug && m.status === "active"))
      .filter((f) => data.employers.some((e) => e.slug === f.employer_slug && e.published))
      .map((f) => f.employer_slug);
    expect(placements.map((p) => p.employerSlug).sort()).toEqual(expected.sort());
    for (const p of placements) expect(p.careerTypeSlugs.length).toBeGreaterThan(0);
  });
});

describe("reference data, news and counts in seed mode", () => {
  it("career types: published only, details with ordered steps, by-slug order kept", async () => {
    const list = await getCareerTypes();
    expect(list.length).toBe(data.careerTypes.filter((c) => c.published).length);
    const first = list[0];
    if (!first) return;
    const detail = await getCareerType(first.slug);
    expect(detail?.pathway_steps.map((s) => s.position)).toEqual(detail?.pathway_steps.map((_, i) => i + 1));
    expect(detail?.pathway_steps.length).toBeGreaterThanOrEqual(3);
    const reversed = [...list].reverse().map((c) => c.slug);
    expect(slugs(await getCareerTypesBySlugs(reversed))).toEqual(reversed);
  });

  it("industries and institutions", async () => {
    const industries = await getIndustries();
    expect(industries.length).toBe(data.industries.length);
    expect(await getIndustry(industries[0]!.slug)).toEqual(industries[0]);
    expect(await getIndustry("not-an-industry")).toBeNull();
    expect((await getInstitutions()).length).toBe(data.institutions.length);
  });

  it("news is empty without Supabase", async () => {
    expect(await getNewsPosts({ type: "opening" })).toEqual({ items: [], total: 0, page: 1, perPage: 24 });
    expect(await getNewsPost("anything")).toBeNull();
  });

  it("site counts", async () => {
    expect(await getSiteCounts()).toEqual({
      employersListed: data.employers.filter((e) => e.published).length,
      careerTypes: data.careerTypes.filter((c) => c.published).length,
    });
  });
});
