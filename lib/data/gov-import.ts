/**
 * The City and County catalog import behind scripts/seed-gov.ts: an idempotent upsert of the
 * records built from data/public/* (gov-load.ts) into the gov_* tables, with the service role.
 *
 * Keys: agency slug; (agency, doc_key); (agency, series slug); (agency, class key);
 * (class, variant position); (class, career type slug); edge (from class, to class); starter slug.
 *
 * Idempotent: every written row carries source_hash (sha256 of the catalog values written), so a
 * second run with the same files inserts, updates and deletes nothing.
 *
 * Never overwritten after insert (admin owns them): `published` on every table, `show_mq_text` on
 * agencies, `review_status` on career type links and ladder edges.
 *
 * Rows that leave the catalog: classes are marked lifecycle 'retired' (never deleted, so openings
 * and history keep their link); series, pay variants and starter series are deleted; career type
 * links and edges are deleted only while no one has reviewed them; agencies and source documents
 * are kept.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isVisibleEdge } from "./gov-queries";
import type { GovRecords } from "./gov-model";
import {
  GOV_JSONB_COLUMNS,
  agencyRow,
  classRow,
  documentRow,
  edgeRow,
  linkRow,
  seriesRow,
  starterRow,
  variantRow,
  type DbRow,
  type GovRow,
  type GovTable,
} from "./gov-rows";

// ---------------------------------------------------------------------------------------------
// Database interface
// ---------------------------------------------------------------------------------------------

export interface GovSeedDb {
  readonly name: string;
  /** Every row of a table (gov_* plus employers and career_types for id lookups). */
  selectAll(table: GovTable | "employers" | "career_types", columns: readonly string[]): Promise<DbRow[]>;
  insert(table: GovTable, rows: readonly GovRow[]): Promise<void>;
  /**
   * Rows carry their id and every seed-owned column (an upsert on id: the columns left out keep
   * their values, and must have defaults).
   */
  updateById(table: GovTable, rows: readonly GovRow[]): Promise<void>;
  /** update ... set values where id in ids. */
  setByIds(table: GovTable, ids: readonly string[], values: GovRow): Promise<void>;
  deleteIds(table: GovTable, ids: readonly string[]): Promise<number>;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
function ident(name: string): string {
  if (!IDENTIFIER.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`);
  return `"${name}"`;
}

function sameColumns(table: string, rows: readonly GovRow[]): string[] {
  const first = rows[0];
  if (!first) return [];
  const keys = Object.keys(first);
  const sig = keys.join(",");
  for (const r of rows) if (Object.keys(r).join(",") !== sig) throw new Error(`${table}: rows in one batch must share columns`);
  return keys;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export type GovQueryFn = (sql: string, params: unknown[]) => Promise<{ rows: DbRow[] }>;

/** Keeps each statement well under Postgres's 65,535 parameter limit. */
const MAX_PARAMS = 30_000;

/** GovSeedDb over plain SQL (PGlite in tests, or node-postgres). */
export function createGovSqlDb(query: GovQueryFn): GovSeedDb {
  const param = (column: string, v: unknown) => (GOV_JSONB_COLUMNS.has(column) && v !== null ? JSON.stringify(v) : v);
  async function write(table: GovTable, rows: readonly GovRow[], conflictOnId: boolean): Promise<void> {
    const columns = sameColumns(table, rows);
    if (columns.length === 0) return;
    const size = Math.max(1, Math.floor(MAX_PARAMS / columns.length));
    for (const batch of chunk(rows, size)) {
      const params: unknown[] = [];
      const values = batch
        .map((row) => `(${columns.map((c) => {
          params.push(param(c, row[c] ?? null));
          return `$${params.length}`;
        }).join(", ")})`)
        .join(", ");
      let sql = `insert into public.${ident(table)} (${columns.map(ident).join(", ")}) values ${values}`;
      if (conflictOnId) {
        const sets = columns.filter((c) => c !== "id").map((c) => `${ident(c)} = excluded.${ident(c)}`);
        sql += ` on conflict ("id") do update set ${sets.join(", ")}`;
      }
      await query(sql, params);
    }
  }
  return {
    name: "sql",
    async selectAll(table, columns) {
      return (await query(`select ${columns.map(ident).join(", ")} from public.${ident(table)}`, [])).rows;
    },
    insert: (table, rows) => write(table, rows, false),
    updateById: (table, rows) => write(table, rows, true),
    async setByIds(table, ids, values) {
      const columns = Object.keys(values);
      if (ids.length === 0 || columns.length === 0) return;
      const params: unknown[] = columns.map((c) => param(c, values[c] ?? null));
      params.push([...ids]);
      const sets = columns.map((c, i) => `${ident(c)} = $${i + 1}`).join(", ");
      await query(`update public.${ident(table)} set ${sets} where id = any($${params.length}::uuid[])`, params);
    },
    async deleteIds(table, ids) {
      if (ids.length === 0) return 0;
      const res = await query(`delete from public.${ident(table)} where id = any($1::uuid[]) returning 1`, [[...ids]]);
      return res.rows.length;
    },
  };
}

const WRITE_BATCH = 200;
const DELETE_BATCH = 150;
const PAGE = 1000;

/** GovSeedDb over supabase-js with the service role key (bypasses RLS). Pages through selects. */
export function createGovSupabaseDb(client: SupabaseClient): GovSeedDb {
  const fail = (what: string, e: { message: string; code?: string }): never => {
    throw new Error(`${what}: ${e.message}${e.code ? ` (${e.code})` : ""}`);
  };
  return {
    name: "supabase",
    async selectAll(table, columns) {
      const out: DbRow[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await client.from(table).select(columns.join(",")).order("id").range(from, from + PAGE - 1);
        if (error) fail(`select ${table}`, error);
        const rows = (data ?? []) as unknown as DbRow[];
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    },
    async insert(table, rows) {
      sameColumns(table, rows);
      for (const batch of chunk(rows, WRITE_BATCH)) {
        const { error } = await client.from(table).insert(batch as GovRow[]);
        if (error) fail(`insert ${table}`, error);
      }
    },
    async updateById(table, rows) {
      sameColumns(table, rows);
      for (const batch of chunk(rows, WRITE_BATCH)) {
        const { error } = await client.from(table).upsert(batch as GovRow[], { onConflict: "id", ignoreDuplicates: false });
        if (error) fail(`update ${table}`, error);
      }
    },
    async setByIds(table, ids, values) {
      for (const batch of chunk(ids, DELETE_BATCH)) {
        const { error } = await client.from(table).update(values).in("id", batch);
        if (error) fail(`update ${table}`, error);
      }
    },
    async deleteIds(table, ids) {
      let n = 0;
      for (const batch of chunk(ids, DELETE_BATCH)) {
        const { error, count } = await client.from(table).delete({ count: "exact" }).in("id", batch);
        if (error) fail(`delete ${table}`, error);
        n += count ?? batch.length;
      }
      return n;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Plan and run
// ---------------------------------------------------------------------------------------------

export interface GovStepReport {
  table: GovTable;
  planned: number;
  inserted: number;
  updated: number;
  unchanged: number;
  deleted: number;
  retired: number;
}

export interface GovSeedReport {
  steps: GovStepReport[];
  /** Registry employer slugs with no employers row (the agency is stored without employer_id). */
  missingEmployers: string[];
  /** Career type slugs not in career_types (the link is stored with career_type_id null). */
  missingCareerTypes: string[];
}

/** Row counts the import would write (for --dry-run; no database needed). */
export function govPlanCounts(records: GovRecords): { table: GovTable; rows: number; note?: string }[] {
  const held = records.edges.filter((e) => e.heldForReview).length;
  const hidden = records.edges.filter((e) => !isVisibleEdge(e)).length;
  return [
    { table: "gov_agencies", rows: records.agencies.length, note: `${records.agencies.filter((a) => a.available).length} available` },
    { table: "gov_source_documents", rows: records.documents.length },
    { table: "gov_series", rows: records.series.length },
    { table: "gov_job_classes", rows: records.classes.length, note: `${records.classes.filter((c) => c.payWithheld).length} with pay withheld` },
    { table: "gov_class_pay", rows: records.variants.length },
    { table: "gov_class_career_types", rows: records.links.length },
    { table: "gov_ladder_edges", rows: records.edges.length, note: `${held} held for review, ${hidden} not shown` },
    { table: "gov_starter_series", rows: records.starter.length },
  ];
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(o[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function rowHash(row: GovRow): string {
  return createHash("sha256").update(stableJson(row)).digest("hex");
}

interface Planned {
  row: GovRow;
  /** Admin-owned columns written on insert only. */
  insertOnly: GovRow;
}

interface Sync {
  table: GovTable;
  keyColumns: readonly string[];
  planned: readonly Planned[];
  /** Extra columns to read for the stale rule. */
  readColumns?: readonly string[];
  stale: "keep" | "delete" | "retire" | ((existing: DbRow) => boolean);
}

const keyOf = (row: Record<string, unknown>, cols: readonly string[]) => cols.map((c) => String(row[c] ?? "")).join("|");

async function sync(db: GovSeedDb, spec: Sync): Promise<{ report: GovStepReport; ids: Map<string, string> }> {
  const report: GovStepReport = { table: spec.table, planned: spec.planned.length, inserted: 0, updated: 0, unchanged: 0, deleted: 0, retired: 0 };
  const extra = spec.stale === "retire" ? ["lifecycle"] : (spec.readColumns ?? []);
  const existing = await db.selectAll(spec.table, ["id", ...spec.keyColumns, "source_hash", ...extra]);
  const byKey = new Map(existing.map((r) => [keyOf(r, spec.keyColumns), r]));
  const inserts: GovRow[] = [];
  const updates: GovRow[] = [];
  const seen = new Set<string>();
  for (const p of spec.planned) {
    const key = keyOf(p.row, spec.keyColumns);
    if (seen.has(key)) throw new Error(`${spec.table}: duplicate key ${key} in the plan`);
    seen.add(key);
    const hash = rowHash(p.row);
    const found = byKey.get(key);
    if (!found) inserts.push({ ...p.row, ...p.insertOnly, source_hash: hash });
    else if (found.source_hash !== hash) updates.push({ id: String(found.id), ...p.row, source_hash: hash });
    else report.unchanged++;
  }
  await db.insert(spec.table, inserts);
  await db.updateById(spec.table, updates);
  report.inserted = inserts.length;
  report.updated = updates.length;

  const stale = existing.filter((r) => !seen.has(keyOf(r, spec.keyColumns)));
  if (spec.stale === "delete") report.deleted = await db.deleteIds(spec.table, stale.map((r) => String(r.id)));
  else if (typeof spec.stale === "function") report.deleted = await db.deleteIds(spec.table, stale.filter(spec.stale).map((r) => String(r.id)));
  else if (spec.stale === "retire") {
    const active = stale.filter((r) => r.lifecycle !== "retired");
    // source_hash null so the class is written again (lifecycle active) if it comes back.
    await db.setByIds(spec.table, active.map((r) => String(r.id)), { lifecycle: "retired", source_hash: null });
    report.retired = active.length;
  }

  const after = await db.selectAll(spec.table, ["id", ...spec.keyColumns]);
  return { report, ids: new Map(after.map((r) => [keyOf(r, spec.keyColumns), String(r.id)])) };
}

const PUBLISH: GovRow = { published: true };

/**
 * Writes the records. With the same records, a second run reports 0 inserted, 0 updated,
 * 0 deleted and 0 retired on every step.
 */
export async function runGovSeed(records: GovRecords, db: GovSeedDb): Promise<GovSeedReport> {
  const steps: GovStepReport[] = [];
  const employerIds = new Map((await db.selectAll("employers", ["id", "slug"])).map((r) => [String(r.slug), String(r.id)]));
  const careerTypeIds = new Map((await db.selectAll("career_types", ["id", "slug"])).map((r) => [String(r.slug), String(r.id)]));
  const missingEmployers = new Set<string>();
  const missingCareerTypes = new Set<string>();

  const agencies = await sync(db, {
    table: "gov_agencies",
    keyColumns: ["slug"],
    stale: "keep",
    planned: records.agencies.map((a) => {
      const employerId = a.employerSlug ? (employerIds.get(a.employerSlug) ?? null) : null;
      if (a.employerSlug && !employerId) missingEmployers.add(a.employerSlug);
      return { row: agencyRow(a, employerId), insertOnly: { published: true, show_mq_text: a.showMqText } };
    }),
  });
  steps.push(agencies.report);
  const agencyId = (slug: string) => {
    const id = agencies.ids.get(slug);
    if (!id) throw new Error(`gov_agencies: no row for ${slug}`);
    return id;
  };

  const docs = await sync(db, {
    table: "gov_source_documents",
    keyColumns: ["agency_id", "doc_key"],
    stale: "keep",
    planned: records.documents.map((d) => ({ row: documentRow(d, agencyId(d.agencySlug)), insertOnly: PUBLISH })),
  });
  steps.push(docs.report);
  const docId = (agency: string, key: string) => {
    const id = docs.ids.get(`${agencyId(agency)}|${key}`);
    if (!id) throw new Error(`gov_source_documents: no row for ${agency}/${key}`);
    return id;
  };

  const series = await sync(db, {
    table: "gov_series",
    keyColumns: ["agency_id", "slug"],
    stale: "delete",
    planned: records.series.map((s) => ({ row: seriesRow(s, agencyId(s.agencySlug)), insertOnly: PUBLISH })),
  });
  steps.push(series.report);
  const seriesId = (agency: string, slug: string | null) => (slug ? (series.ids.get(`${agencyId(agency)}|${slug}`) ?? null) : null);

  const classes = await sync(db, {
    table: "gov_job_classes",
    keyColumns: ["agency_id", "class_key"],
    stale: "retire",
    planned: records.classes.map((c) => ({
      row: classRow(c, {
        agencyId: agencyId(c.agencySlug),
        documentId: docId(c.agencySlug, c.sourceDocumentId),
        seriesId: seriesId(c.agencySlug, c.seriesSlug),
      }),
      insertOnly: PUBLISH,
    })),
  });
  steps.push(classes.report);
  const classId = (agency: string, key: string) => {
    const id = classes.ids.get(`${agencyId(agency)}|${key}`);
    if (!id) throw new Error(`gov_job_classes: no row for ${agency}/${key}`);
    return id;
  };

  steps.push(
    (
      await sync(db, {
        table: "gov_class_pay",
        keyColumns: ["class_id", "position"],
        stale: "delete",
        planned: records.variants.map((v) => ({
          row: variantRow(v, {
            agencyId: agencyId(v.agencySlug),
            classId: classId(v.agencySlug, v.classKey),
            documentId: docId(v.agencySlug, v.sourceDocumentId),
          }),
          insertOnly: PUBLISH,
        })),
      })
    ).report,
  );

  steps.push(
    (
      await sync(db, {
        table: "gov_class_career_types",
        keyColumns: ["class_id", "career_type_slug"],
        readColumns: ["review_status"],
        stale: (r) => r.review_status === "unreviewed",
        planned: records.links.map((l) => {
          const careerTypeId = careerTypeIds.get(l.careerTypeSlug) ?? null;
          if (!careerTypeId) missingCareerTypes.add(l.careerTypeSlug);
          return {
            row: linkRow(l, { agencyId: agencyId(l.agencySlug), classId: classId(l.agencySlug, l.classKey), careerTypeId }),
            insertOnly: { published: true, review_status: l.reviewStatus },
          };
        }),
      })
    ).report,
  );

  steps.push(
    (
      await sync(db, {
        table: "gov_ladder_edges",
        keyColumns: ["from_class_id", "to_class_id"],
        readColumns: ["review_status"],
        stale: (r) => r.review_status === "proposed",
        planned: records.edges.map((e) => ({
          row: edgeRow(e, {
            agencyId: agencyId(e.agencySlug),
            fromId: classId(e.agencySlug, e.fromKey),
            toId: classId(e.agencySlug, e.toKey),
            seriesId: seriesId(e.agencySlug, e.seriesSlug),
          }),
          insertOnly: { published: e.published, review_status: e.reviewStatus },
        })),
      })
    ).report,
  );

  steps.push(
    (
      await sync(db, {
        table: "gov_starter_series",
        keyColumns: ["slug"],
        stale: "delete",
        planned: records.starter.map((s) => ({ row: starterRow(s), insertOnly: PUBLISH })),
      })
    ).report,
  );

  return { steps, missingEmployers: [...missingEmployers].sort(), missingCareerTypes: [...missingCareerTypes].sort() };
}

export function formatGovSeedReport(report: GovSeedReport): string {
  const lines = report.steps.map(
    (s) =>
      `  ${s.table.padEnd(24)} planned ${String(s.planned).padStart(5)}  inserted ${String(s.inserted).padStart(5)}  updated ${String(s.updated).padStart(5)}  unchanged ${String(s.unchanged).padStart(5)}  deleted ${String(s.deleted).padStart(4)}  retired ${String(s.retired).padStart(4)}`,
  );
  if (report.missingEmployers.length) lines.push(`  employers not found (agency stored without employer_id): ${report.missingEmployers.join(", ")}`);
  if (report.missingCareerTypes.length) lines.push(`  career types not in career_types (links stored by slug only): ${report.missingCareerTypes.join(", ")}`);
  return lines.join("\n");
}
