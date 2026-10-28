/**
 * Helpers for the seed and import tests: the SQL executor over PGlite as the service role, and
 * row counts per seeded table. The database comes from supabase/tests/db.ts (real migrations).
 */
import type { PGlite } from "@electric-sql/pglite";
import { asService } from "../../supabase/tests/db";
import { createSqlExecutor } from "./sql-executor";
import type { SeedExecutor } from "./executor";
import type { SeedReport, StepReport } from "./run";

export const SEEDED_TABLES = [
  "industries",
  "institutions",
  "career_types",
  "pathway_steps",
  "employers",
  "employer_career_types",
  "memberships",
  "featured_placements",
] as const;

export function serviceExecutor(db: PGlite): SeedExecutor {
  return createSqlExecutor((sql, params) => asService(db, (tx) => tx.query<Record<string, unknown>>(sql, params)));
}

export async function tableCounts(db: PGlite): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of SEEDED_TABLES) out[t] = (await db.query<{ n: number }>(`select count(*)::int as n from public.${t}`)).rows[0]!.n;
  return out;
}

export async function duplicates(db: PGlite): Promise<string[]> {
  const checks = [
    "select 'employers ' || slug as d from public.employers group by slug having count(*) > 1",
    "select 'career_types ' || slug as d from public.career_types group by slug having count(*) > 1",
    "select 'memberships ' || employer_id as d from public.memberships group by employer_id having count(*) > 1",
    "select 'featured ' || employer_id as d from public.featured_placements group by employer_id having count(*) > 1",
    "select 'links ' || employer_id || career_type_id as d from public.employer_career_types group by employer_id, career_type_id having count(*) > 1",
  ];
  const out: string[] = [];
  for (const sql of checks) out.push(...(await db.query<{ d: string }>(sql)).rows.map((r) => r.d));
  return out;
}

export function stepOf(report: SeedReport, name: string): StepReport {
  const s = report.steps.find((x) => x.step === name);
  if (!s) throw new Error(`no ${name} step`);
  return s;
}

/** Rows inserted, updated or deleted, across the given steps (all steps by default). */
export function writes(report: SeedReport, steps?: readonly string[]): number {
  return report.steps
    .filter((s) => !steps || steps.includes(s.step))
    .reduce((n, s) => n + s.inserted + s.updated + s.deleted, 0);
}
