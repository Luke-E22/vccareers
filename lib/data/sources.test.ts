/**
 * The rules in data/sources/README.md, enforced: every number a career type file carries is
 * re-derived here from the extracts in data/sources/ (EDD OEWS, EDD projections, O*NET), and
 * each extract row is checked against its own arithmetic. A refresh that changes an extract
 * without re-deriving the career type files fails here, naming the file and field.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DATA = fileURLToPath(new URL("../../data", import.meta.url));
const read = <T>(rel: string): T => JSON.parse(readFileSync(`${DATA}/${rel}`, "utf8")) as T;

type RiasecKey = "r" | "i" | "a" | "s" | "e" | "c";
const RIASEC_KEYS: readonly RiasecKey[] = ["r", "i", "a", "s", "e", "c"];
type Riasec = Record<RiasecKey, number>;

interface OewsRow {
  published: boolean;
  title: string | null;
  plan_slugs: string[];
  median_hourly: number | null;
  median_annual: number | null;
  pct25_hourly: number | null;
  pct25_annual: number | null;
}
interface ProjectionRow {
  title: string | null;
  plan_slugs: string[];
  base_employment_2023: number | null;
  projected_employment_2033: number | null;
  numeric_change: number;
  pct_change: number;
  exits: number;
  transfers: number;
  total_openings: number;
  annual_openings: number;
  typical_entry_education: string | null;
  typical_ojt: string | null;
  education_level?: string | null;
  paid_training?: boolean;
  in_demand?: boolean;
}
interface Extract<Row> {
  release: string;
  as_of: string;
  rows: Record<string, Row>;
}
interface Oews extends Extract<OewsRow> {
  pay_source_text: string;
}
interface Projections extends Extract<ProjectionRow> {
  years: number;
  openings_source_text: string;
  rules: { education_level: Record<string, string> };
}
interface Onet extends Extract<{ riasec: Riasec | null }> {
  license: { attribution_modified: string };
  career_type_map: Record<string, { onet_codes: string[]; riasec: Riasec; riasec_source: string; edd_code?: string }>;
}
interface CareerTypeFile {
  slug: string;
  onet_codes: string[];
  riasec: Riasec | null;
  riasec_source: string | null;
  education_level: string;
  paid_training: boolean;
  median_pay_annual: number | null;
  entry_pay_annual: number | null;
  pay_source: string | null;
  pay_as_of: string | null;
  openings_annual: number | null;
  openings_source: string | null;
  openings_as_of: string | null;
  in_demand: boolean;
  in_demand_basis: string | null;
  published: boolean;
  pathway_steps: unknown[];
}

const oews = read<Oews>("sources/edd-oews.json");
const projections = read<Projections>("sources/edd-projections.json");
const onet = read<Onet>("sources/onet.json");
const plan = read<{ career_types: { slug: string; hold?: boolean }[] }>("career-types.plan.json");
/** Built but kept off the site until their employers land (plan `hold`). */
const held = new Set(plan.career_types.filter((p) => p.hold).map((p) => p.slug));
const careerTypes = readdirSync(`${DATA}/career-types`)
  .filter((f) => f.endsWith(".json"))
  .map((f) => read<CareerTypeFile>(`career-types/${f}`));

/** README: training that pays you while you learn. */
const PAID_TRAINING = ["Apprenticeship", "Long-term on-the-job training", "Moderate-term on-the-job training"];
const UNPAID_TRAINING = ["None", "Short-term on-the-job training", "Internship/residency"];
const round2 = (x: number) => Math.round(x * 100) / 100;
/** "29-1141.00" -> "29-1141" (EDD publishes SOC codes; O*NET adds a two-digit suffix). */
const soc = (onetCode: string) => onetCode.slice(0, 7);

const allJobs = projections.rows["00-0000"];
if (!allJobs?.base_employment_2023) throw new Error("edd-projections.json has no 00-0000 (all occupations) row");
const allJobsRatio = allJobs.numeric_change / allJobs.base_employment_2023;

function inDemand(row: ProjectionRow): boolean {
  if (!row.base_employment_2023) return false;
  return row.numeric_change / row.base_employment_2023 >= allJobsRatio && row.annual_openings >= 50;
}

describe("data/sources extracts", () => {
  it("projection rows add up (openings = exits + transfers + change; annual = total / years)", () => {
    const problems: string[] = [];
    for (const [code, row] of Object.entries(projections.rows)) {
      if (row.base_employment_2023 === null || row.projected_employment_2033 === null) continue;
      if (row.projected_employment_2033 - row.base_employment_2023 !== row.numeric_change) problems.push(`${code} numeric_change`);
      if (row.exits + row.transfers + row.numeric_change !== row.total_openings) problems.push(`${code} total_openings`);
      if (Math.round(row.total_openings / projections.years) !== row.annual_openings) problems.push(`${code} annual_openings`);
      if (round2((row.numeric_change / row.base_employment_2023) * 100) !== row.pct_change) problems.push(`${code} pct_change`);
    }
    expect(problems).toEqual([]);
  });

  it("projection rows carry the education, paid training and in-demand values the rules give", () => {
    const problems: string[] = [];
    for (const [code, row] of Object.entries(projections.rows)) {
      if (code === "00-0000") continue;
      const education = row.typical_entry_education ? (projections.rules.education_level[row.typical_entry_education] ?? null) : null;
      if ((row.education_level ?? null) !== education) problems.push(`${code} education_level ${row.education_level} vs ${education}`);
      expect([...PAID_TRAINING, ...UNPAID_TRAINING], `${code} typical_ojt`).toContain(row.typical_ojt);
      if (row.paid_training !== PAID_TRAINING.includes(row.typical_ojt ?? "")) problems.push(`${code} paid_training`);
      if (row.in_demand !== inDemand(row)) problems.push(`${code} in_demand`);
    }
    expect(problems).toEqual([]);
  });

  it("OEWS annual wages match hourly x 2,080 within $25 (EDD rounding)", () => {
    const problems: string[] = [];
    for (const [code, row] of Object.entries(oews.rows)) {
      if (!row.published) continue;
      for (const [h, a] of [["median_hourly", "median_annual"], ["pct25_hourly", "pct25_annual"]] as const) {
        const hourly = row[h];
        const annual = row[a];
        if (hourly !== null && annual !== null && Math.abs(hourly * 2080 - annual) > 25) problems.push(`${code} ${a}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("O*NET carries the CC BY 4.0 attribution for modified data", () => {
    expect(onet.license.attribution_modified).toContain("Used under the CC BY 4.0 license");
    expect(onet.license.attribution_modified).toContain("O*NET 31.0 Database");
  });
});

describe.each(careerTypes.map((ct) => [ct.slug, ct] as const))("career-types/%s.json", (_slug, ct) => {
  const first = ct.onet_codes[0];
  // EDD sometimes publishes one combined code where O*NET has several; career_type_map names it.
  const code = onet.career_type_map[ct.slug]?.edd_code ?? (first ? soc(first) : "");

  it("riasec is the O*NET OI value (or the unweighted mean of its codes, to 2 decimals)", () => {
    const rows = ct.onet_codes.map((c) => onet.rows[c]?.riasec ?? null);
    expect(rows.every((r) => r !== null), "every onet_codes entry has an O*NET riasec").toBe(true);
    const expected = Object.fromEntries(
      RIASEC_KEYS.map((k) => [k, round2(rows.reduce((sum, r) => sum + (r?.[k] ?? 0), 0) / rows.length)]),
    );
    expect(ct.riasec).toEqual(expected);
    expect(ct.riasec_source).toBe(onet.career_type_map[ct.slug]?.riasec_source);
  });

  it("median and entry pay are the OEWS median and 25th percentile of the first code", () => {
    const row = oews.rows[code];
    expect(row, `edd-oews.json row ${code}`).toBeDefined();
    expect(row?.plan_slugs).toContain(ct.slug);
    expect(ct.median_pay_annual).toBe(row?.published ? row.median_annual : null);
    expect(ct.entry_pay_annual).toBe(row?.published ? row.pct25_annual : null);
    if (ct.median_pay_annual !== null) {
      expect(ct.pay_as_of).toBe(oews.as_of);
      expect(ct.pay_source?.startsWith(oews.pay_source_text.split(";")[0] ?? "")).toBe(true);
      expect(ct.pay_source).toContain("25th percentile");
    }
  });

  it("openings, in_demand, education_level and paid_training follow the projection rules for the first code", () => {
    const row = projections.rows[code];
    expect(row, `edd-projections.json row ${code}`).toBeDefined();
    if (!row) return;
    expect(row.plan_slugs).toContain(ct.slug);
    expect(ct.openings_annual).toBe(row.annual_openings);
    expect(ct.openings_as_of).toBe(projections.as_of);
    expect(ct.openings_source?.startsWith(projections.openings_source_text)).toBe(true);
    expect(ct.in_demand).toBe(inDemand(row));
    expect(ct.in_demand_basis).toContain(String(row.annual_openings));
    for (const other of ct.onet_codes.slice(1)) expect(ct.in_demand_basis, "multi-SOC rule names the other codes").toContain(soc(other));
    const education = row.typical_entry_education ? projections.rules.education_level[row.typical_entry_education] : undefined;
    expect(ct.education_level).toBe(education);
    expect(ct.paid_training).toBe(PAID_TRAINING.includes(row.typical_ojt ?? ""));
  });

  it("pay_source and openings_source follow the README pattern and name the first code", () => {
    // README: "<release text>, SOC <code> <EDD title>[ (notes)]; entry pay is the 25th percentile"
    // and "<projections text>, SOC <code> <EDD title>[ (notes)]".
    const projTitle = projections.rows[code]?.title ?? null;
    const payTitle = oews.rows[code]?.title ?? projTitle;
    const payPrefix = oews.pay_source_text.split(";")[0] ?? "";
    expect(ct.pay_source?.startsWith(`${payPrefix}, SOC ${code} ${payTitle}`), `pay_source: ${ct.pay_source}`).toBe(true);
    if (ct.median_pay_annual !== null) expect(ct.pay_source?.endsWith("; entry pay is the 25th percentile")).toBe(true);
    expect(ct.openings_source?.startsWith(`${projections.openings_source_text}, SOC ${code} ${projTitle}`), `openings_source: ${ct.openings_source}`).toBe(true);
  });

  it("published follows the rule (riasec and 3 or more steps, and not held back in the plan)", () => {
    expect(ct.published).toBe(ct.riasec !== null && ct.pathway_steps.length >= 3 && !held.has(ct.slug));
  });
});
