/**
 * City of Moorpark: Resolution No. 2026-4422, the Salary Plan for Non-Competitive and Competitive
 * Service positions (DocumentCenter/View/20897), plus a check of the hourly employees' plan
 * (View/20657).
 *
 * View/20897 is a scanned PDF with a noisy OCR text layer ("Office Assistant 111", "$85,84",
 * "183.!.060.80"). It carries the same pay three ways, and every class is checked across them:
 * - Section 1 (pages 1-3): each position and its salary range ("Accountant I 62"). This is the
 *   operative text of the resolution.
 * - Exhibit A step tables (pages 6-13): for each range, steps A to M as hourly, biweekly, monthly and
 *   annual amounts (Section 2: biweekly = hourly x 2,080 / 26, annual = hourly x 2,080).
 * - "Classification & Salary Schedule" (pages 14-17): Title, Type, Range, Min and Max annual, listed
 *   twice, sorted by range and sorted by title.
 *
 * Rules (never guess):
 * - A title's trailing OCR numeral is read as a roman numeral only when it is made of the characters
 *   1, l, I or | ("111" -> "III"); every such fix is listed under confirm.
 * - A step amount in Exhibit A is accepted only when two independent readings agree to the cent:
 *   the annual as printed, hourly x 2,080 or biweekly x 26 (monthly x 12 as a tie-breaker within 12
 *   cents). A range is valid when all 13 steps are accepted, rise by 1.5-3.5% each, are whole cents
 *   of hourly pay (annual in cents divisible by 2,080) and agree with the neighbouring ranges (the
 *   plan's steps and ranges are both 2.5%, so step k+1 of range R equals step k of range R+1).
 * - A class's range must be stated the same way by at least two of Section 1, the by-range table
 *   and the by-title table. Its pay is that range's Exhibit A steps when the range is valid and a
 *   table row for the class prints the same Min and Max; otherwise, the two table rows when they
 *   agree with each other; otherwise pay is null. Every row that disagrees is listed under confirm.
 * - A title found in only one listing is not turned into a class (counts.skipped) and is listed.
 *
 * Pay unit is annual, as the class rows print it, with the 13 Exhibit A steps. effective_from is
 * null: the resolution is effective "with the first full pay period commencing on or after July 1,
 * 2026" and the paycheck dated July 17, 2026, and prints no first day of that pay period.
 *
 * View/20657 (hourly employees) is image-only; it is never OCRed here. The parser fetches it to
 * check that it still has no text layer. Its positions come in only as a hand transcription:
 * data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv (format: HOURLY_CSV_HEADER and
 * parseHourlyPlanCsv below). Without that file they are listed under confirm for hand entry.
 */
import { readFile } from "node:fs/promises";
import { parse as parseCsv } from "csv-parse/sync";
import { getDocument, type AgencyEntry } from "../agencies";
import { buildPay, PaySchema, type GovClass, type Pay } from "../contract";
import type { FetchedSource, InboxFile } from "../fetch";
import { collapseWhitespace, normalizeTitle, parseMoney } from "../normalize";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { extractPdfItems, groupLines, type PdfItem, type PdfLine, type PdfText } from "../pdf";

export const AGENCY_SLUG = "city-of-moorpark";
export const DOCUMENT_ID = "salary-plan-2026-4422";
export const HOURLY_DOCUMENT_ID = "hourly-plan-2026-4384";
export const HOURS_PER_YEAR = 2080;
export const STEPS_PER_RANGE = 13;

export type ServiceType = "Non-Competitive" | "Competitive";

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/**
 * A trailing level numeral misread by OCR ("111", "11", "Ill", "ll", "1") as a roman numeral of
 * the same length. Anything else is left alone.
 */
export function fixOcrNumeral(title: string): { title: string; fixed: boolean } {
  const t = collapseWhitespace(title);
  const m = /^(.*\S)\s+([1lI|]{1,3})$/.exec(t);
  if (!m || !m[1] || !m[2] || /^I{1,3}$/.test(m[2])) return { title: t, fixed: false };
  return { title: `${m[1]} ${"I".repeat(m[2].length)}`, fixed: true };
}

/** An OCR'd amount, tolerating the scan's separators: "85,84" -> 85.84, "183.!.060.80" -> 183060.80. Null when unsure. */
export function parseOcrAmount(raw: string): number | null {
  let s = collapseWhitespace(raw).replace(/^[$sS]\s*/, "").replace(/\s+/g, "");
  s = s.replace(/[.,]?[!~][.,]?/g, ",");
  const m = /^(\d{1,3}(?:[.,]\d{3})*)[.,](\d{2})$/.exec(s);
  if (!m || m[1] === undefined || m[2] === undefined) return null;
  const n = Number(`${m[1].replace(/[.,]/g, "")}.${m[2]}`);
  return Number.isFinite(n) ? n : null;
}

const cents = (n: number) => Math.round(n * 100);
const sameCents = (a: number | null | undefined, b: number | null | undefined) => a !== null && a !== undefined && b !== null && b !== undefined && cents(a) === cents(b);
/** Annual amounts are hourly cents x 2,080, so their cents are a multiple of 2,080. */
export const isWholeHourlyAnnual = (annual: number) => cents(annual) % HOURS_PER_YEAR === 0;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "July 1, 2026" -> "2026-07-01". */
export function isoFromMonthName(text: string): string | null {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(collapseWhitespace(text));
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase());
  const day = Number(m[2]);
  if (month < 0 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(Number(m[3]), month, day));
  return d.getUTCDate() === day ? d.toISOString().slice(0, 10) : null;
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------
// Section 1 and the class tables (line-based)
// ---------------------------------------------------------------------------

export interface PlanRow {
  source: "section1" | "by_range" | "by_title";
  page: number;
  /** Title after the OCR numeral fix. */
  title: string;
  /** Title as extracted. */
  printed_title: string;
  type: ServiceType;
  range: string;
  /** Annual Min and Max (class tables only). */
  min: number | null;
  max: number | null;
  raw: string;
}

export interface TextParse {
  rows: PlanRow[];
  /** Lines inside a listing that did not parse as a row. */
  unparsed: { source: PlanRow["source"]; page: number; text: string }[];
  facts: ResolutionFacts;
}

export interface ResolutionFacts {
  /** "Resolution No. 2026-4422". */
  adoption_ref: string | null;
  adopted_date: string | null;
  rescinds: string | null;
  /** "the first full pay period commencing on or after July 1, 2026". */
  effective_clause: string | null;
  paycheck_date: string | null;
  /** The paycheck date as printed ("July 17, 2026"). */
  paycheck_text: string | null;
}

const SECTION1_HEADER = /^(Non-Competitive|Competitive) Service Positions Salary Range$/;
const SECTION1_ROW = /^(.+?)\s+(CM|\d{1,3})$/;
const TABLE_ROW = /^(.+?)\s+(Non-Competitive|Competitive)\s+(CM|\d{1,3})\s+\$\s*(\d[\d,.\s]*?)\s+\$\s*(\d[\d,.\s]*)$/;
const PAGE_NOISE = /^(?:Resolution No\.?\s*\d{4}-\d{3,4}|Page\s*\d+)$/i;

/** Parse Section 1, the two class tables and the resolution's own facts from grouped lines. */
export function parsePlanText(lines: readonly PdfLine[]): TextParse {
  const rows: PlanRow[] = [];
  const unparsed: TextParse["unparsed"] = [];

  // Section 1: from the first "... Service Positions Salary Range" header to "SECTION 2".
  let type: ServiceType | null = null;
  let inSection1 = true;
  for (const line of lines) {
    if (!inSection1) break;
    const text = collapseWhitespace(line.text);
    if (/^SECTION 2\b/i.test(text)) {
      inSection1 = false;
      continue;
    }
    const header = SECTION1_HEADER.exec(text);
    if (header) {
      type = header[1] as ServiceType;
      continue;
    }
    if (type === null || PAGE_NOISE.test(text)) continue;
    const m = SECTION1_ROW.exec(text);
    if (!m || !m[1] || !m[2]) {
      unparsed.push({ source: "section1", page: line.page, text });
      continue;
    }
    const fixed = fixOcrNumeral(m[1]);
    rows.push({ source: "section1", page: line.page, title: fixed.title, printed_title: collapseWhitespace(m[1]), type, range: m[2], min: null, max: null, raw: text });
  }

  // The class tables: pages headed "CLASSIFICATION & SALARY SCHEDULE ... SORTED BY ...".
  const pages = [...new Set(lines.map((l) => l.page))];
  for (const page of pages) {
    const pageLines = lines.filter((l) => l.page === page);
    const heading = pageLines.find((l) => /CLASSIFICATION\s*&\s*SALARY SCHEDULE/i.test(l.text));
    if (!heading) continue;
    const source: PlanRow["source"] = /POSITION TITLE/i.test(heading.text) ? "by_title" : "by_range";
    for (const line of pageLines) {
      const text = collapseWhitespace(line.text);
      const m = TABLE_ROW.exec(text);
      if (m && m[1] && m[2] && m[3] && m[4] && m[5]) {
        const fixed = fixOcrNumeral(m[1]);
        rows.push({
          source,
          page,
          title: fixed.title,
          printed_title: collapseWhitespace(m[1]),
          type: m[2] as ServiceType,
          range: m[3],
          min: parseMoney(m[4]),
          max: parseMoney(m[5]),
          raw: text,
        });
        continue;
      }
      // Anything with an amount or a service type that did not parse is a row we could not read.
      if (/\$|Competitive/.test(text)) unparsed.push({ source, page, text });
    }
  }

  const all = collapseWhitespace(lines.map((l) => l.text).join(" "));
  const ref = /RESOLUTION NO\.\s*(\d{4}-\d{3,4})/i.exec(all);
  const adopted = /PASSED AND ADOPTED this (\d{1,2})(?:st|nd|rd|th)? day of ([A-Za-z]+),?\s*(\d{4})/i.exec(all);
  const rescinds = /RESCINDING RESOLUTION NO\.\s*(\d{4}-\d{3,4})/i.exec(all);
  const effective = /(the first full pay period commencing on or after [A-Za-z]+ \d{1,2},\s*\d{4})\s*,?\s*and\s+with the paycheck dated ([A-Za-z]+ \d{1,2},\s*\d{4})/i.exec(all);
  const facts: ResolutionFacts = {
    adoption_ref: ref?.[1] ? `Resolution No. ${ref[1]}` : null,
    adopted_date: adopted?.[1] && adopted[2] && adopted[3] ? isoFromMonthName(`${adopted[2]} ${adopted[1]}, ${adopted[3]}`) : null,
    rescinds: rescinds?.[1] ? `Resolution No. ${rescinds[1]}` : null,
    effective_clause: effective?.[1] ? collapseWhitespace(effective[1].replace(/\s+,/g, ",")) : null,
    paycheck_date: effective?.[2] ? isoFromMonthName(effective[2]) : null,
    paycheck_text: effective?.[2] ? collapseWhitespace(effective[2]) : null,
  };
  return { rows, unparsed, facts };
}

// ---------------------------------------------------------------------------
// Exhibit A step tables (position-based)
// ---------------------------------------------------------------------------

export interface RangeSteps {
  range: string;
  page: number;
  /** Accepted annual amount per step (13, or 1 for the City Manager's "CM"); null when not accepted. */
  annual: (number | null)[];
  /** Readings that disagreed with the accepted amount. */
  outvoted: number;
  /** Readings that did not parse as an amount (or shared a column with another reading). */
  unreadable: number;
  valid: boolean;
  problems: string[];
}

const RANGE_TOKEN = /^(?:CM|\d{2,3})$/;
const LONE_SYMBOL = /^[$sS~'.,\-]$/;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** Cluster a block's items into rows by baseline (a new row when the gap passes 3.5 points). */
function clusterRows(items: readonly PdfItem[]): PdfItem[][] {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const rows: PdfItem[][] = [];
  let startY = Number.NEGATIVE_INFINITY;
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && it.y - startY <= 3.5) last.push(it);
    else {
      rows.push([it]);
      startY = it.y;
    }
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/** Accept one step's annual amount from its four readings (see the module comment). */
export function voteAnnual(h: number | null, b: number | null, m: number | null, a: number | null): { annual: number | null; outvoted: number } {
  const candidates = [a, h === null ? null : (cents(h) * HOURS_PER_YEAR) / 100, b === null ? null : (cents(b) * 26) / 100];
  const present = candidates.filter((v): v is number => v !== null);
  for (const v of present) {
    const agree = present.filter((w) => sameCents(v, w)).length;
    if (agree >= 2) return { annual: v, outvoted: present.length - agree + (m !== null && Math.abs(m * 12 - v) > 0.12 ? 1 : 0) };
  }
  if (m !== null) {
    const matches = present.filter((v) => Math.abs(m * 12 - v) <= 0.12);
    const first = matches[0];
    if (matches.length >= 1 && first !== undefined && matches.every((v) => sameCents(v, first))) return { annual: first, outvoted: present.length - matches.length };
  }
  return { annual: null, outvoted: present.length };
}

/** Read every range of the Exhibit A step tables. */
export function parseExhibitA(pdf: Pick<PdfText, "items">): Map<string, RangeSteps> {
  const out = new Map<string, RangeSteps>();
  const pages = [...new Set(pdf.items.map((i) => i.page))].sort((a, b) => a - b);
  const pageData: { page: number; blocks: { anchor: PdfItem; rows: PdfItem[][] }[] }[] = [];
  const globalEnds: number[][] = Array.from({ length: STEPS_PER_RANGE }, () => []);

  for (const page of pages) {
    const items = pdf.items.filter((i) => i.page === page);
    const rangeHeader = items.find((i) => collapseWhitespace(i.str) === "RANGE");
    const hasSteps = items.some((i) => /^STEP/.test(collapseWhitespace(i.str)));
    if (!rangeHeader || !hasSteps) continue;
    const rangeCenter = rangeHeader.x + rangeHeader.width / 2;
    const left = rangeHeader.x + rangeHeader.width + 1;
    const anchors = items
      .filter((i) => RANGE_TOKEN.test(collapseWhitespace(i.str)) && Math.abs(i.x + i.width / 2 - rangeCenter) <= 10 && i.y > rangeHeader.y + 3)
      .sort((a, b) => a.y - b.y);
    const blocks = anchors.map((anchor) => {
      const own = items.filter((i) => i.y >= anchor.y - 3 && i.y <= anchor.y + 27 && i.x >= left && /\d/.test(i.str) && !LONE_SYMBOL.test(collapseWhitespace(i.str)));
      const rows = clusterRows(own);
      for (const row of rows) if (row.length === STEPS_PER_RANGE) row.forEach((it, k) => globalEnds[k]?.push(it.x + it.width));
      return { anchor, rows };
    });
    pageData.push({ page, blocks });
  }
  const columnEnds = globalEnds.map((ends) => (ends.length > 0 ? median(ends) : Number.NaN));

  for (const { page, blocks } of pageData) {
    for (const { anchor, rows } of blocks) {
      const range = collapseWhitespace(anchor.str);
      const problems: string[] = [];
      if (rows.length !== 4) {
        out.set(range, { range, page, annual: [], outvoted: 0, unreadable: 0, valid: false, problems: [`${rows.length} rows of amounts instead of 4 (hourly, biweekly, monthly, annual)`] });
        continue;
      }
      if (range === "CM") {
        const values = rows.map((r) => (r.length === 1 && r[0] ? parseOcrAmount(r[0].str) : null));
        const [h = null, b = null, m = null, a = null] = values;
        const vote = voteAnnual(h, b, m, a);
        const valid = vote.annual !== null && isWholeHourlyAnnual(vote.annual);
        if (!valid) problems.push("the City Manager amounts do not agree with each other");
        out.set(range, { range, page, annual: [vote.annual], outvoted: vote.outvoted, unreadable: values.filter((v) => v === null).length, valid, problems });
        continue;
      }
      // Each reading goes to the step column whose right edge is nearest (within 12 points).
      const grid = rows.map((row) => {
        const cells: (number | null)[] = Array.from({ length: STEPS_PER_RANGE }, () => null);
        const taken = new Map<number, number>();
        for (const it of row) {
          const end = it.x + it.width;
          let best = -1;
          let bestD = Infinity;
          columnEnds.forEach((c, k) => {
            const d = Math.abs(end - c);
            if (d < bestD) {
              bestD = d;
              best = k;
            }
          });
          if (best < 0 || bestD > 12) continue;
          taken.set(best, (taken.get(best) ?? 0) + 1);
          cells[best] = parseOcrAmount(it.str);
        }
        for (const [k, n] of taken) if (n > 1) cells[k] = null;
        return cells;
      });
      const annual: (number | null)[] = [];
      let outvoted = 0;
      for (let k = 0; k < STEPS_PER_RANGE; k++) {
        const vote = voteAnnual(grid[0]?.[k] ?? null, grid[1]?.[k] ?? null, grid[2]?.[k] ?? null, grid[3]?.[k] ?? null);
        annual.push(vote.annual);
        outvoted += vote.outvoted;
      }
      const missing = annual.map((v, k) => (v === null ? String.fromCharCode(65 + k) : "")).filter(Boolean);
      if (missing.length > 0) problems.push(`no two readings agree for step${missing.length > 1 ? "s" : ""} ${missing.join(", ")}`);
      for (let k = 1; k < annual.length; k++) {
        const prev = annual[k - 1];
        const cur = annual[k];
        if (prev === null || prev === undefined || cur === null || cur === undefined) continue;
        const ratio = cur / prev;
        if (ratio < 1.015 || ratio > 1.035) problems.push(`step ${String.fromCharCode(65 + k)} is ${((ratio - 1) * 100).toFixed(2)}% above the step before`);
      }
      for (const v of annual) if (v !== null && !isWholeHourlyAnnual(v)) problems.push(`${money(v)} is not a whole-cent hourly rate x 2,080`);
      const unreadable = grid.reduce((n, cells) => n + cells.filter((v) => v === null).length, 0);
      out.set(range, { range, page, annual, outvoted, unreadable, valid: problems.length === 0, problems });
    }
  }

  // Neighbouring ranges: step k+1 of range R equals step k of range R+1.
  for (const [range, steps] of out) {
    if (range === "CM") continue;
    const next = out.get(String(Number(range) + 1));
    if (!next || next.annual.length !== STEPS_PER_RANGE) continue;
    for (let k = 0; k < STEPS_PER_RANGE - 1; k++) {
      const a = steps.annual[k + 1];
      const b = next.annual[k];
      if (a !== null && a !== undefined && b !== null && b !== undefined && !sameCents(a, b)) {
        const problem = `step ${String.fromCharCode(66 + k)} of range ${range} (${money(a)}) differs from step ${String.fromCharCode(65 + k)} of range ${next.range} (${money(b)})`;
        steps.problems.push(problem);
        next.problems.push(problem);
        steps.valid = false;
        next.valid = false;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export interface MoorparkBuild {
  classes: GovClass[];
  confirm: string[];
  skipped: number;
}

/**
 * Exhibit A prints a class title next to some step-table rows ("PUBLIC WORKS TECHNICIAN II MONTHLY
 * 5,276.27 ..."). Normalized title -> the first monthly amount on that line (OCR noise in "MONTHLY"
 * tolerated). Used only as evidence in confirm text, never as pay.
 */
export function exhibitMonthlyLabels(lines: readonly PdfLine[], pages: ReadonlySet<number>): Map<string, { monthly: number; page: number; text: string }> {
  const out = new Map<string, { monthly: number; page: number; text: string }>();
  for (const l of lines) {
    if (!pages.has(l.page)) continue;
    const words = collapseWhitespace(l.text).split(" ");
    const i = words.findIndex((w) => /^MON.{2,4}Y$/i.test(w));
    if (i < 2) continue;
    const title = words.slice(0, i).join(" ");
    if (!/^[A-Z][A-Z &/'.-]+$/.test(title)) continue;
    const monthly = parseOcrAmount(words[i + 1] ?? "");
    const key = normalizeTitle(title);
    if (monthly !== null && !out.has(key)) out.set(key, { monthly, page: l.page, text: l.text });
  }
  return out;
}

function describeRow(r: PlanRow): string {
  const where = r.source === "section1" ? `Section 1 p. ${r.page}` : r.source === "by_range" ? `table by range p. ${r.page}` : `table by title p. ${r.page}`;
  return `${where}: "${r.raw}"`;
}

/** Turn the three listings and the step tables into classes (see the module comment for the rules). */
export function buildMoorparkClasses(
  text: TextParse,
  exhibit: Map<string, RangeSteps>,
  agency: AgencyEntry,
  docId: string,
  labels: ReadonlyMap<string, { monthly: number; page: number; text: string }> = new Map(),
): MoorparkBuild {
  const confirm: string[] = [];
  /** The range whose Exhibit A step A, divided by 12, is the labelled monthly amount for this title. */
  const labelRange = (title: string): { range: string; monthly: number; page: number } | null => {
    const label = labels.get(normalizeTitle(title));
    if (!label) return null;
    const hits = [...exhibit.values()].filter((st) => st.valid && st.annual[0] !== null && st.annual[0] !== undefined && Math.abs(cents(st.annual[0] / 12) - cents(label.monthly)) <= 1);
    return hits.length === 1 && hits[0] ? { range: hits[0].range, monthly: label.monthly, page: label.page } : null;
  };
  let skipped = 0;
  const byKey = new Map<string, PlanRow[]>();
  for (const r of text.rows) {
    const key = normalizeTitle(r.title);
    byKey.set(key, [...(byKey.get(key) ?? []), r]);
  }

  const classes: GovClass[] = [];
  const singletons: PlanRow[] = [];
  const fixedTitles = new Set<string>();
  const usedRanges = new Set<string>();

  for (const rows of byKey.values()) {
    for (const r of rows) if (r.printed_title !== r.title) fixedTitles.add(`"${r.printed_title}" -> "${r.title}"`);
    const sources = new Set(rows.map((r) => r.source));
    const s1 = rows.filter((r) => r.source === "section1");
    const r1 = rows.filter((r) => r.source === "by_range");
    const r2 = rows.filter((r) => r.source === "by_title");
    const duplicate = [s1, r1, r2].find((list) => list.length > 1);
    if (sources.size < 2) {
      singletons.push(...rows);
      continue;
    }
    const lead = r2[0] ?? r1[0] ?? s1[0];
    if (!lead) continue;
    const display = s1[0]?.title ?? lead.title;
    const rawRow = [...s1, ...r1, ...r2].map((r) => r.raw).join("\n");
    const tableRows = [...r1, ...r2];

    // The range stated the same way by at least two listings.
    const votes = new Map<string, number>();
    for (const r of rows) votes.set(r.range, (votes.get(r.range) ?? 0) + 1);
    const agreed = [...votes.entries()].filter(([, n]) => n >= 2).map(([range]) => range);
    const range = agreed.length === 1 ? (agreed[0] ?? null) : null;
    const problems: string[] = [];
    if (duplicate) problems.push(`listed ${duplicate.length} times in one listing`);
    if (range === null) problems.push("the listings do not agree on its range");
    for (const r of rows) {
      if (range === null || r.range === range) continue;
      const ev = labelRange(display);
      const stepA = exhibit.get(range)?.annual[0];
      if (ev && ev.range === range && stepA !== null && stepA !== undefined) {
        confirm.push(
          `[CONFIRM: tell Moorpark HR: ${describeRow(r)} puts "${display}" at range ${r.range}, but the other listings and Exhibit A agree on range ${range}, which is used: Exhibit A p. ${ev.page} labels a row "${display.toUpperCase()}" starting at ${money(ev.monthly)} a month, and range ${range} step A is ${money(stepA)} a year (/ 12 = ${money(stepA / 12)}). The p. ${r.page} row looks like a typo in the source.]`,
        );
      } else {
        confirm.push(`[CONFIRM: "${display}" is range ${range} in the other listings, but ${describeRow(r)} says range ${r.range}; that row was not used.]`);
      }
    }
    const types = new Set(rows.map((r) => r.type));
    if (types.size > 1) confirm.push(`[CONFIRM: "${display}" is listed as both Competitive and Non-Competitive service: ${rows.map(describeRow).join("; ")}.]`);

    let pay: Pay | null = null;
    if (range !== null && problems.length === 0) {
      usedRanges.add(range);
      const steps = exhibit.get(range);
      const inRange = tableRows.filter((r) => r.range === range);
      for (const r of inRange) {
        if (r.min === null || r.max === null) confirm.push(`[CONFIRM: "${display}": Min or Max did not parse in ${describeRow(r)}.]`);
      }
      const values = steps?.valid ? (steps.annual as number[]) : null;
      const first = values?.[0];
      const last = values?.[values.length - 1];
      if (values && first !== undefined && last !== undefined) {
        const matching = inRange.filter((r) => sameCents(r.min, first) && sameCents(r.max, last));
        for (const r of inRange) {
          if (!matching.includes(r) && r.min !== null && r.max !== null) {
            confirm.push(`[CONFIRM: "${display}": ${describeRow(r)} prints ${money(r.min)}-${money(r.max)}, but Exhibit A range ${range} runs ${money(first)}-${money(last)}; that row was not used.]`);
          }
        }
        if (matching.length > 0) pay = buildPay({ min: first, max: last, unit: "annual", steps: values.length > 1 ? values : null });
        else problems.push(`no class table row matches Exhibit A range ${range}`);
      } else {
        const [a, b] = inRange;
        if (inRange.length === 2 && a && b && a.min !== null && a.max !== null && sameCents(a.min, b.min) && sameCents(a.max, b.max) && isWholeHourlyAnnual(a.min) && isWholeHourlyAnnual(a.max)) {
          pay = buildPay({ min: a.min, max: a.max, unit: "annual" });
          confirm.push(`[CONFIRM: "${display}": Exhibit A range ${range} could not be read (${steps ? steps.problems.join("; ") : "not found"}); pay comes from the two class tables, which agree, without steps.]`);
        } else problems.push(`Exhibit A range ${range} could not be read and the class tables do not both confirm the pay`);
      }
      if (pay) {
        const ok = PaySchema.safeParse(pay);
        if (!ok.success) {
          problems.push(ok.error.issues.map((i) => i.message).join("; "));
          pay = null;
        } else if (pay.max / pay.min < 1.3 && pay.max !== pay.min) {
          problems.push(`max/min ${(pay.max / pay.min).toFixed(3)} is narrower than 13 steps of 2.5%`);
          pay = null;
        }
      }
    }
    if (!pay) confirm.push(`[CONFIRM: pay left null for "${display}": ${problems.join("; ") || "no pay could be confirmed"}. Rows: ${rows.map(describeRow).join("; ")}]`);

    classes.push(
      makeClass(agency, {
        title: display,
        range_code: range,
        pay,
        source_document_id: docId,
        raw_row: rawRow,
      }),
    );
  }

  for (const r of singletons) {
    skipped++;
    // Section 1 "Deputy City Clerk 51": the level numeral "I" lost in the scan, next to "Deputy City Clerk II 56".
    const levelOne = classes.find((c) => r.source === "section1" && c.title_normalized === normalizeTitle(`${r.title} I`) && c.range_code === r.range);
    if (levelOne) {
      confirm.push(
        `[CONFIRM: ${describeRow(r)} has no level numeral. It is read as "${levelOne.title}", which both class tables put at range ${r.range} too, and was not made a separate class; the "I" was probably lost in the scan.]`,
      );
      continue;
    }
    confirm.push(
      `[CONFIRM: "${r.title}" appears only in ${describeRow(r)} and in no other listing, so it was not made a class. Is it another name for a listed class (same range ${r.range})?]`,
    );
  }
  const types = new Map<ServiceType, number>();
  for (const r of text.rows) if (r.source !== "section1") types.set(r.type, (types.get(r.type) ?? 0) + 1);
  if ((types.get("Non-Competitive") ?? 0) > 0) {
    confirm.push(
      "[CONFIRM: the class tables mark each class Competitive or Non-Competitive service; that is kept in raw_row only, and at_will and flsa_status stay null. Does Non-Competitive mean at-will in Moorpark's personnel rules?]",
    );
  }
  for (const u of text.unparsed) {
    skipped++;
    confirm.push(`[CONFIRM: ${u.source === "section1" ? "Section 1" : u.source === "by_range" ? "table by range" : "table by title"} p. ${u.page}: line not read as a class row: "${u.text}"]`);
  }
  if (fixedTitles.size > 0) {
    confirm.push(`[CONFIRM: OCR level numerals read as roman numerals in titles: ${[...fixedTitles].sort().join("; ")}.]`);
  }
  const badRanges = [...exhibit.values()].filter((s) => !s.valid);
  for (const s of badRanges) {
    confirm.push(`[CONFIRM: Exhibit A range ${s.range} (p. ${s.page}) failed its checks: ${s.problems.join("; ")}.${usedRanges.has(s.range) ? "" : " No class uses it."}]`);
  }
  const outvoted = [...exhibit.values()].reduce((n, s) => n + s.outvoted, 0);
  const unreadable = [...exhibit.values()].reduce((n, s) => n + s.unreadable, 0);
  if (outvoted + unreadable > 0) {
    const total = [...exhibit.values()].reduce((n, s) => n + s.annual.length * 4, 0);
    confirm.push(
      `[CONFIRM: Exhibit A: of ${total} OCR readings, ${unreadable} did not parse and ${outvoted} disagreed with the other readings of the same step and were outvoted; every accepted step rests on two readings that agree. Spot-check a few ranges against the scan.]`,
    );
  }
  return { classes, confirm, skipped };
}

// ---------------------------------------------------------------------------
// Hourly plan: hand transcription (View/20657 is image-only)
// ---------------------------------------------------------------------------

/** File name pattern in data/public/inbox/city-of-moorpark/. */
export const HOURLY_CSV_NAME = /^hourly-plan.*\.csv$/i;
/** Columns, in order. Steps A to E are hourly rates exactly as printed; leave a step blank when the scan shows none. */
export const HOURLY_CSV_HEADER = ["title", "range", "step_a", "step_b", "step_c", "step_d", "step_e", "page"] as const;
/** "# key: value" lines above the header that the transcriber copies from the scan; nothing else is read from comments. */
const HOURLY_CSV_FACTS = ["adoption_ref", "adopted_date", "effective_date"] as const;
/** A step more than this much above the previous one is treated as a transcription error. */
const MAX_STEP_RATIO = 1.1;

export interface HourlyPlanRow {
  line: number;
  title: string;
  range: string | null;
  steps: number[];
  page: number | null;
  raw: string;
}

export interface HourlyPlanCsv {
  facts: Partial<Record<(typeof HOURLY_CSV_FACTS)[number], string>>;
  rows: HourlyPlanRow[];
  problems: string[];
}

/** Parse the hand-entered hourly plan. Never guesses: a row with any unreadable value is a problem, not a class. */
export function parseHourlyPlanCsv(text: string): HourlyPlanCsv {
  const out: HourlyPlanCsv = { facts: {}, rows: [], problems: [] };
  const lines = text.split(/\r?\n/);
  for (const l of lines) {
    const m = /^#\s*([a-z_]+)\s*:\s*(.+?)\s*$/.exec(l);
    if (!m || !m[1] || !m[2]) continue;
    const key = HOURLY_CSV_FACTS.find((k) => k === m[1]);
    if (!key) continue;
    if (key !== "adoption_ref" && !/^\d{4}-\d{2}-\d{2}$/.test(m[2])) out.problems.push(`comment "${l.trim()}": ${key} must be YYYY-MM-DD`);
    else out.facts[key] = m[2];
  }
  const records = parseCsv(text, { comment: "#", skip_empty_lines: true, relax_column_count: true, trim: true, info: true }) as unknown as { record: string[]; info: { lines: number } }[];
  const [head, ...body] = records;
  if (!head || head.record.join(",").toLowerCase() !== HOURLY_CSV_HEADER.join(",")) {
    out.problems.push(`header must be "${HOURLY_CSV_HEADER.join(",")}", found "${head?.record.join(",") ?? "(none)"}"`);
    return out;
  }
  for (const { record, info } of body) {
    const raw = record.join(",");
    const fail = (why: string) => out.problems.push(`line ${info.lines}: ${why}. Row: "${raw}"`);
    if (record.length !== HOURLY_CSV_HEADER.length) {
      fail(`${record.length} columns instead of ${HOURLY_CSV_HEADER.length}`);
      continue;
    }
    const [title = "", range = "", ...rest] = record;
    const page = rest.pop() ?? "";
    if (title === "") {
      fail("no title");
      continue;
    }
    const cells = rest.filter((c) => c !== "");
    if (rest.slice(cells.length).some((c) => c !== "") || rest.slice(0, cells.length).some((c) => c === "")) {
      fail("steps must be filled from Step A with no gaps");
      continue;
    }
    const steps = cells.map((c) => parseMoney(c));
    if (steps.length === 0 || steps.some((v) => v === null || v <= 0)) {
      fail("a step is not a readable amount");
      continue;
    }
    const nums = steps as number[];
    const bad = nums.findIndex((v, i) => i > 0 && (v < (nums[i - 1] ?? 0) || v > (nums[i - 1] ?? 0) * MAX_STEP_RATIO));
    if (bad > 0) {
      fail(`step ${bad + 1} is below step ${bad} or more than ${Math.round((MAX_STEP_RATIO - 1) * 100)}% above it`);
      continue;
    }
    if (page !== "" && !/^\d+$/.test(page)) {
      fail(`page "${page}" is not a number`);
      continue;
    }
    out.rows.push({ line: info.lines, title: collapseWhitespace(title), range: range === "" ? null : range, steps: nums, page: page === "" ? null : Number(page), raw });
  }
  return out;
}

/** Classes from the transcribed hourly plan; keys that collide with a salaried class get "--hourly". */
export function buildHourlyClasses(
  agency: AgencyEntry,
  csv: HourlyPlanCsv,
  docId: string,
  fileName: string,
  taken: ReadonlySet<string>,
): { classes: GovClass[]; confirm: string[]; skipped: number } {
  const confirm = csv.problems.map((p) => `[CONFIRM: ${fileName}: ${p}; not made a class.]`);
  const classes: GovClass[] = [];
  const keys = new Set(taken);
  for (const r of csv.rows) {
    const first = r.steps[0] as number;
    const last = r.steps[r.steps.length - 1] as number;
    const pay = buildPay({ min: first, max: last, unit: "hourly", steps: r.steps.length > 1 ? r.steps : null, effective_from: csv.facts.effective_date ?? null });
    const ok = PaySchema.safeParse(pay);
    let cls = makeClass(agency, {
      title: r.title,
      range_code: r.range,
      pay: ok.success ? ok.data : null,
      source_document_id: docId,
      raw_row: `${fileName} line ${r.line}${r.page !== null ? ` (scan p. ${r.page})` : ""}: ${r.raw}`,
      // The plan covers "Hourly Employees" and does not say part-time; the annual figure is hourly x 2,080.
      caveats: ["annual_is_full_time_equivalent"],
    });
    if (!ok.success) confirm.push(`[CONFIRM: ${fileName} line ${r.line} "${r.title}": ${ok.error.issues.map((i) => i.message).join("; ")}; pay left null.]`);
    if (keys.has(cls.key)) cls = { ...cls, key: `${cls.key}--hourly` };
    if (keys.has(cls.key)) {
      confirm.push(`[CONFIRM: ${fileName} line ${r.line} "${r.title}" is listed twice; the second row was skipped.]`);
      continue;
    }
    keys.add(cls.key);
    classes.push(cls);
  }
  confirm.push(
    `[CONFIRM: ${classes.length} hourly positions come from ${fileName}, a hand transcription of the image-only View/20657. Spot-check them against the scan.]`,
  );
  return { classes, confirm, skipped: csv.problems.length };
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

export function documentNotes(facts: ResolutionFacts, exhibit: Map<string, RangeSteps>): string {
  const valid = [...exhibit.values()].filter((s) => s.valid).length;
  return [
    facts.rescinds ? `Rescinds ${facts.rescinds}.` : "",
    facts.effective_clause
      ? `Section 8: effective with ${facts.effective_clause}${facts.paycheck_text ? ` and with the paycheck dated ${facts.paycheck_text}` : ""}.`
      : "",
    "Section 2: annual = hourly x 2,080; the Exhibit A tables are for information purposes only, since calculations are approximate due to rounding differences.",
    `Scanned PDF with an OCR text layer: classes from Section 1 and the Classification & Salary Schedule tables, pay checked against the Exhibit A step tables (${valid} of ${exhibit.size} ranges read cleanly).`,
  ]
    .filter((s) => s !== "")
    .join(" ");
}

/** The whole parse from extracted items (tests call this with fixtures). */
export function buildMoorparkResult(
  agency: AgencyEntry,
  pdf: Pick<PdfText, "items">,
  fetched: FetchedSource,
  hourly: { fetched: FetchedSource; pages: number; textItems: number } | null,
  hourlyCsv: { file: InboxFile; text: string } | null = null,
): ParseResult {
  const lines = groupLines(pdf.items);
  const text = parsePlanText(lines);
  const exhibit = parseExhibitA(pdf);
  const facts = text.facts;
  const spec = getDocument(agency, DOCUMENT_ID);
  const doc = sourceDocument(agency, DOCUMENT_ID, fetched, {
    effective_date: null,
    adopted_date: facts.adopted_date,
    adoption_ref: facts.adoption_ref,
    adoption_url: facts.adoption_ref ? spec.url : null,
    status: facts.adoption_ref && facts.adopted_date ? "adopted" : "hr_report",
    notes: documentNotes(facts, exhibit),
  });
  const exhibitPages = new Set([...exhibit.values()].map((st) => st.page));
  const built = buildMoorparkClasses(text, exhibit, agency, doc.id, exhibitMonthlyLabels(lines, exhibitPages));
  const confirm: string[] = [];
  if (!facts.adoption_ref || !facts.adopted_date) {
    confirm.push("[CONFIRM: the resolution number or its adoption date could not be read from View/20897; status is hr_report until they are.]");
  }
  confirm.push(
    `[CONFIRM: ${facts.adoption_ref ?? "The resolution"} is effective with ${facts.effective_clause ?? "a pay period that could not be read"}${
      facts.paycheck_text ? ` (paycheck dated ${facts.paycheck_text})` : ""
    }; no first day of that pay period is printed, so effective_date and effective_from are null. What is that date?]`,
  );
  confirm.push(...built.confirm);
  const hourlySpec = getDocument(agency, HOURLY_DOCUMENT_ID);
  const sourceDocuments = [doc];
  let classes = built.classes;
  let skipped = built.skipped;
  if (hourly && hourlyCsv) {
    const csv = parseHourlyPlanCsv(hourlyCsv.text);
    const hourlyDoc = sourceDocument(agency, HOURLY_DOCUMENT_ID, hourly.fetched, {
      effective_date: csv.facts.effective_date ?? null,
      adopted_date: csv.facts.adopted_date ?? null,
      adoption_ref: csv.facts.adoption_ref ?? null,
      adoption_url: csv.facts.adoption_ref ? (hourlySpec.url ?? null) : null,
      status: csv.facts.adoption_ref && csv.facts.adopted_date ? "adopted" : "hr_report",
      notes:
        `Image-only scan (${hourly.pages} pages, no text layer). Every amount was transcribed by hand into ${hourlyCsv.file.name} ` +
        `(sha256 ${hourlyCsv.file.sha256}, modified ${hourlyCsv.file.modified_at}); adoption facts are as typed from the scan into that file's comment lines.`,
    });
    const h = buildHourlyClasses(agency, csv, hourlyDoc.id, hourlyCsv.file.name, new Set(classes.map((c) => c.key)));
    sourceDocuments.push(hourlyDoc);
    classes = [...classes, ...h.classes];
    skipped += h.skipped;
    confirm.push(...h.confirm);
  } else if (hourly) {
    confirm.push(
      hourly.textItems === 0
        ? `[CONFIRM: ${hourlySpec.title} (${hourlySpec.url}, sha256 ${hourly.fetched.sha256}, ${hourly.fetched.bytes} bytes, retrieved ${hourly.fetched.retrieved_at}) is image-only (${hourly.pages} pages, no text layer). Its hourly positions are not in this file: enter them by hand from the scan, or ask HR for a text or Excel copy.]`
        : `[CONFIRM: ${hourlySpec.title} (${hourlySpec.url}) now has a text layer (${hourly.textItems} text items on ${hourly.pages} pages); write a parser for it instead of hand entry.]`,
    );
    confirm.push(
      `[CONFIRM: to add the hourly positions by hand, save data/public/inbox/${AGENCY_SLUG}/hourly-plan-2026-4384.csv with the header "${HOURLY_CSV_HEADER.join(",")}" (hourly Steps A-E as printed) and rerun.]`,
    );
  } else {
    confirm.push(`[CONFIRM: ${hourlySpec.title} (${hourlySpec.url}) could not be fetched; its hourly positions are not in this file and need hand entry.]`);
  }
  return { source_documents: sourceDocuments, classes, skipped, confirm };
}

export const moorparkParser: GovParser = {
  agency: AGENCY_SLUG,
  name: "city-of-moorpark-salary-plan",
  version: "1.1.0",
  async parse(ctx): Promise<ParseResult> {
    const spec = getDocument(ctx.agency, DOCUMENT_ID);
    if (!spec.url) throw new Error(`${AGENCY_SLUG}/${DOCUMENT_ID} has no URL`);
    const fetched = await ctx.fetch(spec.url);
    const pdf = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));

    let hourly: { fetched: FetchedSource; pages: number; textItems: number } | null = null;
    const hourlySpec = getDocument(ctx.agency, HOURLY_DOCUMENT_ID);
    if (hourlySpec.url) {
      try {
        const h = await ctx.fetch(hourlySpec.url);
        const text = await extractPdfItems(new Uint8Array(await readFile(h.path)));
        hourly = { fetched: h, pages: text.pages.length, textItems: text.items.length };
      } catch (err) {
        ctx.log(`hourly plan not checked: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    const csvFile = (await ctx.inbox()).find((f) => HOURLY_CSV_NAME.test(f.name)) ?? null;
    const hourlyCsv = csvFile ? { file: csvFile, text: await readFile(csvFile.path, "utf8") } : null;
    if (hourlyCsv && !hourly) ctx.log(`${hourlyCsv.file.name} ignored: the hourly plan PDF it transcribes could not be fetched`);
    return buildMoorparkResult(ctx.agency, pdf, fetched, hourly, hourlyCsv);
  },
};
