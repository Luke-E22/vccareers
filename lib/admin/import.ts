/**
 * CSV import on /admin/employers/import (SPEC 10.5, 11): the same sweep importer the CLI runs
 * (scripts/import-sweep.ts: scripts/lib/run.ts runSweepImport), the same validation (the seed
 * schema in lib/data/seed-load.ts), and a preview first.
 *
 * - parseSweepUpload validates an uploaded employers-sweep.csv (and optionally an
 *   employer-career-types.csv) against the seed files in data/ (industries, career types,
 *   members.json and featured.json), exactly as `npm run import:sweep` would.
 * - previewSweepImport runs the importer against a recording executor: reads go to the real
 *   database (or the seed files in demo mode), writes are only recorded. The preview lists the
 *   rows to insert, the rows to update (with the changed columns), the rows left alone (member,
 *   lapsed, hidden or claimed: the importer never downgrades them) and the rejected rows.
 * - applySweepImport runs it for real.
 *
 * Server only in practice (reads data/ with fs), but has no server-only import so tests can run it.
 */
import path from "node:path";
import { parse } from "csv-parse/sync";
import { parseSeedFiles, readSeedFiles, SEED_FILES, type SeedData } from "@/lib/data/seed-load";
import { seedId } from "@/lib/data/seed-model";
import type { SeedIssue } from "@/lib/data/seed-schema";
import type { DbRow, DeleteWhere, InFilter, Row, SeedExecutor, SeedTable } from "@/scripts/lib/executor";
import { buildSeedPlan, type SeedPlan } from "@/scripts/lib/plan";
import { runSweepImport, sameValue, type SeedReport, type StepReport } from "@/scripts/lib/run";
import { restoreFormula } from "./csv";

/** Upload limit per file (Server Actions take 2 MB in all, next.config.ts). */
export const MAX_IMPORT_BYTES = 900_000;

export interface SweepUpload {
  employersCsv: string;
  linksCsv?: string | null;
}

export type SweepImportPlan = Pick<SeedPlan, "employers" | "employerCareerTypes" | "featured">;

export interface ParsedSweep {
  data: SeedData;
  plan: SweepImportPlan;
  /** Issues in the two uploaded files only. */
  issues: SeedIssue[];
}

// ---------------------------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------------------------

const QUOTE_NEEDED = /[",;\t\r\n]/;
const NEUTRALIZED_CELL = /(?:^|[,;\r\n"])'[=+\-@\t\r]/;
/** Columns whose cells are ";" lists: the export neutralizes each item (lib/admin/csv.ts). */
const LIST_COLUMNS = new Set(["cities", "region", "career_types"]);

function quote(cell: string): string {
  return QUOTE_NEEDED.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

/**
 * Drops the apostrophe our CSV export puts in front of cells that start with =, +, -, @, a tab or
 * a carriage return (lib/admin/csv.ts), so "'+1 805 555 0100" imports as "+1 805 555 0100". Text
 * with no such cell is returned as is; a file that does not parse is returned as is too, and the
 * seed parser reports it.
 */
export function restoreFormulaCells(text: string): string {
  if (!NEUTRALIZED_CELL.test(text)) return text;
  let records: string[][];
  try {
    records = parse(text, { bom: true, relax_column_count: true, skip_empty_lines: false }) as string[][];
  } catch {
    return text;
  }
  const header = (records[0] ?? []).map((h) => h.replace(/^\uFEFF/, "").trim());
  const restoreCell = (cell: string, column: number) =>
    LIST_COLUMNS.has(header[column] ?? "") ? cell.split(";").map(restoreFormula).join(";") : restoreFormula(cell);
  return `${records.map((r) => (r.length === 1 && r[0] === "" ? "" : r.map((c, i) => quote(restoreCell(c, i))).join(","))).join("\n")}\n`;
}

/** Validates an upload with the seed schema against the seed files in `dataDir` (default <cwd>/data). */
export function parseSweepUpload(upload: SweepUpload, dataDir: string = path.join(process.cwd(), "data")): ParsedSweep {
  const base = readSeedFiles(dataDir);
  const links = upload.linksCsv && upload.linksCsv.trim() ? upload.linksCsv : null;
  const data = parseSeedFiles({
    ...base,
    sweep: { name: SEED_FILES.sweep, text: restoreFormulaCells(upload.employersCsv) },
    employerCareerTypes: links ? { name: SEED_FILES.employerCareerTypes, text: restoreFormulaCells(links) } : null,
    sources: [],
  });
  const plan = buildSeedPlan(data);
  const files = new Set<string>([SEED_FILES.sweep, SEED_FILES.employerCareerTypes]);
  return {
    data,
    plan: { employers: plan.employers, employerCareerTypes: plan.employerCareerTypes, featured: plan.featured },
    issues: data.issues.filter((i) => files.has(i.file)),
  };
}

// ---------------------------------------------------------------------------------------------
// Executors
// ---------------------------------------------------------------------------------------------

export interface RecordedWrite {
  kind: "insert" | "upsert" | "update" | "delete";
  table: SeedTable;
  rows: readonly Row[];
  id?: string;
  where?: DeleteWhere;
}

export interface RecordingExecutor extends SeedExecutor {
  readonly writes: RecordedWrite[];
  /** Every row a select returned from the base executor, by table. */
  selected(table: SeedTable): DbRow[];
}

function matchesFilter(row: Readonly<Record<string, unknown>>, filter?: InFilter): boolean {
  return !filter || filter.in.includes(String(row[filter.column]));
}

function project(row: Readonly<Record<string, unknown>>, columns: readonly string[]): DbRow {
  return Object.fromEntries(columns.map((c) => [c, row[c] ?? null]));
}

/**
 * Reads pass through to `base`; writes are recorded and never sent. Inserted rows get a
 * placeholder id and show up in later selects, so the importer can resolve new employers' ids for
 * their career type links, as it does in a real run.
 */
export function createRecordingExecutor(base: SeedExecutor): RecordingExecutor {
  const writes: RecordedWrite[] = [];
  const seen = new Map<SeedTable, DbRow[]>();
  const inserted = new Map<SeedTable, DbRow[]>();
  let next = 0;
  return {
    name: `preview of ${base.name}`,
    writes,
    selected: (table) => seen.get(table) ?? [],
    async select(table, columns, filter) {
      const rows = await base.select(table, columns, filter);
      seen.set(table, [...(seen.get(table) ?? []), ...rows]);
      const extra = (inserted.get(table) ?? []).filter((r) => matchesFilter(r, filter)).map((r) => project(r, columns));
      return [...rows, ...extra];
    },
    async insert(table, rows) {
      writes.push({ kind: "insert", table, rows });
      inserted.set(table, [...(inserted.get(table) ?? []), ...rows.map((r) => ({ ...r, id: `preview-${++next}` }))]);
    },
    async upsert(table, rows) {
      writes.push({ kind: "upsert", table, rows });
    },
    async update(table, id, values) {
      writes.push({ kind: "update", table, id, rows: [values] });
    },
    async delete(table, where) {
      writes.push({ kind: "delete", table, rows: [], where });
      return 0;
    },
  };
}

/**
 * A read-only executor over the seed files (demo mode: no database). Rows look like what the seed
 * would have written: the same deterministic ids as the seed store (lib/data/seed-model.ts).
 */
export function createSeedSnapshotExecutor(data: SeedData): SeedExecutor {
  const plan = buildSeedPlan(data);
  const tables: Partial<Record<SeedTable, DbRow[]>> = {
    industries: data.industries.map((i) => ({ id: seedId("industries", i.slug), slug: i.slug })),
    career_types: data.careerTypes.map((ct) => ({ id: seedId("career_types", ct.slug), slug: ct.slug })),
    employers: plan.employers.map((e) => ({
      id: seedId("employers", e.slug),
      claimed_at: null,
      slug: e.slug,
      name: e.name,
      website: e.website,
      careers_url: e.careers_url,
      industry_id: e.industry_slug ? seedId("industries", e.industry_slug) : null,
      sector: e.sector,
      size: e.size,
      hq_city: e.hq_city,
      cities: e.cities,
      summary: e.summary,
      email_domain: e.email_domain,
      source: e.source,
      source_url: e.source_url,
      published: e.published,
      status: e.status,
      ...e.outreach,
    })),
    employer_career_types: plan.employerCareerTypes.map((l) => ({
      id: seedId("employer_career_types", `${l.employer_slug}:${l.career_type_slug}`),
      employer_id: seedId("employers", l.employer_slug),
      career_type_id: seedId("career_types", l.career_type_slug),
      note: l.note,
      source_url: l.source_url,
    })),
  };
  const readOnly = async (): Promise<never> => {
    throw new Error("The seed files are read-only here.");
  };
  return {
    name: "seed files",
    async select(table, columns, filter) {
      return (tables[table] ?? []).filter((r) => matchesFilter(r, filter)).map((r) => project(r, columns));
    },
    insert: readOnly,
    upsert: readOnly,
    update: readOnly,
    delete: readOnly,
  };
}

// ---------------------------------------------------------------------------------------------
// Preview and apply
// ---------------------------------------------------------------------------------------------

export interface PreviewEmployer {
  slug: string;
  name: string;
  published: boolean;
  /** Updates: the sweep columns that change. */
  changes?: string[];
  /** Blank outreach fields the import fills (admin edits are never overwritten). */
  fills?: string[];
  /** Left alone: the listing's status now. */
  status?: string;
}

export interface RejectedPreviewRow {
  line: number;
  slug: string | null;
  name: string | null;
  reasons: string[];
}

export interface ImportPreview {
  inserts: PreviewEmployer[];
  updates: PreviewEmployer[];
  unchanged: PreviewEmployer[];
  /** Member, lapsed, hidden or claimed listings: the importer never touches them. */
  protected: PreviewEmployer[];
  rejected: RejectedPreviewRow[];
  /** Errors that are not one rejected employer row: a missing header, a bad link row. */
  errors: string[];
  warnings: string[];
  links: Pick<StepReport, "inserted" | "updated" | "unchanged" | "skipped" | "notes">;
  /** True when there is something valid to import and no file-level error. */
  canApply: boolean;
}

const EMPLOYER_COMPARE_COLUMNS = [
  "name",
  "website",
  "careers_url",
  "industry_id",
  "sector",
  "size",
  "hq_city",
  "cities",
  "summary",
  "email_domain",
  "source",
  "source_url",
  "published",
] as const;

function issueText(issue: SeedIssue): string {
  return [issue.file, issue.path, issue.message].filter(Boolean).join(": ");
}

const MAX_LISTED_WARNINGS = 50;

/** Runs the importer with writes recorded only, and sorts every row into what would happen to it. */
export async function previewSweepImport(parsed: ParsedSweep, base: SeedExecutor): Promise<ImportPreview> {
  const recorder = createRecordingExecutor(base);
  const report = await runSweepImport(parsed.plan, recorder);

  // The importer reads employers twice: full rows first, then only id and slug. Keep the full ones.
  const existing = new Map<string, DbRow>();
  const slugById = new Map<string, string>();
  for (const r of recorder.selected("employers")) {
    slugById.set(String(r.id), String(r.slug));
    if ("status" in r && !existing.has(String(r.slug))) existing.set(String(r.slug), r);
  }
  const upserted = new Map<string, Row>();
  const fills = new Map<string, string[]>();
  for (const w of recorder.writes) {
    if (w.table !== "employers") continue;
    if (w.kind === "upsert") for (const row of w.rows) upserted.set(String(row.slug), row);
    if (w.kind === "update" && w.id) {
      const slug = slugById.get(w.id);
      if (slug) fills.set(slug, Object.keys(w.rows[0] ?? {}));
    }
  }

  const preview: ImportPreview = {
    inserts: [],
    updates: [],
    unchanged: [],
    protected: [],
    rejected: parsed.data.rejectedSweepRows.map((r) => ({ line: r.line, slug: r.slug, name: r.name, reasons: r.reasons })),
    errors: [],
    warnings: [],
    links: { inserted: 0, updated: 0, unchanged: 0, skipped: 0, notes: [] },
    canApply: false,
  };

  for (const e of parsed.plan.employers) {
    const item: PreviewEmployer = { slug: e.slug, name: e.name, published: e.published };
    const current = existing.get(e.slug);
    const filled = fills.get(e.slug);
    if (filled && filled.length > 0) item.fills = filled;
    if (!current) preview.inserts.push(item);
    else if (current.status !== "basic" || (current.claimed_at !== null && current.claimed_at !== undefined && current.claimed_at !== "")) {
      preview.protected.push({ ...item, status: String(current.status) });
    } else if (upserted.has(e.slug)) {
      const row = upserted.get(e.slug)!;
      item.changes = EMPLOYER_COMPARE_COLUMNS.filter((c) => !sameValue(row[c], current[c]));
      preview.updates.push(item);
    } else preview.unchanged.push(item);
  }

  const linkStep = report.steps[1];
  if (linkStep) {
    preview.links = { inserted: linkStep.inserted, updated: linkStep.updated, unchanged: linkStep.unchanged, skipped: linkStep.skipped, notes: linkStep.notes };
  }

  const rejectedLines = new Set(preview.rejected.map((r) => `line ${r.line}`));
  for (const issue of parsed.issues) {
    // "line 3", "line 3.summary", "line 3 confirm": the row the issue is on.
    const line = /^line (\d+)/.exec(issue.path)?.[1];
    if (issue.level === "error") {
      if (issue.file === SEED_FILES.sweep && line && rejectedLines.has(`line ${line}`)) continue;
      preview.errors.push(issueText(issue));
    } else if (preview.warnings.length < MAX_LISTED_WARNINGS) preview.warnings.push(issueText(issue));
  }
  const fileLevel = parsed.issues.some(
    (i) => i.level === "error" && (i.path === "" || (i.path === "line 1" && /header|empty|not valid CSV/.test(i.message))),
  );
  preview.canApply = !fileLevel && parsed.plan.employers.length + parsed.plan.employerCareerTypes.length > 0;
  return preview;
}

/** The real run. Returns the importer's report (scripts/lib/run.ts formatReport prints it). */
export async function applySweepImport(parsed: ParsedSweep, executor: SeedExecutor): Promise<SeedReport> {
  return runSweepImport(parsed.plan, executor);
}

/** "3 inserted, 2 updated, 14 unchanged, 1 skipped" for each step, for the success message and the audit row. */
export function summarizeReport(report: SeedReport): Record<string, Pick<StepReport, "inserted" | "updated" | "unchanged" | "skipped">> {
  return Object.fromEntries(
    report.steps.map((s) => [s.step, { inserted: s.inserted, updated: s.updated, unchanged: s.unchanged, skipped: s.skipped }]),
  );
}
