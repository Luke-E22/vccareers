/**
 * The admin CSV import: the upload is validated with the seed schema, the preview runs the real
 * sweep importer with writes only recorded, and apply runs it for real. Uses the seed files in
 * data/ (the real sweep sample), against the seed snapshot (demo mode) and against PGlite with the
 * real migrations.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { parse } from "csv-parse/sync";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSeedData } from "@/lib/data/seed-load";
import { buildSeedPlan } from "@/scripts/lib/plan";
import { runSeed } from "@/scripts/lib/run";
import { serviceExecutor } from "@/scripts/lib/test-db";
import { createTestDb } from "@/supabase/tests/db";
import { toCsv } from "./csv";
import { employersCsv } from "./employer-csv";
import {
  applySweepImport,
  createRecordingExecutor,
  createSeedSnapshotExecutor,
  parseSweepUpload,
  previewSweepImport,
  restoreFormulaCells,
  summarizeReport,
} from "./import";

vi.mock("server-only", () => ({}));

const DATA = path.join(process.cwd(), "data");
const SWEEP = readFileSync(path.join(DATA, "employers-sweep.csv"), "utf8");
const LINKS = readFileSync(path.join(DATA, "employer-career-types.csv"), "utf8");
const HEADER = SWEEP.split(/\r?\n/)[0]!;

/** The sweep with one cell of one row replaced (by slug and column). */
function withCell(csv: string, slug: string, column: string, value: string): string {
  const rows = parse(csv, { bom: true, relax_column_count: true }) as string[][];
  const header = rows[0]!;
  const col = header.indexOf(column);
  const quote = (c: string) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return rows
    .map((r, i) => (i > 0 && r[0] === slug ? r.map((c, j) => (j === col ? value : c)) : r))
    .map((r) => r.map(quote).join(","))
    .join("\n");
}

const NEW_ROW = [
  "example-new-co",
  "Example New Co",
  "https://example.com",
  "",
  "manufacturing",
  "private",
  "1-49",
  "Oxnard",
  "Oxnard",
  "A fictional test employer.",
  "Test fixture",
  "https://example.com/source",
  "2",
  "",
  "",
  "",
  "'+1 805 555 0100",
  "",
  "",
  "",
].join(",");

describe("restoreFormulaCells", () => {
  it("drops the export's apostrophe in front of formula characters only", () => {
    const csv = "a,b,c\n'+1 805,'=x,'plain\n\"'@y\",z,\n";
    expect(restoreFormulaCells(csv)).toBe("a,b,c\n+1 805,=x,'plain\n@y,z,\n");
    expect(restoreFormulaCells("a,b\n1,2\n")).toBe("a,b\n1,2\n");
  });

  it("restores each item of a list column, and only there", () => {
    const csv = "slug,cities,summary\nx,\"Ventura;'-Oxnard\",\"a;'=b\"\n";
    expect(restoreFormulaCells(csv)).toBe("slug,cities,summary\nx,\"Ventura;-Oxnard\",\"a;'=b\"\n");
  });

  it("round-trips an exported list cell", () => {
    const exported = toCsv(["slug", "cities"], [{ slug: "x", cities: ["Ventura", "+Oxnard"] }]);
    expect(restoreFormulaCells(exported)).toBe("slug,cities\nx,\"Ventura;+Oxnard\"\n");
  });
});

describe("parseSweepUpload", () => {
  it("validates the real sweep with no errors", () => {
    const parsed = parseSweepUpload({ employersCsv: SWEEP, linksCsv: LINKS });
    expect(parsed.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(parsed.plan.employers.length).toBeGreaterThanOrEqual(20);
    expect(parsed.plan.employerCareerTypes.length).toBeGreaterThan(0);
    // members.json still makes Curri a member in the plan, as in npm run import:sweep.
    expect(parsed.plan.employers.find((e) => e.slug === "curri")?.status).toBe("member");
  });

  it("rejects a row without a source_url and keeps the rest", () => {
    const parsed = parseSweepUpload({ employersCsv: withCell(SWEEP, "haas-automation", "source_url", "") });
    expect(parsed.data.rejectedSweepRows.map((r) => r.slug)).toEqual(["haas-automation"]);
    expect(parsed.plan.employers.some((e) => e.slug === "haas-automation")).toBe(false);
  });

  it("reports a file with a missing column", () => {
    const parsed = parseSweepUpload({ employersCsv: "slug,name\nexample-co,Example Co\n" });
    expect(parsed.issues.some((i) => i.level === "error" && /header is missing/.test(i.message))).toBe(true);
    expect(parsed.plan.employers).toEqual([]);
  });
});

describe("previewSweepImport against the seed files (demo mode)", () => {
  const snapshot = () => createSeedSnapshotExecutor(loadSeedData(DATA));

  it("finds nothing to change in the sweep as it is, and leaves the member alone", async () => {
    const preview = await previewSweepImport(parseSweepUpload({ employersCsv: SWEEP, linksCsv: LINKS }), snapshot());
    expect(preview.inserts).toEqual([]);
    expect(preview.updates).toEqual([]);
    expect(preview.protected.map((p) => [p.slug, p.status])).toEqual([["curri", "member"]]);
    expect(preview.unchanged.length).toBe(preview.inserts.length + preview.updates.length + preview.unchanged.length);
    expect(preview.links.inserted).toBe(0);
    expect(preview.rejected).toEqual([]);
    expect(preview.errors).toEqual([]);
    expect(preview.canApply).toBe(true);
  });

  it("lists an insert, an update with its changed columns, and a rejected row", async () => {
    let csv = withCell(SWEEP, "haas-automation", "summary", "Builds CNC machine tools in Oxnard (edited).");
    csv = withCell(csv, "curri", "summary", "An edit the importer must not apply to a member.");
    csv = `${csv}\n${NEW_ROW}\n${["bad-row", "Bad Row", "", "", "", "", "", "", "", "", "Test", "", "", "", "", "", "", "", "", ""].join(",")}\n`;
    const preview = await previewSweepImport(parseSweepUpload({ employersCsv: csv }), snapshot());
    expect(preview.inserts).toEqual([{ slug: "example-new-co", name: "Example New Co", published: true }]);
    expect(preview.updates).toEqual([{ slug: "haas-automation", name: "Haas Automation", published: true, changes: ["summary"] }]);
    expect(preview.protected.map((p) => p.slug)).toEqual(["curri"]);
    expect(preview.rejected).toEqual([expect.objectContaining({ slug: "bad-row", reasons: [expect.stringMatching(/source_url/)] })]);
    expect(preview.errors).toEqual([]);
    expect(preview.canApply).toBe(true);
  });

  it("cannot apply a file with a missing column", async () => {
    const preview = await previewSweepImport(parseSweepUpload({ employersCsv: `${HEADER.split(",").slice(0, 5).join(",")}\n` }), snapshot());
    expect(preview.canApply).toBe(false);
    expect(preview.errors.join(" ")).toMatch(/header is missing/);
  });

  it("re-imports the admin CSV export with nothing to change (the extra columns are ignored)", async () => {
    const { listAdminEmployers } = await import("@/lib/data/admin-employers");
    const page = await listAdminEmployers({ id: "x", email: "admin@example.com" }, { q: "", status: null, outreach: null }, { perPage: null });
    expect(page.seed).toBe(true);
    const preview = await previewSweepImport(parseSweepUpload({ employersCsv: employersCsv(page.items) }), snapshot());
    expect(preview.errors).toEqual([]);
    expect(preview.rejected).toEqual([]);
    expect(preview.inserts).toEqual([]);
    expect(preview.updates).toEqual([]);
    expect(preview.warnings.some((w) => /unknown columns/.test(w))).toBe(true);
  });

  it("never writes through the recording executor", async () => {
    const recorder = createRecordingExecutor(snapshot());
    const parsed = parseSweepUpload({ employersCsv: `${SWEEP.trimEnd()}\n${NEW_ROW}\n` });
    await applySweepImport(parsed, recorder);
    expect(recorder.writes.map((w) => [w.kind, w.table])).toEqual([["insert", "employers"]]);
  });
});

describe("preview and apply on PGlite (real migrations)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createTestDb();
    await runSeed(buildSeedPlan(loadSeedData(DATA)), serviceExecutor(db));
  }, 60_000);
  afterAll(() => db.close());

  it("previews without writing, then applies, and a second preview finds nothing left", async () => {
    const csv = `${withCell(withCell(SWEEP, "haas-automation", "summary", "Builds CNC machine tools in Oxnard (edited)."), "curri", "name", "Renamed Curri")}\n${NEW_ROW}\n`;
    const parsed = parseSweepUpload({ employersCsv: csv });
    const before = await db.query<{ n: number }>("select count(*)::int as n from public.employers");

    const preview = await previewSweepImport(parsed, serviceExecutor(db));
    expect(preview.inserts.map((i) => i.slug)).toEqual(["example-new-co"]);
    expect(preview.updates.map((u) => [u.slug, u.changes])).toEqual([["haas-automation", ["summary"]]]);
    expect(preview.protected.map((p) => p.slug)).toEqual(["curri"]);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.employers")).rows[0]!.n).toBe(before.rows[0]!.n);

    const report = await applySweepImport(parsed, serviceExecutor(db));
    expect(summarizeReport(report).employers).toEqual({ inserted: 1, updated: 1, unchanged: preview.unchanged.length, skipped: 1 });
    const rows = await db.query<{ slug: string; name: string; summary: string; status: string; contact_phone: string | null }>(
      "select slug, name, summary, status, contact_phone from public.employers where slug in ('haas-automation', 'curri', 'example-new-co') order by slug",
    );
    expect(rows.rows).toEqual([
      expect.objectContaining({ slug: "curri", name: "Curri", status: "member" }),
      expect.objectContaining({ slug: "example-new-co", status: "basic", contact_phone: "+1 805 555 0100" }),
      expect.objectContaining({ slug: "haas-automation", summary: "Builds CNC machine tools in Oxnard (edited)." }),
    ]);

    const again = await previewSweepImport(parseSweepUpload({ employersCsv: csv }), serviceExecutor(db));
    expect(again.inserts).toEqual([]);
    expect(again.updates).toEqual([]);
  }, 60_000);
});
