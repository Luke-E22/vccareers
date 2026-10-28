/**
 * lib/data/gov.ts in Supabase mode. The catalog is seeded into PGlite with the real migrations
 * (scripts/seed-gov.ts's import), the rows anon can read are served through a stand-in for the
 * supabase-js query builder (with PostgREST's 1,000-row pages), and every public function must
 * answer exactly as seed mode does.
 */
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { asAnon, asService, createTestDb } from "@/supabase/tests/db";
import { createGovSqlDb, runGovSeed } from "./gov-import";
import { loadGovRecords } from "./gov-load";
import {
  indexGovRecords,
  publicJobsForCareerTypes,
  queryAgencies,
  queryJobClass,
  querySeries,
  queryStarterSeries,
  searchClasses,
} from "./gov-queries";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: true }));

const fake = vi.hoisted(() => ({
  tables: new Map<string, Record<string, unknown>[]>(),
  requests: [] as { table: string; from: number; to: number }[],
}));

vi.mock("./supabase", () => {
  function builder(table: string) {
    let range: [number, number] = [0, Number.POSITIVE_INFINITY];
    let ids: Set<string> | null = null;
    const api = {
      select: () => api,
      order: () => api,
      range: (from: number, to: number) => {
        range = [from, to];
        return api;
      },
      in: (_col: string, values: string[]) => {
        ids = new Set(values);
        return api;
      },
      then: (resolve: (v: { data: unknown[]; error: null }) => void) => {
        fake.requests.push({ table, from: range[0], to: range[1] });
        const all = (fake.tables.get(table) ?? []).filter((r) => !ids || ids.has(String(r.id)));
        // PostgREST caps a response at 1,000 rows whatever range was asked for.
        resolve({ data: all.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error: null });
      },
    };
    return api;
  }
  return {
    publicDb: () => ({ from: builder }),
    dbError: (where: string, e: { message: string }) => new Error(`${where}: ${e.message}`),
  };
});

import {
  getGovAgencies,
  getGovAgency,
  getGovSeries,
  getJobClass,
  getPublicJobsForCareerTypes,
  getStarterSeries,
  searchJobClasses,
} from "./gov";
import { resetGovSupabaseCache } from "./gov-supabase";

const DATA = fileURLToPath(new URL("../../data", import.meta.url));
const EMPLOYER = "county-of-ventura";
const TABLES = [
  "gov_agencies",
  "gov_source_documents",
  "gov_series",
  "gov_job_classes",
  "gov_class_pay",
  "gov_class_career_types",
  "gov_ladder_edges",
  "gov_starter_series",
  "employers_public",
];

let db: PGlite;
const seed = indexGovRecords(loadGovRecords(DATA, { employerIsPublic: (slug) => slug === EMPLOYER }));

beforeAll(async () => {
  db = await createTestDb();
  await db.query("insert into public.employers (slug, name, status, published, cities) values ($1, 'County of Ventura', 'basic', true, '{Ventura}')", [EMPLOYER]);
  await runGovSeed(
    loadGovRecords(DATA, { employerIsPublic: () => true }),
    createGovSqlDb((sql, params) => asService(db, (tx) => tx.query<Record<string, unknown>>(sql, params))),
  );
  // Serve exactly what anon can read (RLS applied), in id order like .order("id").
  for (const t of TABLES) {
    const { rows } = await asAnon(db, (tx) => tx.query<Record<string, unknown>>(`select * from public.${t} order by id`));
    fake.tables.set(t, rows);
  }
  resetGovSupabaseCache();
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe("lib/data/gov.ts with Supabase", () => {
  it("pages past PostgREST's 1,000-row limit and loads the catalog once", async () => {
    fake.requests.length = 0;
    const agencies = await getGovAgencies();
    await getGovAgencies();
    expect(agencies).toEqual(queryAgencies(seed));
    const classPages = fake.requests.filter((r) => r.table === "gov_job_classes");
    expect(classPages.map((r) => r.from)).toEqual([0, 1000]);
    expect(fake.requests.filter((r) => r.table === "gov_agencies")).toHaveLength(1);
  });

  it("links the County to its public employer profile", async () => {
    expect((await getGovAgency(EMPLOYER))?.employerSlug).toBe(EMPLOYER);
  });

  it("answers every query like seed mode", async () => {
    expect(await searchJobClasses({ q: "accounting assistant" })).toEqual(searchClasses(seed, { q: "accounting assistant" }));
    expect(await searchJobClasses({ minPay: 90_000, series: "accountant", perPage: 100 })).toEqual(
      searchClasses(seed, { minPay: 90_000, series: "accountant", perPage: 100 }),
    );
    expect(await getJobClass("county-of-ventura", "00811")).toEqual(queryJobClass(seed, "county-of-ventura", "00811"));
    expect(await getJobClass("city-of-ojai", "accountant-1")).toEqual(queryJobClass(seed, "city-of-ojai", "accountant-1"));
    expect(await getGovSeries("city-of-moorpark")).toEqual(querySeries(seed, "city-of-moorpark"));
    expect(await getStarterSeries()).toEqual(queryStarterSeries(seed));
    expect(await getPublicJobsForCareerTypes(["accountant"])).toEqual(publicJobsForCareerTypes(seed, ["accountant"]));
    expect((await getPublicJobsForCareerTypes(["accountant"])).map((j) => j.agencySlug)).toContain("county-of-ventura");
  });
});
