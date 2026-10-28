/**
 * 20261028002000_gov.sql on PGlite, after every earlier migration (supabase/tests/db.ts): the
 * City and County tables exist with the project conventions, anon and authenticated read
 * published rows only, neither can write, and the schema refuses withheld pay.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, migrationFiles, rowsAs } from "./db";

const GOV_TABLES = [
  "gov_agencies",
  "gov_class_career_types",
  "gov_class_pay",
  "gov_job_classes",
  "gov_ladder_edges",
  "gov_openings",
  "gov_series",
  "gov_source_documents",
  "gov_starter_series",
];

const PERMISSION = /permission denied/;
const USER = "00000000-0000-4000-8000-0000000000aa";

let db: PGlite;

const SHA = "a".repeat(64);

/** Ids of the rows inserted by seedRows, by name. */
const id: Record<string, string> = {};

async function one(sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`${sql} returning id`, params);
  return rows[0]!.id;
}

async function seedRows(): Promise<void> {
  const agency = (slug: string, published: boolean) =>
    one(
      `insert into public.gov_agencies (slug, name, kind, hr_url, jobs_url, platform, pay_schedule_page_url, access, reuse_status, available, class_count, with_pay_count, published)
       values ($1, $1, 'city', 'https://example.gov/hr', 'https://example.gov/jobs', 'neogov', 'https://example.gov/pay', 'auto', 'own_docs_ok', true, 3, 3, $2)`,
      [slug, published],
    );
  id.agency = await agency("city-of-example", true);
  id.hiddenAgency = await agency("city-of-hidden", false);
  const doc = (agencyId: string, published: boolean) =>
    one(
      `insert into public.gov_source_documents (agency_id, doc_key, kind, url, access_method, retrieved_at, sha256, bytes, status, published)
       values ($1, 'schedule', 'pay_schedule', 'https://example.gov/pay.pdf', 'auto', now(), $2, 100, 'adopted', $3)`,
      [agencyId, SHA, published],
    );
  id.doc = await doc(id.agency, true);
  id.hiddenDoc = await doc(id.hiddenAgency, true);
  id.series = await one(
    `insert into public.gov_series (agency_id, slug, name, kind, series_key, derived_by, published) values ($1, 'clerk', 'Clerk', 'title', 'clerk', 'title-pattern v1', true)`,
    [id.agency],
  );
  const cls = (agencyId: string, docId: string, key: string, published: boolean) =>
    one(
      `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row, series_id, published)
       values ($1, $3, $3, $3, $3, $2, 20, 30, 'hourly', 2080, 41600, 62400, 'computed', 'row', $4, $5)`,
      [agencyId, docId, key, id.series, published],
    );
  id.clerk1 = await cls(id.agency, id.doc, "clerk-1", true);
  id.clerk2 = await cls(id.agency, id.doc, "clerk-2", true);
  id.clerk3 = await cls(id.agency, id.doc, "clerk-3", false);
  id.hiddenClass = await cls(id.hiddenAgency, id.hiddenDoc, "clerk-1", true);
  await db.query(
    `insert into public.gov_class_pay (agency_id, class_id, position, label, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row, published)
     values ($1, $2, 0, 'Prior year', $3, 19, 29, 'hourly', 2080, 39520, 60320, 'computed', 'row', true),
            ($1, $4, 0, 'Prior year', $3, 19, 29, 'hourly', 2080, 39520, 60320, 'computed', 'row', true)`,
    [id.agency, id.clerk1, id.doc, id.clerk3],
  );
  await db.query(
    `insert into public.gov_class_career_types (agency_id, class_id, career_type_slug, match_basis, review_status, published)
     values ($1, $2, 'office-clerk', 'keyword', 'unreviewed', true),
            ($1, $3, 'office-clerk', 'keyword', 'rejected', true)`,
    [id.agency, id.clerk1, id.clerk2],
  );
  const edge = (from: string, to: string, extra: { held?: boolean; status?: string; published?: boolean }) =>
    db.query(
      `insert into public.gov_ladder_edges (agency_id, from_class_id, to_class_id, relation, basis_section, basis_text, derived_by, confidence, review_status, held_for_review, published)
       values ($1, $2, $3, 'qualifies_for', 'title_pattern', 'Typical progression, inferred from job titles and pay', 'title-pattern v1', 0.9, $4, $5, $6)`,
      [id.agency, from, to, extra.status ?? "proposed", extra.held ?? false, extra.published ?? true],
    );
  await edge(id.clerk1, id.clerk2, {});
  await edge(id.clerk2, id.clerk1, { held: true });
  await edge(id.clerk2, id.clerk3, {});
  await db.query(
    `insert into public.gov_starter_series (slug, name, scope, agency_count, derived_by, published) values ('clerk', 'Clerk', 'Clerk titles.', 3, 'title-pattern v1', true), ('hidden', 'Hidden', 'x', 3, 'title-pattern v1', false)`,
  );
  await db.query(
    `insert into public.gov_openings (agency_id, title, url, source, published) values ($1, 'Clerk I', 'https://example.gov/jobs/1', 'agency_site', true), ($1, 'Clerk II', 'https://example.gov/jobs/2', 'agency_site', false)`,
    [id.agency],
  );
}

beforeAll(async () => {
  db = await createTestDb();
  await seedRows();
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("the gov migration", () => {
  it("applies after the Phase 2 migrations on a fresh database", () => {
    const files = migrationFiles();
    expect(files).toContain("20261028002000_gov.sql");
    expect(files.indexOf("20261028002000_gov.sql")).toBeGreaterThan(files.indexOf("20261027000500_storage.sql"));
  });

  it("creates the tables with uuid ids, created_at/updated_at, an updated_at trigger and RLS", async () => {
    const tables = await db.query<{ relname: string; relrowsecurity: boolean }>(`
      select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'gov\\_%' order by 1`);
    expect(tables.rows.map((r) => r.relname)).toEqual(GOV_TABLES);
    for (const t of tables.rows) expect(t.relrowsecurity, t.relname).toBe(true);

    const triggers = await db.query<{ relname: string }>(`
      select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid
      where t.tgname = 'set_updated_at' and c.relname like 'gov\\_%' order by 1`);
    expect(triggers.rows.map((r) => r.relname)).toEqual(GOV_TABLES);

    const cols = await db.query<{ table_name: string; column_name: string; column_default: string | null; data_type: string }>(`
      select table_name, column_name, column_default, data_type from information_schema.columns
      where table_schema = 'public' and table_name like 'gov\\_%' and column_name in ('id', 'created_at', 'updated_at')`);
    for (const t of GOV_TABLES) {
      const mine = cols.rows.filter((c) => c.table_name === t);
      expect(mine.map((c) => c.column_name).sort(), t).toEqual(["created_at", "id", "updated_at"]);
      expect(mine.find((c) => c.column_name === "id")).toMatchObject({ data_type: "uuid", column_default: "gen_random_uuid()" });
    }
  });

  it("has no column that could hold a person's name or contact details", async () => {
    const { rows } = await db.query<{ column_name: string }>(`
      select distinct column_name from information_schema.columns
      where table_schema = 'public' and table_name like 'gov\\_%'`);
    for (const { column_name } of rows) expect(column_name).not.toMatch(/(^|_)(person|employee|incumbent|first_name|last_name|email|phone|contact)(_|$)/);
  });

  it("keeps updated_at current on update", async () => {
    await db.query("update public.gov_series set updated_at = '2000-01-01' where id = $1", [id.series]);
    const { rows } = await db.query<{ y: number }>("select extract(year from updated_at)::int as y from public.gov_series where id = $1", [id.series]);
    expect(rows[0]!.y).toBeGreaterThan(2000);
  });

  it("refuses an amount or raw row on a single_incumbent or court_position class", async () => {
    const insert = (caveat: string, withheld: boolean, withPay: boolean) =>
      db.query(
        `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, caveats, pay_withheld, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row)
         values ($1, $2, $2, 'City Manager', 'city manager', $3, array[$4]::text[], $5,
           ${withPay ? "100, 100, 'hourly', 2080, 208000, 208000, 'computed', 'row'" : "null, null, null, null, null, null, null, null"})`,
        [id.agency, `${caveat.replace(/_/g, "-")}-${withheld}-${withPay}`, id.doc, caveat, withheld],
      );
    await expect(insert("single_incumbent", false, true)).rejects.toThrow(/gov_job_classes_pay_withheld_chk/);
    await expect(insert("court_position", true, true)).rejects.toThrow(/gov_job_classes_withheld_empty_chk/);
    await expect(insert("single_incumbent", true, false)).resolves.toBeDefined();
    await db.query("delete from public.gov_job_classes where class_key like 'single-incumbent-%'");
  });

  it("refuses a pay variant on a withheld class and never shows one to anon (review finding 18)", async () => {
    const variant = (classId: string) =>
      db.query(
        `insert into public.gov_class_pay (agency_id, class_id, position, label, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row, published)
         values ($1, $2, 0, 'Prior year', $3, 100, 100, 'hourly', 2080, 208000, 208000, 'computed', 'row', true)`,
        [id.agency, classId, id.doc],
      );
    const withheld = await one(
      `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, caveats, pay_withheld, published)
       values ($1, 'mayor', 'mayor', 'Mayor', 'mayor', $2, array['single_incumbent']::text[], true, true)`,
      [id.agency, id.doc],
    );
    await expect(variant(withheld)).rejects.toThrow(/pay withheld/);

    // A variant written while its class still showed pay is hidden from anon once the class is withheld.
    const later = await one(
      `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row, published)
       values ($1, 'city-manager', 'city-manager', 'City Manager', 'city manager', $2, 100, 100, 'hourly', 2080, 208000, 208000, 'computed', 'row', true)`,
      [id.agency, id.doc],
    );
    await variant(later);
    const visible = () => rowsAs<{ class_id: string }>(db, { role: "anon" }, `select class_id from public.gov_class_pay where class_id = '${later}'`);
    expect(await visible()).toEqual([{ class_id: later }]);
    await db.query(
      `update public.gov_job_classes set caveats = array['single_incumbent']::text[], pay_withheld = true, pay_min = null, pay_max = null, pay_unit = null,
         hours_per_year = null, annual_min = null, annual_max = null, annual_basis = null, pay_steps = null, raw_row = null where id = $1`,
      [later],
    );
    expect(await visible()).toEqual([]);
    // And the trigger refuses an update to it too.
    await expect(db.query("update public.gov_class_pay set label = 'Changed' where class_id = $1", [later])).rejects.toThrow(/pay withheld/);

    await db.query("delete from public.gov_class_pay where class_id = $1", [later]);
    await db.query("delete from public.gov_job_classes where id in ($1, $2)", [withheld, later]);
  });

  it("refuses unknown caveats, half-filled pay and self edges", async () => {
    await expect(
      db.query(
        `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, caveats) values ($1, 'x-1', 'x-1', 'X', 'x', $2, array['made_up']::text[])`,
        [id.agency, id.doc],
      ),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query(
        `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, pay_min) values ($1, 'x-2', 'x-2', 'X', 'x', $2, 10)`,
        [id.agency, id.doc],
      ),
    ).rejects.toThrow(/gov_job_classes_pay_complete_chk/);
    await expect(
      db.query(
        `insert into public.gov_ladder_edges (agency_id, from_class_id, to_class_id, relation, basis_section, basis_text, derived_by, confidence) values ($1, $2, $2, 'qualifies_for', 'title_pattern', 'x', 'x', 0.5)`,
        [id.agency, id.clerk1],
      ),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("anon and authenticated read published rows only", () => {
  const anon = { role: "anon" } as const;
  const user = { role: "authenticated", userId: USER } as const;

  it("agencies, documents, series and classes of published agencies", async () => {
    for (const who of [anon, user]) {
      expect((await rowsAs<{ slug: string }>(db, who, "select slug from public.gov_agencies")).map((r) => r.slug)).toEqual(["city-of-example"]);
      expect(await rowsAs(db, who, "select id from public.gov_source_documents")).toHaveLength(1);
      expect(await rowsAs(db, who, "select id from public.gov_series")).toHaveLength(1);
      const classes = await rowsAs<{ class_key: string; agency_id: string }>(db, who, "select class_key, agency_id from public.gov_job_classes order by class_key");
      expect(classes.map((c) => c.class_key)).toEqual(["clerk-1", "clerk-2"]);
      expect(classes.every((c) => c.agency_id === id.agency)).toBe(true);
    }
  });

  it("pay variants of published classes, links that are not rejected, edges that are shown", async () => {
    for (const who of [anon, user]) {
      expect(await rowsAs<{ class_id: string }>(db, who, "select class_id from public.gov_class_pay")).toEqual([{ class_id: id.clerk1 }]);
      expect(await rowsAs<{ class_id: string }>(db, who, "select class_id from public.gov_class_career_types")).toEqual([{ class_id: id.clerk1 }]);
      // Held for review (clerk-2 -> clerk-1) and an edge into an unpublished class (clerk-2 -> clerk-3) are hidden.
      expect(await rowsAs(db, who, "select from_class_id, to_class_id from public.gov_ladder_edges")).toEqual([{ from_class_id: id.clerk1, to_class_id: id.clerk2 }]);
      expect(await rowsAs<{ slug: string }>(db, who, "select slug from public.gov_starter_series")).toEqual([{ slug: "clerk" }]);
      expect(await rowsAs<{ title: string }>(db, who, "select title from public.gov_openings")).toEqual([{ title: "Clerk I" }]);
    }
  });

  it("hides rejected and unpublished edges", async () => {
    await db.query("update public.gov_ladder_edges set review_status = 'rejected' where from_class_id = $1 and to_class_id = $2", [id.clerk1, id.clerk2]);
    expect(await rowsAs(db, anon, "select id from public.gov_ladder_edges")).toEqual([]);
    await db.query("update public.gov_ladder_edges set review_status = 'proposed', published = false where from_class_id = $1 and to_class_id = $2", [id.clerk1, id.clerk2]);
    expect(await rowsAs(db, anon, "select id from public.gov_ladder_edges")).toEqual([]);
    await db.query("update public.gov_ladder_edges set published = true where from_class_id = $1 and to_class_id = $2", [id.clerk1, id.clerk2]);
    expect(await rowsAs(db, anon, "select id from public.gov_ladder_edges")).toHaveLength(1);
  });

  it("lets the service role read everything", async () => {
    expect(await rowsAs(db, { role: "service_role" }, "select id from public.gov_job_classes")).toHaveLength(4);
    expect(await rowsAs(db, { role: "service_role" }, "select id from public.gov_ladder_edges")).toHaveLength(3);
  });
});

describe("anon and authenticated cannot write", () => {
  const writes = [
    "insert into public.gov_agencies (slug, name, kind, hr_url, jobs_url, platform, pay_schedule_page_url, access, reuse_status, unavailable_note) values ('x', 'x', 'city', 'u', 'u', 'neogov', 'u', 'auto', 'own_docs_ok', 'n')",
    "update public.gov_agencies set name = 'changed'",
    "delete from public.gov_agencies",
    "update public.gov_job_classes set annual_max = 1",
    "delete from public.gov_job_classes",
    "update public.gov_ladder_edges set review_status = 'approved'",
    "update public.gov_class_career_types set review_status = 'approved'",
    "delete from public.gov_class_pay",
    "insert into public.gov_starter_series (slug, name, scope, agency_count, derived_by) values ('x', 'x', 'x', 3, 'x')",
    "truncate public.gov_openings",
  ];

  it("as anon", async () => {
    for (const sql of writes) await expect(asAnon(db, (tx) => tx.query(sql)), sql).rejects.toThrow(PERMISSION);
  });

  it("as an authenticated user", async () => {
    for (const sql of writes) await expect(asUser(db, USER, (tx) => tx.query(sql)), sql).rejects.toThrow(PERMISSION);
  });

  it("while the service role can", async () => {
    await asService(db, async (tx) => {
      await tx.query("update public.gov_starter_series set name = 'Clerk' where slug = 'clerk'");
      await tx.query("insert into public.gov_openings (agency_id, title, url, source) values ($1, 'Clerk III', 'https://example.gov/jobs/3', 'agency_site')", [id.agency]);
    });
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from public.gov_openings");
    expect(rows[0]!.n).toBe(3);
  });

  it("grants anon and authenticated no TRUNCATE, REFERENCES or TRIGGER on gov tables", async () => {
    const { rows } = await db.query(`
      select grantee, table_name, privilege_type from information_schema.table_privileges
      where table_schema = 'public' and table_name like 'gov\\_%' and grantee in ('anon', 'authenticated')
        and privilege_type <> 'SELECT'`);
    expect(rows).toEqual([]);
  });
});
