import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, rowsAs } from "./db";
import { ids, loadFixtures } from "./fixtures";

type Hit = { slug: string; status: string; rank: number } & Record<string, unknown>;

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await loadFixtures(db);
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function search(q: string, filters: Record<string, unknown> = {}, role: "anon" | "service_role" = "anon") {
  return rowsAs<Hit>(db, { role }, "select * from search_employers($1, $2::jsonb)", [q, JSON.stringify(filters)]);
}
const slugsOf = (hits: Hit[]) => hits.map((h) => h.slug);

describe("search_employers", () => {
  it("finds Haas Automation for 'haas'", async () => {
    expect(slugsOf(await search("haas"))).toEqual(["haas-automation"]);
  });

  it("finds Haas Automation for 'oxnard', with members ranked first", async () => {
    const hits = await search("oxnard");
    // Example Clinic (member, Oxnard) before Haas (basic, Oxnard). Hidden and unpublished
    // employers in Oxnard are never returned.
    expect(slugsOf(hits)).toEqual(["example-clinic", "haas-automation"]);
    expect(hits[0]?.status).toBe("member");
  });

  it("matches partial words, industry names and career type titles", async () => {
    expect(slugsOf(await search("haa"))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("Haas Automation"))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("manufacturing"))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("machinist"))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("medical assistant"))).toEqual(["example-clinic"]);
  });

  it("tolerates a small typo through trigram matching", async () => {
    expect(slugsOf(await search("Haas Automaton"))).toContain("haas-automation");
  });

  it("returns every public employer for a blank query, members first then name", async () => {
    const expected = ["example-clinic", "sample-bakery", "haas-automation", "sample-logistics"];
    expect(slugsOf(await search(""))).toEqual(expected);
    expect(slugsOf(await search("   "))).toEqual(expected);
    const nullQ = await rowsAs<Hit>(db, { role: "anon" }, "select * from search_employers()");
    expect(slugsOf(nullQ)).toEqual(expected);
  });

  it("filters by region", async () => {
    expect(slugsOf(await search("", { region: "west" }))).toEqual(["example-clinic", "haas-automation"]);
    expect(slugsOf(await search("", { region: "east" }))).toEqual(["sample-logistics"]);
    expect(slugsOf(await search("", { region: "santa_clara_valley" }))).toEqual(["sample-bakery"]);
  });

  it("filters by industry", async () => {
    expect(slugsOf(await search("", { industry: "manufacturing" }))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("oxnard", { industry: "manufacturing" }))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("oxnard", { industry: "healthcare" }))).toEqual(["example-clinic"]);
  });

  it("filters by city, size, career type and members only", async () => {
    expect(slugsOf(await search("", { city: "oxnard" }))).toEqual(["example-clinic", "haas-automation"]);
    expect(slugsOf(await search("", { size: "50-249" }))).toEqual(["example-clinic"]);
    expect(slugsOf(await search("", { career_type: "cnc-machinist" }))).toEqual(["haas-automation"]);
    expect(slugsOf(await search("", { members_only: true }))).toEqual(["example-clinic", "sample-bakery"]);
  });

  it("filters hiring_now to visible opening posts from the last 30 days", async () => {
    // Sample Logistics also has a recent opening, but its membership has lapsed.
    expect(slugsOf(await search("", { hiring_now: true }))).toEqual(["example-clinic"]);
  });

  it("matches nothing, without raising, for unknown filter values", async () => {
    expect(await search("", { region: "mars" })).toEqual([]);
    expect(await search("", { size: "huge" })).toEqual([]);
    expect(await search("", { industry: "no-such-industry" })).toEqual([]);
  });

  it("returns the employers_public columns plus rank, and never outreach fields", async () => {
    const [hit] = await search("haas");
    const { rows } = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'employers_public' order by ordinal_position",
    );
    expect(Object.keys(hit ?? {})).toEqual([...rows.map((r) => r.column_name), "rank"]);
    expect(hit?.rank).toBeGreaterThan(0);
  });

  it("is SECURITY INVOKER and returns only public rows to the service role too", async () => {
    const { rows } = await db.query<{ prosecdef: boolean }>(
      "select prosecdef from pg_proc where proname = 'search_employers'",
    );
    expect(rows[0]?.prosecdef).toBe(false);
    expect(slugsOf(await search("oxnard", {}, "service_role"))).toEqual(["example-clinic", "haas-automation"]);
  });

  it("escapes LIKE wildcards in the query", async () => {
    expect(await search("%")).toEqual([]);
    expect(await search("_")).toEqual([]);
  });

  it("keeps the search document current when career types, titles and industries change", async () => {
    await db.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
      ids.employer.sampleBakery,
      ids.careerType.cncMachinist,
    ]);
    expect(slugsOf(await search("machinist"))).toEqual(["sample-bakery", "haas-automation"]);

    await db.query("update career_types set title = 'CNC operator' where id = $1", [ids.careerType.cncMachinist]);
    expect(slugsOf(await search("machinist"))).toEqual([]);
    expect(slugsOf(await search("operator"))).toEqual(["sample-bakery", "haas-automation"]);

    await db.query("delete from employer_career_types where employer_id = $1", [ids.employer.sampleBakery]);
    expect(slugsOf(await search("operator"))).toEqual(["haas-automation"]);

    await db.query("update industries set name = 'Advanced manufacturing' where id = $1", [
      ids.industry.manufacturing,
    ]);
    expect(slugsOf(await search("advanced"))).toEqual(["haas-automation"]);
  });
});
