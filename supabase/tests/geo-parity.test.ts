/**
 * The SQL city-to-region mapping (public.county_city_regions / region_for_city /
 * regions_for_cities) must match lib/geo.ts exactly, because employers.region is derived in SQL
 * while the quiz and the importer use the TypeScript version.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { COUNTY_CITIES, regionForCity, regionsForCities, type Region } from "@/lib/geo";
import { REPO_ROOT, createTestDb } from "./db";

/** Parses the CITY_REGION object literal out of lib/geo.ts (it is not exported). */
function parseCityRegionTable(): Array<[string, Region]> {
  const source = readFileSync(path.join(REPO_ROOT, "lib", "geo.ts"), "utf8");
  const block = /const CITY_REGION[^=]*=\s*\{([\s\S]*?)\};/.exec(source)?.[1];
  if (!block) throw new Error("CITY_REGION not found in lib/geo.ts");
  const entries: Array<[string, Region]> = [];
  const entry = /(?:"([^"]+)"|([a-z][a-z0-9_]*))\s*:\s*"(west|east|santa_clara_valley)"/g;
  for (const m of block.matchAll(entry)) {
    const city = m[1] ?? m[2];
    const region = m[3] as Region | undefined;
    if (city && region) entries.push([city, region]);
  }
  const lines = block.split("\n").filter((l) => l.trim() && !l.trim().startsWith("//"));
  if (entries.length !== lines.length) {
    throw new Error(`Parsed ${entries.length} of ${lines.length} CITY_REGION lines; update the parser`);
  }
  return entries;
}

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function sqlRegion(city: string): Promise<string | null> {
  const { rows } = await db.query<{ r: string | null }>("select public.region_for_city($1)::text as r", [city]);
  return rows[0]?.r ?? null;
}

describe("city-to-region parity between lib/geo.ts and SQL", () => {
  const table = parseCityRegionTable();

  it("parses the TypeScript table and it agrees with regionForCity", () => {
    expect(table.length).toBeGreaterThanOrEqual(COUNTY_CITIES.length);
    for (const [city, region] of table) expect(regionForCity(city), city).toBe(region);
  });

  it("has exactly the same entries in SQL, in the same order", async () => {
    const { rows } = await db.query<{ city: string; region: string }>(
      "select city, region::text as region from public.county_city_regions()",
    );
    expect(rows.map((r) => [r.city, r.region])).toEqual(table);
  });

  it("region_for_city matches regionForCity for every city, every incorporated city and their variants", async () => {
    const inputs = new Set<string>();
    for (const [city] of table) {
      inputs.add(city);
      inputs.add(city.toUpperCase());
      inputs.add(`  ${city.replace(/\b\w/g, (c) => c.toUpperCase())} `);
    }
    for (const city of COUNTY_CITIES) inputs.add(city);
    for (const city of ["Los Angeles", "Santa Barbara", "", " ", "Oxnard, CA"]) inputs.add(city);
    for (const city of inputs) expect(await sqlRegion(city), JSON.stringify(city)).toBe(regionForCity(city));
  });

  it("regions_for_cities matches regionsForCities", async () => {
    const cases: string[][] = [
      [],
      ["Moorpark", "Oxnard", "Ventura", "Nowhere"],
      ["Ojai", "Simi Valley", "Camarillo"],
      ["piru", "PIRU", "Fillmore"],
      ["Los Angeles"],
      table.map(([city]) => city),
    ];
    for (const cities of cases) {
      const { rows } = await db.query<{ r: string[] }>(
        "select public.regions_for_cities($1::text[])::text[] as r",
        [cities],
      );
      expect(rows[0]?.r, JSON.stringify(cities)).toEqual(regionsForCities(cities));
    }
  });
});
