/**
 * Seed-mode query semantics on fictional fixtures: the same visibility rules RLS and
 * employers_public apply in Supabase, and the SPEC 9.1 ordering for quiz results.
 */
import { describe, expect, it } from "vitest";
import { parseSeedFiles } from "./seed-load";
import { buildSeedStore, seedId } from "./seed-model";
import {
  seedActiveFeaturedPlacements,
  seedCareerType,
  seedCareerTypes,
  seedCareerTypesBySlugs,
  seedEmployer,
  seedEmployersForCareerTypes,
  seedIndustries,
  seedSearchEmployers,
  seedSiteCounts,
} from "./seed-queries";
import { startOfCountyDay } from "./shared";
import { fixtureFiles } from "./test-fixtures";

const store = buildSeedStore(parseSeedFiles(fixtureFiles()));
const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

describe("seed store", () => {
  it("normalizes employers like the database rows: status, region, members-only fields", () => {
    const clinic = store.employerBySlug.get("sample-clinic");
    expect(clinic).toMatchObject({ status: "member", region: ["west"], description: "Test member description.", published: true });
    expect(store.employerBySlug.get("sample-lapsed-co")?.status).toBe("lapsed");
    expect(store.employerBySlug.get("example-machining")).toMatchObject({ status: "basic", description: null });
    // Outreach fields never enter the store.
    expect(Object.keys(clinic ?? {})).not.toContain("contact_email");
    expect(Object.keys(clinic ?? {})).not.toContain("email_domain");
  });

  it("gives stable uuid-shaped ids", () => {
    expect(seedId("employers", "x")).toBe(seedId("employers", "x"));
    expect(seedId("employers", "x")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(store.industries[0]?.id).toBe(seedId("industries", "manufacturing"));
  });
});

describe("career types", () => {
  it("lists published types only, by title", () => {
    expect(slugs(seedCareerTypes(store))).toEqual(["example-assistant", "example-machinist"]);
    expect(seedCareerType(store, "example-draft")).toBeNull();
    expect(seedIndustries(store).map((i) => i.slug)).toEqual(["manufacturing", "healthcare"]);
  });

  it("returns steps in order with their institutions", () => {
    const ct = seedCareerType(store, "example-machinist");
    expect(ct?.pathway_steps.map((s) => s.position)).toEqual([1, 2, 3]);
    expect(ct?.pathway_steps[0]?.institution?.name).toBe("Example Community College");
    expect(ct?.pathway_steps[1]?.institution).toBeNull();
  });

  it("keeps the asked order in getCareerTypesBySlugs and skips unknown or unpublished slugs", () => {
    expect(slugs(seedCareerTypesBySlugs(store, ["example-machinist", "nope", "example-draft", "example-assistant"]))).toEqual([
      "example-machinist",
      "example-assistant",
    ]);
  });
});

describe("searchEmployers (seed mode mirrors search_employers)", () => {
  it("lists public employers, members first, then name; unpublished never", () => {
    const all = seedSearchEmployers(store);
    expect(slugs(all.items)).toEqual([
      "sample-clinic",
      "example-derived-slug-inc",
      "example-machining",
      "example-simi-shop",
      "sample-lapsed-co",
    ]);
    expect(all.total).toBe(5);
    expect(all.items[0]?.status).toBe("member");
    // A lapsed member shows as a basic listing.
    expect(all.items.find((i) => i.slug === "sample-lapsed-co")?.status).toBe("basic");
  });

  it("matches name, industry name, city and career type title, case-insensitively and by partial words", () => {
    expect(slugs(seedSearchEmployers(store, { q: "MACHIN" }).items)).toEqual(["example-machining", "example-simi-shop", "sample-lapsed-co"]);
    expect(slugs(seedSearchEmployers(store, { q: "healthcare" }).items)).toEqual(["sample-clinic"]);
    expect(slugs(seedSearchEmployers(store, { q: "oxnard" }).items)).toEqual(["sample-clinic", "example-machining"]);
    expect(slugs(seedSearchEmployers(store, { q: "example assistant oxnard" }).items)).toEqual(["sample-clinic", "example-machining"]);
    expect(seedSearchEmployers(store, { q: "nothing-matches" }).total).toBe(0);
  });

  it("applies each filter", () => {
    expect(slugs(seedSearchEmployers(store, { industry: "healthcare" }).items)).toEqual(["sample-clinic"]);
    expect(slugs(seedSearchEmployers(store, { city: "oxnard" }).items)).toEqual(["sample-clinic", "example-machining"]);
    expect(slugs(seedSearchEmployers(store, { region: "east" }).items)).toEqual(["example-derived-slug-inc", "example-simi-shop"]);
    expect(slugs(seedSearchEmployers(store, { size: "1-49" }).items)).toEqual(["example-simi-shop", "sample-lapsed-co"]);
    expect(slugs(seedSearchEmployers(store, { careerType: "example-assistant" }).items)).toEqual(["sample-clinic", "example-machining"]);
    expect(slugs(seedSearchEmployers(store, { careerType: "example-draft" }).items)).toEqual([]);
    expect(slugs(seedSearchEmployers(store, { membersOnly: true }).items)).toEqual(["sample-clinic"]);
    expect(seedSearchEmployers(store, { hiringNow: true }).total).toBe(0);
  });

  it("pages", () => {
    const page2 = seedSearchEmployers(store, { perPage: 2, page: 2 });
    expect(page2).toMatchObject({ total: 5, page: 2, perPage: 2 });
    expect(slugs(page2.items)).toEqual(["example-machining", "example-simi-shop"]);
    expect(seedSearchEmployers(store, { perPage: 2, page: 9 }).items).toEqual([]);
    expect(seedSearchEmployers(store, { perPage: 0, page: -1 })).toMatchObject({ page: 1, perPage: 1 });
  });

  it("shapes card data for EmployerCard", () => {
    const clinic = seedSearchEmployers(store, { q: "clinic" }).items[0];
    expect(clinic).toEqual({
      slug: "sample-clinic",
      href: "/directory/sample-clinic",
      name: "Sample Clinic",
      city: "Ventura",
      cities: ["Ventura", "Oxnard"],
      region: ["west"],
      industry: "Healthcare",
      industrySlug: "healthcare",
      summary: "Test fixture: a clinic in Ventura and Oxnard.",
      logoUrl: null,
      status: "member",
      hiringFor: ["Example assistant"],
    });
  });
});

describe("getEmployer", () => {
  it("returns public fields and what they hire for; description only for members", () => {
    expect(seedEmployer(store, "sample-clinic")).toMatchObject({
      industry_name: "Healthcare",
      description: "Test member description.",
      careers_url: "https://sample-clinic.example.org/careers",
      hiringFor: [{ slug: "example-assistant", title: "Example assistant", note: null }],
    });
    expect(seedEmployer(store, "example-machining")?.hiringFor).toEqual([
      { slug: "example-machinist", title: "Example machinist", note: "Test note" },
      { slug: "example-assistant", title: "Example assistant", note: null },
    ]);
    expect(seedEmployer(store, "example-no-website")).toBeNull();
    expect(seedEmployer(store, "nobody")).toBeNull();
  });
});

describe("getEmployersForCareerTypes (SPEC 9.1)", () => {
  it("returns member and basic employers with their matches; lapsed and unpublished are left out", () => {
    const matches = seedEmployersForCareerTypes(store, ["example-machinist", "example-assistant"]);
    expect(slugs(matches)).toEqual(["sample-clinic", "example-machining", "example-simi-shop"]);
    expect(matches[1]?.matchedCareerTypes).toEqual(["example-machinist", "example-assistant"]);
  });

  it("sorts a site in the taker's region first within each group, never dropping the rest", () => {
    const east = seedEmployersForCareerTypes(store, ["example-machinist", "example-assistant"], { region: "east" });
    expect(slugs(east)).toEqual(["sample-clinic", "example-simi-shop", "example-machining"]);
    expect(east.map((m) => m.inRegion)).toEqual([false, true, false]);
  });

  it("lists matched career types first in hiringFor", () => {
    const [machining] = seedEmployersForCareerTypes(store, ["example-assistant"]).filter((m) => m.slug === "example-machining");
    expect(machining?.hiringFor).toEqual(["Example assistant", "Example machinist"]);
  });

  it("ignores unpublished career types", () => {
    expect(seedEmployersForCareerTypes(store, ["example-draft"])).toEqual([]);
  });
});

describe("featured placements and counts", () => {
  it("returns active placements of public members with their career types (the fit gate input)", () => {
    expect(seedActiveFeaturedPlacements(store)).toEqual([
      { employerSlug: "sample-clinic", employerName: "Sample Clinic", weight: 2, notes: "Test placement", careerTypeSlugs: ["example-assistant"] },
    ]);
    const paused = buildSeedStore(
      parseSeedFiles(fixtureFiles({ featured: [{ employer_slug: "sample-clinic", status: "paused", weight: 1, notes: null }] })),
    );
    expect(seedActiveFeaturedPlacements(paused)).toEqual([]);
    const lapsed = buildSeedStore(
      parseSeedFiles(fixtureFiles({ featured: [{ employer_slug: "sample-lapsed-co", status: "active", weight: 1, notes: null }] })),
    );
    expect(seedActiveFeaturedPlacements(lapsed)).toEqual([]);
  });

  it("counts listed employers and published career types", () => {
    expect(seedSiteCounts(store)).toEqual({ employersListed: 5, careerTypes: 2 });
  });
});

describe("startOfCountyDay", () => {
  it("is midnight in Ventura County, in both PDT and PST", () => {
    expect(startOfCountyDay(new Date("2026-10-27T22:00:00Z"))).toBe("2026-10-27T07:00:00.000Z");
    expect(startOfCountyDay(new Date("2026-10-28T03:00:00Z"))).toBe("2026-10-27T07:00:00.000Z");
    expect(startOfCountyDay(new Date("2026-12-15T12:00:00Z"))).toBe("2026-12-15T08:00:00.000Z");
  });
});
