/**
 * scripts/seed-gov.ts's import (lib/data/gov-import.ts) on a fresh PGlite with the real
 * migrations, as the service role, with the real catalog in data/public/: it writes every
 * planned row, a second run writes nothing and leaves the same counts, admin decisions survive
 * a re-run, rows that leave the catalog are retired or deleted, and what anon reads back answers
 * every query exactly like seed mode.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGovSqlDb, govPlanCounts, runGovSeed, type GovSeedDb, type GovSeedReport } from "@/lib/data/gov-import";
import { loadGovRecords } from "@/lib/data/gov-load";
import type { GovRecords } from "@/lib/data/gov-model";
import {
  indexGovRecords,
  publicJobsForCareerTypes,
  queryAgencies,
  queryJobClass,
  querySeries,
  queryStarterSeries,
  searchClasses,
} from "@/lib/data/gov-queries";
import { GOV_READ_COLUMNS, recordsFromRows, type GovTableRows } from "@/lib/data/gov-rows";
import { asAnon, asService, createTestDb } from "../supabase/tests/db";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DATA = path.join(ROOT, "data");
const TABLES = [
  "gov_agencies",
  "gov_source_documents",
  "gov_series",
  "gov_job_classes",
  "gov_class_pay",
  "gov_class_career_types",
  "gov_ladder_edges",
  "gov_starter_series",
] as const;
const EMPLOYER = "county-of-ventura";

function serviceDb(db: PGlite): GovSeedDb {
  return createGovSqlDb((sql, params) => asService(db, (tx) => tx.query<Record<string, unknown>>(sql, params)));
}

async function counts(db: PGlite): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of TABLES) out[t] = (await db.query<{ n: number }>(`select count(*)::int as n from public.${t}`)).rows[0]!.n;
  return out;
}

const writes = (r: GovSeedReport) => r.steps.reduce((n, s) => n + s.inserted + s.updated + s.deleted + s.retired, 0);

/** What lib/data/gov-supabase.ts reads, as anon (RLS applies), through the same row readers. */
async function anonRecords(db: PGlite): Promise<GovRecords> {
  const read = (table: keyof typeof GOV_READ_COLUMNS) =>
    asAnon(db, (tx) => tx.query<Record<string, unknown>>(`select ${GOV_READ_COLUMNS[table]} from public.${table} order by id`)).then((r) => r.rows);
  const rows: GovTableRows = {
    agencies: await read("gov_agencies"),
    documents: await read("gov_source_documents"),
    series: await read("gov_series"),
    classes: await read("gov_job_classes"),
    variants: await read("gov_class_pay"),
    links: await read("gov_class_career_types"),
    edges: await read("gov_ladder_edges"),
    starter: await read("gov_starter_series"),
  };
  const employers = await asAnon(db, (tx) => tx.query<{ id: string; slug: string }>("select id, slug from public.employers_public"));
  return recordsFromRows(rows, new Map(employers.rows.map((e) => [e.id, e.slug])));
}

describe("seed-gov on the real catalog", () => {
  let db: PGlite;
  let records: GovRecords;
  let first: GovSeedReport;

  beforeAll(async () => {
    db = await createTestDb();
    // One employer row, so the County agency links to it (the rest are reported missing).
    await db.query("insert into public.employers (slug, name, status, published, cities) values ($1, 'County of Ventura', 'basic', true, '{Ventura}')", [EMPLOYER]);
    records = loadGovRecords(DATA, { employerIsPublic: () => true });
    first = await runGovSeed(records, serviceDb(db));
  }, 120_000);

  afterAll(async () => {
    await db.close();
  });

  it("writes every planned row", async () => {
    expect(records.issues).toEqual([]);
    const planned = Object.fromEntries(govPlanCounts(records).map((p) => [p.table, p.rows]));
    expect(await counts(db)).toEqual(planned);
    expect(planned.gov_job_classes).toBe(1579);
    for (const s of first.steps) expect(s.inserted, s.table).toBe(s.planned);
    expect(first.missingEmployers).not.toContain(EMPLOYER);
    const { rows } = await db.query<{ slug: string; employer_id: string | null }>("select slug, employer_id from public.gov_agencies where employer_id is not null");
    expect(rows.map((r) => r.slug)).toEqual([EMPLOYER]);
  });

  it("is idempotent: a second run writes nothing and leaves the same counts", async () => {
    const before = await counts(db);
    const second = await runGovSeed(records, serviceDb(db));
    expect(writes(second)).toBe(0);
    for (const s of second.steps) expect(s.unchanged, s.table).toBe(s.planned);
    expect(await counts(db)).toEqual(before);
    const dupes = await db.query(`
      select 'class' as t, agency_id::text, class_key from public.gov_job_classes group by agency_id, class_key having count(*) > 1
      union all select 'edge', from_class_id::text, to_class_id::text from public.gov_ladder_edges group by from_class_id, to_class_id having count(*) > 1`);
    expect(dupes.rows).toEqual([]);
  });

  it("never stores an amount or raw row for withheld classes", async () => {
    const { rows } = await db.query<{ n: number; leaked: number }>(`
      select count(*)::int as n,
             count(*) filter (where pay_min is not null or raw_row is not null or annual_max is not null)::int as leaked
      from public.gov_job_classes where caveats && array['single_incumbent', 'court_position']::text[]`);
    // 19 flagged by the ingest, plus the County Public Defender (01427) withheld by gov-model (review finding 1).
    expect(rows[0]).toEqual({ n: 20, leaked: 0 });
    const variants = await db.query<{ n: number }>(`
      select count(*)::int as n from public.gov_class_pay p join public.gov_job_classes c on c.id = p.class_id where c.pay_withheld`);
    expect(variants.rows[0]!.n).toBe(0);
  });

  it("lets anon read every published class and hides edges held for review", async () => {
    const classes = await asAnon(db, (tx) => tx.query<{ n: number }>("select count(*)::int as n from public.gov_job_classes"));
    expect(classes.rows[0]!.n).toBe(1579);
    const edges = await asAnon(db, (tx) => tx.query<{ n: number }>("select count(*)::int as n from public.gov_ladder_edges"));
    expect(edges.rows[0]!.n).toBe(records.edges.filter((e) => !e.heldForReview).length);
  });

  it("answers every query from the database exactly as seed mode does", async () => {
    const seed = indexGovRecords(loadGovRecords(DATA, { employerIsPublic: (slug) => slug === EMPLOYER }));
    const fromDb = indexGovRecords(await anonRecords(db));
    expect(queryAgencies(fromDb)).toEqual(queryAgencies(seed));
    expect(queryAgencies(fromDb)[0]!.employerSlug).toBe(EMPLOYER);
    for (const params of [{ q: "accounting assistant" }, { q: "sr engineer", perPage: 50 }, { minPay: 120_000, page: 3 }, { series: "maintenance-worker", perPage: 100 }, { agency: "county-of-ventura", family: "accounting-assistant" }]) {
      expect(searchClasses(fromDb, params), JSON.stringify(params)).toEqual(searchClasses(seed, params));
    }
    for (const [agency, slug] of [["county-of-ventura", "00811"], ["city-of-santa-paula", "102"], ["city-of-fillmore", "accountant"], ["city-of-port-hueneme", "accountant"]] as const) {
      expect(queryJobClass(fromDb, agency, slug), `${agency}/${slug}`).toEqual(queryJobClass(seed, agency, slug));
    }
    for (const a of seed.agencies) expect(querySeries(fromDb, a.slug), a.slug).toEqual(querySeries(seed, a.slug));
    expect(queryStarterSeries(fromDb)).toEqual(queryStarterSeries(seed));
    expect(publicJobsForCareerTypes(fromDb, ["accountant", "registered-nurse"], { limit: 20 })).toEqual(
      publicJobsForCareerTypes(seed, ["accountant", "registered-nurse"], { limit: 20 }),
    );
  });

  it("keeps admin decisions on a re-run", async () => {
    await db.query(`update public.gov_ladder_edges set review_status = 'approved' where id = (select id from public.gov_ladder_edges order by id limit 1)`);
    await db.query(`update public.gov_class_career_types set review_status = 'rejected' where id = (select id from public.gov_class_career_types order by id limit 1)`);
    await db.query(`update public.gov_job_classes set published = false where id = (select id from public.gov_job_classes order by id limit 1)`);
    await db.query(`update public.gov_agencies set show_mq_text = true where slug = 'city-of-ojai'`);
    const again = await runGovSeed(records, serviceDb(db));
    expect(writes(again)).toBe(0);
    const state = await db.query<{ approved: number; rejected: number; hidden: number; mq: number }>(`
      select (select count(*)::int from public.gov_ladder_edges where review_status = 'approved') as approved,
             (select count(*)::int from public.gov_class_career_types where review_status = 'rejected') as rejected,
             (select count(*)::int from public.gov_job_classes where not published) as hidden,
             (select count(*)::int from public.gov_agencies where show_mq_text) as mq`);
    expect(state.rows[0]).toEqual({ approved: 1, rejected: 1, hidden: 1, mq: 1 });
  });

  it("retires classes and deletes unreviewed rows that leave the catalog, and restores them when they return", async () => {
    const before = await counts(db);
    const goneClass = records.classes.find((c) => c.agencySlug === "city-of-ojai" && !records.edges.some((e) => e.fromKey === c.key || e.toKey === c.key) && !records.variants.some((v) => v.classKey === c.key && v.agencySlug === c.agencySlug) && !records.links.some((l) => l.classKey === c.key && l.agencySlug === c.agencySlug))!;
    const goneEdge = records.edges.find((e) => e.agencySlug === "city-of-ojai")!;
    const smaller: GovRecords = {
      ...records,
      classes: records.classes.filter((c) => c !== goneClass),
      edges: records.edges.filter((e) => e !== goneEdge),
    };
    const shrink = await runGovSeed(smaller, serviceDb(db));
    expect(shrink.steps.find((s) => s.table === "gov_job_classes")).toMatchObject({ retired: 1, deleted: 0 });
    expect(shrink.steps.find((s) => s.table === "gov_ladder_edges")).toMatchObject({ deleted: 1 });
    const retired = await db.query<{ lifecycle: string }>("select lifecycle from public.gov_job_classes c join public.gov_agencies a on a.id = c.agency_id where a.slug = 'city-of-ojai' and c.class_key = $1", [goneClass.key]);
    expect(retired.rows).toEqual([{ lifecycle: "retired" }]);
    expect(indexGovRecords(await anonRecords(db)).classByKey.has(`city-of-ojai/${goneClass.key}`)).toBe(false);

    const grow = await runGovSeed(records, serviceDb(db));
    expect(grow.steps.find((s) => s.table === "gov_job_classes")).toMatchObject({ updated: 1, inserted: 0 });
    expect(grow.steps.find((s) => s.table === "gov_ladder_edges")).toMatchObject({ inserted: 1 });
    expect(await counts(db)).toEqual(before);
    expect(writes(await runGovSeed(records, serviceDb(db)))).toBe(0);
  });
});

describe("scripts/seed-gov.ts --dry-run", () => {
  it("prints the plan without env vars or a database", () => {
    const env = { ...process.env };
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    const out = execFileSync(process.execPath, [path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs"), "scripts/seed-gov.ts", "--dry-run"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
    });
    expect(out).toMatch(/Plan \(dry run\):/);
    expect(out).toMatch(/gov_job_classes\s+1579/);
    expect(out).toMatch(/gov_ladder_edges\s+598/);
    expect(out).not.toMatch(/Seeded:/);
  }, 60_000);
});
