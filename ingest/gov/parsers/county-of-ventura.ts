/**
 * County of Ventura: "Job Code & Salary Listing by Job Title" (classsalary.pdf), the HR system
 * report ZVHR0001 that County HR regenerates every pay period. One classification plan covers the
 * County departments, the Fire Protection District (VCPFA and MGMT fire units) and the Sheriff
 * (VCDSA and MGMT sheriff units); all of them are kept.
 *
 * Layout (pdfjs-dist, survey copy Pay Period 2026-20, 30 pages). Pages are recognised by content:
 * - cover page;
 * - union legend: two side-by-side tables (union, "barg unit / union code", description) and the
 *   FLSA key "N = Nonexempt (hourly rates)", "P = Professional/Exempt (biweekly rates)";
 * - Market Based Premium Pay notes (not parsed into pay; their codes are listed under confirm);
 * - the report: fixed-width monospace rows of job code, description (abbreviated by the report to
 *   30 characters), at will ("Y" or blank), union code, FLSA stat, then six right-aligned amounts:
 *   min and max (biweekly or hourly), approx monthly min and max, approx annual min and max.
 *
 * Rows are rebuilt by position: groupLines joins items on a baseline, and each page's own column
 * header gives the column bounds (text cells by left edge, amounts by right edge).
 *
 * Pay unit: the legend says N rows carry hourly rates and P rows biweekly rates, but fire
 * suppression classes marked N print biweekly rates. The unit is therefore the one whose
 * multiplier (2,080 hours or 26 periods) reproduces the printed annual figures to the cent; a row
 * whose unit disagrees with its FLSA letter is listed under confirm, and a row that matches neither
 * gets pay null. Annual figures are kept as printed (annual_basis "published").
 *
 * Status is hr_report: Board-adopted pay is in the MOAs and salary resolutions at
 * https://hr.venturacounty.gov/policies-memorandum.
 */
import { readFile } from "node:fs/promises";
import { getDocument, type AgencyEntry } from "../agencies";
import { buildPay, MAX_RANGE_RATIO, PaySchema, roundCents, type FlsaStatus, type GovClass, type Pay, type PayUnit } from "../contract";
import type { FetchedSource, InboxFile } from "../fetch";
import { collapseWhitespace, employmentTypeFromTitle, parseMoney } from "../normalize";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { columnsFromAnchors, extractPdfItems, groupLines, joinItems, type ColumnSpec, type PdfItem, type PdfLine, type PdfText } from "../pdf";

export const AGENCY_SLUG = "county-of-ventura";
export const DOCUMENT_ID = "classsalary";
/** Where the County's Board-adopted pay lives (MOAs and salary resolutions). */
export const ADOPTION_URL = "https://hr.venturacounty.gov/policies-memorandum";

/** Hours per year the report uses for hourly rows (annual = hourly x 2,080; checked on every row). */
export const HOURS_PER_YEAR = 2080;
/** Biweekly periods per year (annual = biweekly x 26; checked on every row). */
export const BIWEEKLY_PERIODS = 26;
/** Printed annual figures must equal min/max x 2,080 or x 26 within this many dollars. */
export const CENT_TOLERANCE = 0.011;
/** An annual maximum below this is a nominal or placeholder rate (Commission/Board Members, $1.00/hr). */
export const NOMINAL_ANNUAL_LIMIT = 10_000;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UnionLegendEntry {
  /** Union code as it appears in the report's UNION CODE column ("UPC"). */
  union_code: string;
  /** The "Barg Unit" part of "PC / UPC", or null when the legend leaves it blank ("/ UST"). */
  barg_unit: string | null;
  /** The union heading the code sits under ("SEIU", "MGMT"), or null for "None". */
  union: string | null;
  /** The legend's description ("SEIU Administrative Support"). */
  description: string;
}

export interface ReportHeader {
  /** "2026-20". */
  pay_period: string;
  /** Pay period beginning date, ISO. */
  beginning_date: string;
  ending_date: string;
  issue_date: string | null;
  /** Report run date, ISO. */
  run_date: string | null;
  run_time: string | null;
  /** The header line as printed. */
  text: string;
}

export type PageKind = "cover" | "legend" | "premium_pay" | "report" | "other";

export interface CountyAmounts {
  min: number;
  max: number;
  monthly_min: number;
  monthly_max: number;
  annual_min: number;
  annual_max: number;
}

export interface CountyRow {
  page: number;
  job_code: string;
  description: string;
  at_will: boolean;
  union_code: string;
  flsa: "N" | "P";
  amounts: CountyAmounts;
  raw_row: string;
}

export interface RowProblem {
  page: number;
  raw_row: string;
  reason: string;
  job_code: string | null;
  description: string | null;
}

export interface ClassSalaryParse {
  header: ReportHeader | null;
  /** Report pages whose header differs from the first one. */
  header_mismatches: { page: number; text: string }[];
  legend: Map<string, UnionLegendEntry>;
  legend_problems: string[];
  /** FLSA key as printed on the legend page ("Nonexempt (hourly rates)"). */
  flsa_key: { N: string | null; P: string | null };
  /** Classes listed on the Market Based Premium Pay page: code and the text after it. */
  premium_pay: { code: string; text: string }[];
  page_kinds: Map<number, PageKind>;
  rows: CountyRow[];
  problems: RowProblem[];
  end_of_report: boolean;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const MONTHS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06",
  JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12",
};

/** "13-SEP-2026" -> "2026-09-13"; null when it is not that shape. */
export function parseDdMonYyyy(s: string): string | null {
  const m = /^(\d{2})-([A-Z]{3})-(\d{4})$/.exec(s.trim().toUpperCase());
  if (!m || m[1] === undefined || m[2] === undefined || m[3] === undefined) return null;
  const mm = MONTHS[m[2]];
  if (!mm) return null;
  return `${m[3]}-${mm}-${m[1]}`;
}

/** "09/22/2026" -> "2026-09-22"; null when it is not that shape. */
export function parseMmDdYyyy(s: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  if (!m || m[1] === undefined || m[2] === undefined || m[3] === undefined) return null;
  return `${m[3]}-${m[1]}-${m[2]}`;
}

const HEADER_RE =
  /Pay Period:\s*(\d{4}-\d{2})\s*\(\s*Pay Period:\s*Beginning Date\s+(\d{2}-[A-Z]{3}-\d{4})\s+Ending Date\s+(\d{2}-[A-Z]{3}-\d{4})(?:\s+Issue Date\s+(\d{2}-[A-Z]{3}-\d{4}))?\s*\)\s*(?:Run Date:\s*(\d{2}\/\d{2}\/\d{4}))?/i;

/** The report header from a page's lines, or null when the page has none. */
export function parseReportHeader(lines: readonly PdfLine[]): ReportHeader | null {
  for (const line of lines) {
    const m = HEADER_RE.exec(line.text);
    if (!m || m[1] === undefined || m[2] === undefined || m[3] === undefined) continue;
    const beginning = parseDdMonYyyy(m[2]);
    const ending = parseDdMonYyyy(m[3]);
    if (!beginning || !ending) continue;
    const runTime = lines.map((l) => /Run Time:\s*(\d{2}:\d{2}:\d{2})/.exec(l.text)?.[1]).find((t) => t !== undefined) ?? null;
    return {
      pay_period: m[1],
      beginning_date: beginning,
      ending_date: ending,
      issue_date: m[4] ? parseDdMonYyyy(m[4]) : null,
      run_date: m[5] ? parseMmDdYyyy(m[5]) : null,
      run_time: runTime,
      text: line.text,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Union legend
// ---------------------------------------------------------------------------

/** "PC / UPC", "/ UST", "None"-row "QNU" is handled separately. */
const LEGEND_CODE_RE = /^(?:([A-Z]{2})\s*)?\/\s*([A-Z0-9]{3})$/;
const LEGEND_UNION_RE = /^[A-Za-z]+$/;
const LEGEND_HEADER_WORDS = new Set(["Union", "Description", "VCHRP", "Union Cd", "Barg Unit /"]);

/**
 * Parse the union legend page: two tables side by side, each with a union column, a
 * "barg unit / union code" column and a description column. A union heading applies to the codes
 * on its line and below it until the next heading. The "None" heading's code is printed alone
 * ("QNU"), without the slash.
 */
export function parseUnionLegend(items: readonly PdfItem[], pageWidth: number): { entries: UnionLegendEntry[]; problems: string[] } {
  const entries: UnionLegendEntry[] = [];
  const problems: string[] = [];
  const halves = [items.filter((i) => i.x < pageWidth / 2), items.filter((i) => i.x >= pageWidth / 2)];
  for (const half of halves) {
    const text = (i: PdfItem) => collapseWhitespace(i.str);
    const codes = half.filter((i) => LEGEND_CODE_RE.test(text(i)));
    if (codes.length === 0) continue;
    const codeX = Math.min(...codes.map((i) => i.x));
    const unions = half
      .filter((i) => i.x < codeX - 20 && LEGEND_UNION_RE.test(text(i)) && !LEGEND_HEADER_WORDS.has(text(i)))
      .sort((p, q) => p.y - q.y);
    const descs = half.filter((i) => i.x > codeX + 30 && !LEGEND_CODE_RE.test(text(i)) && !LEGEND_HEADER_WORDS.has(text(i)));
    // The "None" row prints a bare code in the code column ("QNU").
    const bare = half.filter((i) => Math.abs(i.x - codeX) <= 6 && /^[A-Z]{3}$/.test(text(i)));
    for (const item of [...codes, ...bare].sort((p, q) => p.y - q.y)) {
      const m = LEGEND_CODE_RE.exec(text(item));
      const unionCode = m ? m[2] : text(item);
      if (unionCode === undefined) continue;
      const desc = descs.filter((d) => Math.abs(d.y - item.y) <= 3).sort((p, q) => Math.abs(p.y - item.y) - Math.abs(q.y - item.y))[0];
      const heading = unions.filter((u) => u.y <= item.y + 3).at(-1);
      if (!desc) {
        problems.push(`union legend: no description next to "${text(item)}"`);
        continue;
      }
      const union = heading ? text(heading) : null;
      entries.push({
        union_code: unionCode,
        barg_unit: m?.[1] ?? null,
        union: union === null || /^none$/i.test(union) ? null : union,
        description: text(desc),
      });
    }
  }
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.union_code)) problems.push(`union legend: code ${e.union_code} appears twice`);
    seen.add(e.union_code);
  }
  return { entries, problems };
}

/** The bargaining unit name for a union code: the legend description, or null for "No Union Assigned". */
export function bargainingUnitFor(legend: ReadonlyMap<string, UnionLegendEntry>, unionCode: string): string | null {
  const e = legend.get(unionCode);
  if (!e || e.union === null) return null;
  return e.description;
}

// ---------------------------------------------------------------------------
// Report rows
// ---------------------------------------------------------------------------

type TextColumn = "code" | "description" | "at_will" | "union" | "flsa";
type AmountColumn = keyof CountyAmounts;
const AMOUNT_COLUMNS: readonly AmountColumn[] = ["min", "max", "monthly_min", "monthly_max", "annual_min", "annual_max"];

export interface ReportLayout {
  page: number;
  /** Baseline of the second header line; rows are below it. */
  header_y: number;
  description_x: number;
  at_will_x: number;
  union_x: number;
  flsa_x: number;
  flsa_end: number;
  amounts: ColumnSpec[];
}

/**
 * Column bounds from a report page's two header lines ("JOB DESCRIPTION AT UNION FLSA ..." and
 * "CODE WILL CODE STAT MIN MAX MIN MAX MIN MAX"), or null when the page has no such header.
 */
export function reportLayout(lines: readonly PdfLine[]): ReportLayout | null {
  for (let i = 0; i < lines.length; i++) {
    const l1 = lines[i];
    if (!l1) continue;
    const find = (line: PdfLine, s: string) => line.items.find((it) => collapseWhitespace(it.str) === s);
    const job = find(l1, "JOB");
    const desc = find(l1, "DESCRIPTION");
    const at = find(l1, "AT");
    const union = find(l1, "UNION");
    const flsa = find(l1, "FLSA");
    if (!job || !desc || !at || !union || !flsa) continue;
    const l2 = lines.slice(i + 1, i + 3).find((l) => l.page === l1.page && l.items.filter((it) => /^(MIN|MAX)$/.test(it.str.trim())).length === 6);
    if (!l2) continue;
    const anchors = l2.items
      .filter((it) => /^(MIN|MAX)$/.test(it.str.trim()))
      .sort((p, q) => p.x - q.x)
      .map((it, k) => ({ key: AMOUNT_COLUMNS[k] ?? `extra${k}`, x: it.x + it.width / 2 }));
    const flsaEnd = flsa.x + flsa.width + 6;
    return {
      page: l1.page,
      header_y: l2.y,
      description_x: desc.x - 2,
      at_will_x: at.x - 2,
      union_x: union.x - 2,
      flsa_x: flsa.x - 2,
      flsa_end: flsaEnd,
      amounts: columnsFromAnchors(anchors, { x0: flsaEnd }),
    };
  }
  return null;
}

/**
 * Split items into one item per word. The report font is monospace, so a word's x is the item's x
 * plus its character offset times the item's character width. pdfjs sometimes returns neighbouring
 * cells as one item ("UNION FLSA", "26-SEP-2026 Issue Date"); this undoes that.
 */
export function splitWords(items: readonly PdfItem[]): PdfItem[] {
  const out: PdfItem[] = [];
  for (const it of items) {
    if (!/\s/.test(it.str.trim())) {
      out.push(it);
      continue;
    }
    const cw = it.str.length > 0 ? it.width / it.str.length : 0;
    for (const m of it.str.matchAll(/\S+/g)) {
      out.push({ ...it, str: m[0], x: it.x + m.index * cw, width: m[0].length * cw });
    }
  }
  return out;
}

/** A lone "$" (not merged with its amount by groupLines) joined to the item after it. */
function attachLoneDollars(items: readonly PdfItem[]): PdfItem[] {
  const out: PdfItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    const next = items[i + 1];
    if (it.str.trim() === "$" && next && !next.str.trim().startsWith("$")) {
      out.push({ ...next, x: it.x, str: `$${next.str.trim()}`, width: next.x + next.width - it.x });
      i++;
      continue;
    }
    out.push(it);
  }
  return out;
}

export type RowCells = Record<TextColumn, string> & { amounts: Partial<Record<AmountColumn, string[]>>; stray: string[] };

/** Assign a row's items to columns: text by left edge, amounts ("$...") by right edge. */
export function rowCells(line: Pick<PdfLine, "items">, layout: ReportLayout): RowCells {
  const text: Record<TextColumn, PdfItem[]> = { code: [], description: [], at_will: [], union: [], flsa: [] };
  const amounts: Partial<Record<AmountColumn, string[]>> = {};
  const stray: string[] = [];
  for (const it of attachLoneDollars(line.items)) {
    const s = it.str.trim();
    if (s.startsWith("$")) {
      const right = it.x + it.width;
      const col = layout.amounts.find((c) => right >= c.x0 && right < c.x1);
      const key = col?.key as AmountColumn | undefined;
      if (key && AMOUNT_COLUMNS.includes(key)) (amounts[key] ??= []).push(s);
      else stray.push(s);
      continue;
    }
    const x = it.x;
    const col: TextColumn | null =
      x < layout.description_x ? "code"
      : x < layout.at_will_x ? "description"
      : x < layout.union_x ? "at_will"
      : x < layout.flsa_x ? "union"
      : x < layout.flsa_end ? "flsa"
      : null;
    if (col) text[col].push(it);
    else stray.push(s);
  }
  const j = (k: TextColumn) => joinItems(text[k]);
  return { code: j("code"), description: j("description"), at_will: j("at_will"), union: j("union"), flsa: j("flsa"), amounts, stray };
}

const JOB_CODE_RE = /^[0-9A-Z]{5}$/;
const UNION_CODE_RE = /^[0-9A-Z]{3}$/;

/** Turn one report line into a row, or a problem saying what is wrong with it. */
export function parseReportRow(line: PdfLine, layout: ReportLayout): { row: CountyRow } | { problem: RowProblem } {
  const c = rowCells(line, layout);
  const problem = (reason: string) => ({
    problem: { page: line.page, raw_row: line.text, reason, job_code: JOB_CODE_RE.test(c.code) ? c.code : null, description: c.description || null },
  });
  if (!JOB_CODE_RE.test(c.code)) return problem(`job code "${c.code}" is not 5 letters or digits`);
  if (c.description === "") return problem("no description");
  if (c.at_will !== "" && c.at_will !== "Y") return problem(`AT WILL is "${c.at_will}", expected "Y" or blank`);
  if (!UNION_CODE_RE.test(c.union)) return problem(`union code "${c.union}" is not 3 letters or digits`);
  if (c.flsa !== "N" && c.flsa !== "P") return problem(`FLSA stat is "${c.flsa}", expected N or P`);
  if (c.stray.length > 0) return problem(`text outside the columns: ${c.stray.join(" | ")}`);
  const amounts: Partial<CountyAmounts> = {};
  for (const key of AMOUNT_COLUMNS) {
    const cell = c.amounts[key] ?? [];
    if (cell.length !== 1 || cell[0] === undefined) return problem(`${key}: expected one amount, found ${cell.length}`);
    const n = parseMoney(cell[0]);
    if (n === null) return problem(`${key}: cannot read "${cell[0]}"`);
    amounts[key] = n;
  }
  return {
    row: {
      page: line.page,
      job_code: c.code,
      description: c.description,
      at_will: c.at_will === "Y",
      union_code: c.union,
      flsa: c.flsa,
      amounts: amounts as CountyAmounts,
      raw_row: line.text,
    },
  };
}

// ---------------------------------------------------------------------------
// Whole document
// ---------------------------------------------------------------------------

function pageKind(lines: readonly PdfLine[], items: readonly PdfItem[]): PageKind {
  if (reportLayout(lines)) return "report";
  const text = lines.map((l) => l.text).join("\n");
  if (items.some((i) => collapseWhitespace(i.str) === "Union Cd") || /\bVCHRP\b/.test(text)) return "legend";
  if (/Market Based Premium Pay/i.test(text)) return "premium_pay";
  if (/Job Code & Salary/i.test(text)) return "cover";
  return "other";
}

/** Parse the whole PDF: header, legend, premium-pay codes and every report row (or why it was not read). */
export function parseClassSalary(pdf: PdfText): ClassSalaryParse {
  const out: ClassSalaryParse = {
    header: null,
    header_mismatches: [],
    legend: new Map(),
    legend_problems: [],
    flsa_key: { N: null, P: null },
    premium_pay: [],
    page_kinds: new Map(),
    rows: [],
    problems: [],
    end_of_report: false,
  };
  // One item per word, so column assignment does not depend on how pdfjs chunked the text.
  const allLines = groupLines(pdf.items).map((l) => ({ ...l, items: splitWords(l.items) }));
  for (const info of pdf.pages) {
    const lines = allLines.filter((l) => l.page === info.page);
    const items = pdf.items.filter((i) => i.page === info.page);
    const kind = pageKind(lines, items);
    out.page_kinds.set(info.page, kind);

    if (kind === "legend") {
      const { entries, problems } = parseUnionLegend(items, info.width);
      for (const e of entries) if (!out.legend.has(e.union_code)) out.legend.set(e.union_code, e);
      out.legend_problems.push(...problems);
      for (const it of items) {
        const m = /^([NP])\s*=\s*(.+)$/.exec(collapseWhitespace(it.str));
        if (m && (m[1] === "N" || m[1] === "P") && m[2] !== undefined) out.flsa_key[m[1]] = m[2];
      }
      continue;
    }
    if (kind === "premium_pay") {
      for (const l of lines) {
        const m = /^(\d{5})\s+(.+)$/.exec(l.text);
        if (m && m[1] !== undefined && m[2] !== undefined) out.premium_pay.push({ code: m[1], text: m[2] });
      }
      continue;
    }
    if (kind !== "report") continue;

    const layout = reportLayout(lines);
    if (!layout) continue;
    const header = parseReportHeader(lines);
    if (header) {
      if (!out.header) out.header = header;
      else if (header.text !== out.header.text) out.header_mismatches.push({ page: info.page, text: header.text });
    } else {
      out.header_mismatches.push({ page: info.page, text: "(no pay period header)" });
    }
    for (const line of lines) {
      if (line.y <= layout.header_y + 1) continue;
      if (/^=+$/.test(line.text)) continue;
      if (/^End of Report$/i.test(line.text)) {
        out.end_of_report = true;
        continue;
      }
      const r = parseReportRow(line, layout);
      if ("row" in r) out.rows.push(r.row);
      else out.problems.push(r.problem);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pay
// ---------------------------------------------------------------------------

export interface UnitCheck {
  /** The unit whose multiplier reproduces the printed annual min and max, or null when none does. */
  unit: "hourly" | "biweekly" | null;
  /** The unit the FLSA letter implies (legend: N hourly, P biweekly). */
  flsa_unit: "hourly" | "biweekly";
  /** |printed annual - computed| for each candidate unit, larger of min and max. */
  annual_diff: { hourly: number; biweekly: number };
  /** The printed monthly figures equal annual / 12 within the tolerance. */
  monthly_ok: boolean;
}

/** Which unit the printed annual figures imply (min x 2,080 or x 26, to the cent). */
export function checkUnit(row: Pick<CountyRow, "flsa" | "amounts">): UnitCheck {
  const a = row.amounts;
  const diff = (k: number) =>
    Math.max(Math.abs(roundCents(a.min * k) - a.annual_min), Math.abs(roundCents(a.max * k) - a.annual_max));
  const annualDiff = { hourly: roundCents(diff(HOURS_PER_YEAR)), biweekly: roundCents(diff(BIWEEKLY_PERIODS)) };
  const flsaUnit = row.flsa === "N" ? "hourly" : "biweekly";
  const ok = (u: "hourly" | "biweekly") => annualDiff[u] <= CENT_TOLERANCE;
  const unit = ok(flsaUnit) ? flsaUnit : ok(flsaUnit === "hourly" ? "biweekly" : "hourly") ? (flsaUnit === "hourly" ? "biweekly" : "hourly") : null;
  const k = unit === "biweekly" ? BIWEEKLY_PERIODS : HOURS_PER_YEAR;
  const monthlyOk =
    unit !== null &&
    Math.abs(roundCents((a.min * k) / 12) - a.monthly_min) <= CENT_TOLERANCE &&
    Math.abs(roundCents((a.max * k) / 12) - a.monthly_max) <= CENT_TOLERANCE;
  return { unit, flsa_unit: flsaUnit, annual_diff: annualDiff, monthly_ok: monthlyOk };
}

/** Why a row's pay is left null, or null when the pay is usable. */
export function payProblem(row: Pick<CountyRow, "flsa" | "amounts">, check: UnitCheck = checkUnit(row)): string | null {
  const a = row.amounts;
  if (a.min <= 0 || a.max <= 0) return "pay is $0";
  if (a.min > a.max) return `min ${a.min} is above max ${a.max}`;
  if (a.max / a.min > MAX_RANGE_RATIO) {
    return `range ${fmt(a.min)}-${fmt(a.max)} spans ${(a.max / a.min).toFixed(2)}x, beyond the contract guard of ${MAX_RANGE_RATIO}x`;
  }
  if (check.unit === null) {
    return `printed annual ${fmt(a.annual_min)}-${fmt(a.annual_max)} is neither min/max x ${HOURS_PER_YEAR} nor x ${BIWEEKLY_PERIODS}`;
  }
  if (a.annual_max < NOMINAL_ANNUAL_LIMIT) return `nominal rate ${fmt(a.min)}-${fmt(a.max)} ${check.unit} (annual ${fmt(a.annual_max)}), not a pay range`;
  return null;
}

function fmt(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;
}

/** The Pay for a row (annual as printed), or the reason it cannot be built. */
export function rowPay(row: CountyRow, effectiveFrom: string | null): { pay: Pay; check: UnitCheck } | { reason: string; check: UnitCheck } {
  const check = checkUnit(row);
  const problem = payProblem(row, check);
  if (problem !== null || check.unit === null) return { reason: problem ?? "unit unknown", check };
  const unit: PayUnit = check.unit;
  const pay = buildPay({
    min: row.amounts.min,
    max: row.amounts.max,
    unit,
    hours_per_year: HOURS_PER_YEAR,
    effective_from: effectiveFrom,
    published_annual: { min: row.amounts.annual_min, max: row.amounts.annual_max },
  });
  const valid = PaySchema.safeParse(pay);
  if (!valid.success) return { reason: valid.error.issues.map((i) => i.message).join("; "), check };
  return { pay: valid.data, check };
}

// ---------------------------------------------------------------------------
// Classes and the parse result
// ---------------------------------------------------------------------------

const FLSA: Record<"N" | "P", FlsaStatus> = { N: "non_exempt", P: "exempt" };

function rowLabel(r: { job_code: string | null; description: string | null; page: number }): string {
  return `${r.job_code ?? "?"} ${r.description ?? "?"} (p. ${r.page})`;
}

/** Build the ParseResult from a parsed PDF and what was retrieved (no I/O). */
export function buildCountyResult(agency: AgencyEntry, parsed: ClassSalaryParse, retrieved: FetchedSource | InboxFile): ParseResult {
  if (parsed.rows.length === 0) {
    throw new Error("classsalary.pdf: no report rows found; the layout may have changed (no JOB/DESCRIPTION/AT/UNION/FLSA header)");
  }
  const h = parsed.header;
  const confirm: string[] = [];
  let skipped = 0;

  // Source document facts, from the document's own text.
  const notes = [
    'HR system report ZVHR0001 "Job Code & Salary Listing by Job Title"',
    h
      ? `Pay Period ${h.pay_period} (beginning ${h.beginning_date}, ending ${h.ending_date}${h.issue_date ? `, issue date ${h.issue_date}` : ""})` +
        `${h.run_date ? `, run ${h.run_date}${h.run_time ? ` ${h.run_time}` : ""}` : ""}.`
      : "No pay period header found.",
    `Not a Board-adopted schedule: adopted pay is in the MOAs and salary resolutions at ${ADOPTION_URL}.`,
    `FLSA key: N = ${parsed.flsa_key.N ?? "?"}, P = ${parsed.flsa_key.P ?? "?"}; each row's unit is the one that reproduces its printed annual figures (x ${HOURS_PER_YEAR} or x ${BIWEEKLY_PERIODS}).`,
    `Union legend (${parsed.legend.size} codes) maps union codes to bargaining units; it includes the Fire Protection District (VCPFA, MGMT Fire Safety Mgmt) and the Sheriff (VCDSA, MGMT Sheriff Safety Mgmt).`,
    "Titles are abbreviated by the report; annual figures are kept as printed.",
  ].join(" ");
  const doc = sourceDocument(agency, DOCUMENT_ID, retrieved, {
    effective_date: h?.beginning_date ?? null,
    adopted_date: null,
    // The report cites no resolution; the Board-adopted MOAs and salary resolutions are at adoption_url.
    adoption_ref: null,
    adoption_url: ADOPTION_URL,
    status: "hr_report",
    notes,
  });

  confirm.push(
    `[CONFIRM: classsalary.pdf is an HR payroll report (status hr_report), not a Board-adopted schedule; check pay against the MOAs and salary resolutions at ${ADOPTION_URL} before calling it adopted.]`,
    "[CONFIRM: the report abbreviates titles to 30 characters (\"Administrative Srvcs Drctr III\"); take full titles from the County's class specs, joined on the 5-digit job code.]",
  );
  if (!h) confirm.push("[CONFIRM: no pay period header found; effective_date is null.]");
  for (const m of parsed.header_mismatches) confirm.push(`[CONFIRM: page ${m.page} header differs from page 1 of the report: "${m.text}"]`);
  if (!parsed.end_of_report) confirm.push('[CONFIRM: "End of Report" not found; the PDF may be truncated.]');
  if (parsed.flsa_key.N === null || parsed.flsa_key.P === null) confirm.push("[CONFIRM: FLSA key (N/P) not found on the legend page.]");
  if (parsed.legend.size === 0) confirm.push("[CONFIRM: union legend not found; bargaining_unit is null for every class.]");
  for (const p of parsed.legend_problems) confirm.push(`[CONFIRM: ${p}]`);
  for (const kind of ["other"] as const) {
    const pages = [...parsed.page_kinds].filter(([, k]) => k === kind).map(([p]) => p);
    if (pages.length > 0) confirm.push(`[CONFIRM: pages ${pages.join(", ")} were not recognised (not cover, legend, premium pay or report) and were not read.]`);
  }
  if (parsed.premium_pay.length > 0) {
    confirm.push(
      `[CONFIRM: the Market Based Premium Pay page lists ${parsed.premium_pay.length} classes eligible for premium pay on top of their range ` +
        `(${parsed.premium_pay.map((p) => p.code).join(", ")}); their class pay here is the listed range only.]`,
    );
  }

  // Rows the report printed but that are not job classes or could not be read.
  for (const p of parsed.problems) {
    skipped++;
    confirm.push(`[CONFIRM: row not read, ${rowLabel(p)}: ${p.reason}. Raw: "${p.raw_row}"]`);
  }

  const classes: GovClass[] = [];
  const seenCodes = new Map<string, CountyRow>();
  const unitMismatch: string[] = [];
  const monthlyOff: string[] = [];
  const centOff: string[] = [];
  const unknownUnion = new Map<string, string[]>();
  const typeQuestions: string[] = [];
  const confidentialUnits = new Map<string, string[]>();

  for (const row of parsed.rows) {
    const a = row.amounts;
    if (AMOUNT_COLUMNS.every((k) => a[k] === 0)) {
      skipped++;
      confirm.push(`[CONFIRM: skipped ${rowLabel(row)}: listed at $0 for every amount; a payroll status code, not a job class. Raw: "${row.raw_row}"]`);
      continue;
    }
    const prior = seenCodes.get(row.job_code);
    if (prior) {
      skipped++;
      confirm.push(`[CONFIRM: job code ${row.job_code} appears twice (p. ${prior.page} "${prior.description}" and p. ${row.page} "${row.description}"); the second row was skipped. Raw: "${row.raw_row}"]`);
      continue;
    }
    seenCodes.set(row.job_code, row);

    const built = rowPay(row, h?.beginning_date ?? null);
    const pay = "pay" in built ? built.pay : null;
    if (!("pay" in built)) confirm.push(`[CONFIRM: pay left null for ${rowLabel(row)}: ${built.reason}. Raw: "${row.raw_row}"]`);
    if (built.check.unit !== null && built.check.unit !== built.check.flsa_unit) {
      unitMismatch.push(`${row.job_code} ${row.description}`);
    }
    if (built.check.unit !== null && !built.check.monthly_ok) monthlyOff.push(`${row.job_code} ${row.description}`);
    if (built.check.unit !== null && built.check.annual_diff[built.check.unit] > 0) {
      centOff.push(`${row.job_code} ${row.description} (${fmt(built.check.annual_diff[built.check.unit])})`);
    }

    const legendEntry = parsed.legend.get(row.union_code);
    if (!legendEntry) unknownUnion.set(row.union_code, [...(unknownUnion.get(row.union_code) ?? []), `${row.job_code} ${row.description}`]);
    const fromTitle = employmentTypeFromTitle(row.description);
    if (fromTitle === "per_diem" || fromTitle === "temporary") typeQuestions.push(`${row.job_code} ${row.description} (${fromTitle})`);
    const bargainingUnit = bargainingUnitFor(parsed.legend, row.union_code);
    // The legend's own unit name says so ("MGMT Confidential Clerical"); "-C"/"-CC" titles are all in it.
    const confidential = bargainingUnit !== null && /\bconfidential\b/i.test(bargainingUnit);
    if (confidential) confidentialUnits.set(row.union_code, [...(confidentialUnits.get(row.union_code) ?? []), `${row.job_code} ${row.description}`]);

    const cls = makeClass(agency, {
      title: row.description,
      class_code: row.job_code,
      union_code: row.union_code,
      bargaining_unit: bargainingUnit,
      flsa_status: FLSA[row.flsa],
      at_will: row.at_will,
      employment_type: fromTitle ?? "unknown",
      pay,
      source_document_id: DOCUMENT_ID,
      raw_row: row.raw_row,
    });
    classes.push(confidential ? { ...cls, confidential: true } : cls);
  }

  if (unitMismatch.length > 0) {
    confirm.push(
      `[CONFIRM: ${unitMismatch.length === 1 ? "1 class is" : `${unitMismatch.length} classes are`} marked FLSA N (hourly per the legend) but print biweekly rates, so the unit is biweekly: ${unitMismatch.join("; ")}.]`,
    );
  }
  if (centOff.length > 0) {
    confirm.push(`[CONFIRM: the printed annual differs from the computed figure (rate x ${HOURS_PER_YEAR} or x ${BIWEEKLY_PERIODS}) for: ${centOff.join("; ")}; the printed rate is rounded to 6 decimals, and the printed annual is kept.]`);
  }
  if (monthlyOff.length > 0) confirm.push(`[CONFIRM: approx monthly is not annual / 12 for: ${monthlyOff.join("; ")}.]`);
  for (const [code, list] of unknownUnion) {
    confirm.push(`[CONFIRM: union code ${code} is not in the union legend, so bargaining_unit is null: ${list.join("; ")}.]`);
  }
  if (typeQuestions.length > 0) {
    confirm.push(
      `[CONFIRM: employment_type is read from the title: "Per Diem" and "-PDP" as per_diem (PDP read as the per diem pool), "Extra Help" as temporary, for ${typeQuestions.length} classes: ${typeQuestions.join("; ")}. County HR to confirm what PDP stands for.]`,
    );
  }
  for (const [code, list] of confidentialUnits) {
    confirm.push(
      `[CONFIRM: union code ${code} is "${bargainingUnitFor(parsed.legend, code) ?? code}" in the legend, so its ${list.length} classes are marked confidential (the "-C"/"-CC" titles among them): ${list.join("; ")}.]`,
    );
  }
  const apcd = classes.filter((c) => /^APCD\b/.test(c.title));
  if (apcd.length > 0) {
    confirm.push(`[CONFIRM: ${apcd.length} classes titled "APCD ..." are Air Pollution Control District classes in the County listing; show them under the County of Ventura?]`);
  }
  const nonNumeric = classes.filter((c) => c.class_code !== null && !/^\d{5}$/.test(c.class_code));
  if (nonNumeric.length > 0) {
    confirm.push(
      `[CONFIRM: ${nonNumeric.length} classes have letter-prefixed job codes (${nonNumeric.map((c) => `${c.class_code} ${c.title}`).join("; ")}); they are kept as separate classes.]`,
    );
  }

  return { source_documents: [doc], classes, skipped, confirm };
}

export const countyOfVenturaParser: GovParser = {
  agency: AGENCY_SLUG,
  name: "county-of-ventura-classsalary",
  version: "1.1.0",
  async parse(ctx) {
    const spec = getDocument(ctx.agency, DOCUMENT_ID);
    if (!spec.url) throw new Error(`${AGENCY_SLUG}/${DOCUMENT_ID} has no URL in the registry`);
    const fetched = await ctx.fetch(spec.url);
    ctx.log(`${DOCUMENT_ID}: ${fetched.bytes} bytes, sha256 ${fetched.sha256.slice(0, 12)}${fetched.from_cache ? " (cached)" : ""}`);
    const pdf = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));
    const parsed = parseClassSalary(pdf);
    ctx.log(`${DOCUMENT_ID}: ${parsed.rows.length} rows, ${parsed.problems.length} unread lines, legend ${parsed.legend.size} codes`);
    return buildCountyResult(ctx.agency, parsed, fetched);
  },
};

export default countyOfVenturaParser;
