import { describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, isMigrationName, migrationFiles } from "./db";
import { loadFixtures } from "./fixtures";

async function schemaSnapshot(db: PGlite) {
  const columns = await db.query<{ table_name: string; column_name: string; data_type: string }>(`
    select table_name, column_name, data_type
    from information_schema.columns
    where table_schema = 'public'
    order by table_name, ordinal_position`);
  const policies = await db.query<{ tablename: string; policyname: string }>(`
    select tablename, policyname from pg_policies where schemaname in ('public', 'storage') order by 1, 2`);
  const functions = await db.query<{ proname: string }>(`
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' order by 1`);
  return { columns: columns.rows, policies: policies.rows, functions: functions.rows };
}

const PUBLIC_TABLES = [
  "admin_audit",
  "career_types",
  "contact_messages",
  "employer_career_types",
  "employer_events",
  "employer_inquiries",
  "employer_stats_daily",
  "employer_users",
  "employers",
  "featured_placements",
  "gov_agencies",
  "gov_class_career_types",
  "gov_class_pay",
  "gov_job_classes",
  "gov_ladder_edges",
  "gov_openings",
  "gov_series",
  "gov_source_documents",
  "gov_starter_series",
  "industries",
  "institutions",
  "memberships",
  "news_posts",
  "pathway_steps",
  "quiz_sessions",
  "quiz_starts_daily",
  "rate_limits",
  "school_codes",
  "school_inquiries",
  "stripe_events",
  "subscribers",
];

describe("migrations", () => {
  it("use Supabase CLI file names", () => {
    const files = migrationFiles();
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const file of files) expect(isMigrationName(file), file).toBe(true);
  });

  it("apply cleanly on two fresh databases with an identical result", async () => {
    const first = await createTestDb();
    const second = await createTestDb();
    expect(await schemaSnapshot(second)).toEqual(await schemaSnapshot(first));
    await loadFixtures(first);
    await loadFixtures(second);
    await first.close();
    await second.close();
  }, 60_000);

  it("apply where the storage schema does not exist (the storage block is skipped)", async () => {
    const db = await createTestDb({ storage: false });
    const { rows } = await db.query<{ ns: string | null }>("select to_regnamespace('storage')::text as ns");
    expect(rows[0]?.ns).toBeNull();
    await db.close();
  }, 30_000);

  it("create every table in SPEC section 7 plus the documented additions", async () => {
    const db = await createTestDb();
    const { rows } = await db.query<{ table_name: string }>(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`);
    expect(rows.map((r) => r.table_name)).toEqual(PUBLIC_TABLES);
    await db.close();
  }, 30_000);

  it("enable RLS on every public table and give each an updated_at trigger", async () => {
    const db = await createTestDb();
    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(`
      select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' order by 1`);
    expect(rls.rows.length).toBe(PUBLIC_TABLES.length);
    for (const row of rls.rows) expect(row.relrowsecurity, row.relname).toBe(true);

    const triggers = await db.query<{ relname: string }>(`
      select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and t.tgname = 'set_updated_at' order by 1`);
    expect(triggers.rows.map((r) => r.relname)).toEqual(PUBLIC_TABLES);

    const cols = await db.query<{ table_name: string; n: number }>(`
      select table_name, count(*)::int as n from information_schema.columns
      where table_schema = 'public' and column_name in ('created_at', 'updated_at')
        and table_name = any($1) group by 1`, [PUBLIC_TABLES]);
    for (const row of cols.rows) expect(row.n, row.table_name).toBe(2);
    expect(cols.rows.length).toBe(PUBLIC_TABLES.length);
    await db.close();
  }, 30_000);

  it("give every uuid-keyed table an id default of gen_random_uuid()", async () => {
    const db = await createTestDb();
    const { rows } = await db.query<{ table_name: string; column_default: string | null; data_type: string }>(`
      select table_name, column_default, data_type from information_schema.columns
      where table_schema = 'public' and column_name = 'id'
        and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')`);
    for (const row of rows) {
      if (row.table_name === "stripe_events") {
        expect(row.data_type).toBe("text");
        continue;
      }
      expect(row.data_type, row.table_name).toBe("uuid");
      expect(row.column_default, row.table_name).toBe("gen_random_uuid()");
    }
    await db.close();
  }, 30_000);

  it("set search_path on every SECURITY DEFINER function", async () => {
    const db = await createTestDb();
    const { rows } = await db.query<{ proname: string; proconfig: string[] | null }>(`
      select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef`);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.proconfig, row.proname).toContain("search_path=public, pg_temp");
    await db.close();
  }, 30_000);

  it("leave anon and authenticated without TRUNCATE, REFERENCES or TRIGGER on any table", async () => {
    const db = await createTestDb();
    const { rows } = await db.query<{ grantee: string; table_name: string; privilege_type: string }>(`
      select grantee, table_name, privilege_type from information_schema.table_privileges
      where table_schema = 'public' and grantee in ('anon', 'authenticated')
        and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')`);
    expect(rows).toEqual([]);
    await db.close();
  }, 30_000);
});
