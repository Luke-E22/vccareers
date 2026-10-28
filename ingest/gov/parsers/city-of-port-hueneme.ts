/**
 * City of Port Hueneme: "All Combined for FY 27 Salary Table 10 19 26" (DocumentCenter/View/10402),
 * the city's combined salary table: one schedule per employee group, each with its own effective
 * date printed in the page heading.
 *
 * Layout (pdfjs-dist, copy of 2026-10-28, 12 pages, a real text layer):
 * - each page has "City of Port Hueneme", a schedule heading with "(eff M/D/YYYY ...)", and usually a
 *   column header (Classification, Employee Group, Range or Step, Hourly, [Monthly,] Annual). Pages 2
 *   to 4 of the management schedule have no column header and reuse page 1's columns;
 * - a class is a block of rows labelled Base / Mid / Top (or Step 1 to Step 10 for the seasonal
 *   schedule), one row per label with its amounts; the title and employee group sit vertically
 *   centred across the block, sometimes wrapped over two or three lines;
 * - footnotes such as "*Effective 06/23/2025" give a different effective date to asterisked titles.
 *
 * Rows are rebuilt by position: a block is the run of labels Base, Mid, Top (or Step 1..n), each
 * amount goes to the nearest Hourly/Monthly/Annual header, and every title and group fragment goes
 * to the block whose rows span its baseline.
 *
 * Class codes on NEOGOV are free text and are not in this PDF, so classes are joined on the
 * normalized title. A title that appears in two schedules (Parking Enforcement Officer under PHPOA
 * and SEIU) becomes one class; the row in effect on the run date is `pay` (the most recently
 * effective one when several are) and the others are `pay_variants`. Future-dated rows (the
 * management schedule is effective 1/2/2027) are always variants with `effective_from`, so a class
 * whose only row is future-dated has pay null until the date passes and the parser runs again.
 *
 * Units: Base/Top hourly with the printed annual (annual_basis "published", checked against
 * hourly x 2,080). The Police Officers' Association schedule also prints monthly, and its sworn rows'
 * annual is monthly x 12, which is not hourly x 2,080, so PHPOA rows use the monthly unit. Base, Mid
 * and Top are range points, not steps: steps stay null and Mid stays in raw_row. Seasonal rows keep
 * all ten hourly steps. Part-time and seasonal rows print hourly only; their annual is computed at
 * 2,080 hours (a full-time equivalent).
 *
 * The document prints no resolution number or adoption date, so its status is hr_report.
 */
import { readFile } from "node:fs/promises";
import { getDocument, type AgencyEntry } from "../agencies";
import { buildPay, PaySchema, type EmploymentType, type GovClass, type Pay, type PayUnit, type PayVariant } from "../contract";
import type { FetchedSource } from "../fetch";
import { collapseWhitespace, employmentTypeFromTitle, normalizeTitle, parseMoney } from "../normalize";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { extractPdfItems, groupLines, type PdfItem, type PdfText } from "../pdf";

export const AGENCY_SLUG = "city-of-port-hueneme";
export const DOCUMENT_ID = "salary-table-fy27";
export const HOURS_PER_YEAR = 2080;
/** Printed annual (or monthly x 12) must be this close to the computed figure: 0.5%, at least $1. */
export const ANNUAL_TOLERANCE = 0.005;
/** Mid must be within 1% of the midpoint of Base and Top. */
export const MID_TOLERANCE = 0.01;
/** A lone amount with no column within reach is read as hourly only below this. */
export const HOURLY_CEILING = 500;

export type AmountKey = "hourly" | "monthly" | "annual";

const LABEL = /^(?:Base|Mid|Top|Step\s+\d{1,2})$/;
const HEADER_WORD = /^(?:Classification|Employee Group|Employee|Group|Range|Step|Hourly|Monthly|Annual)$/;
const AMOUNT_HEADER: Readonly<Record<string, AmountKey>> = { Hourly: "hourly", Monthly: "monthly", Annual: "annual" };
const FOOTER = /^Page \d+ of \d+$/i;
const FOOTNOTE = /^\*\s*Effective\b/i;
const CITY_LINE = /^City of Port Hueneme$/i;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PhColumns {
  /** Left edge of the Employee Group header: title fragments sit left of it. */
  groupX: number;
  /** Left edge of the Range/Step header: group fragments sit left of it, labels at it. */
  stepX: number;
  /** Centre of each amount header; amounts are centred under them. */
  amounts: { key: AmountKey; center: number }[];
}

export interface PhFootnote {
  page: number;
  text: string;
  /** The date printed in the footnote, ISO, or null. */
  date: string | null;
}

export interface PhSection {
  index: number;
  /** Heading as printed, e.g. "SEIU Salary Schedule (eff 10/12/2026) 2.5% increase". */
  heading: string;
  /** The heading's "(eff ...)" date, ISO, or null when absent or unreadable. */
  effective: string | null;
  employment: EmploymentType;
  pages: number[];
  columns: PhColumns | null;
  footnotes: PhFootnote[];
}

export interface PhRow {
  /** "Base", "Mid", "Top", "Step 3", or "" for an unlabelled single-amount row. */
  label: string;
  y: number;
  /** Amount per column; null when the printed text did not parse. */
  amounts: Partial<Record<AmountKey, number | null>>;
  /** Amounts that no column header was near (only kept for unlabelled rows). */
  unplaced: number[];
}

export interface PhBlock {
  section: number;
  page: number;
  kind: "range" | "steps" | "flat";
  rows: PhRow[];
  /** Title fragments joined, as printed (asterisk kept). */
  title: string;
  /** Employee group fragments joined ("Executive Management", "SEIU"). */
  group: string;
  /** Source lines of the block, rebuilt from its items. */
  raw: string;
  /** Layout problems found while building the block (broken label sequence and the like). */
  problems: string[];
}

export interface PhParsed {
  sections: PhSection[];
  blocks: PhBlock[];
  /** Text that belongs to no block, heading or footnote. */
  leftovers: { page: number; text: string }[];
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** "7/6/26", "10/12/2026", "03.17.2025" parts to an ISO date, or null when not a real date. */
export function isoFromParts(month: string, day: string, year: string): string | null {
  const y = year.length === 2 ? 2000 + Number(year) : Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(y) || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** The "(eff M/D/YY[YY]" date in a schedule heading, ISO. */
export function headingEffectiveDate(heading: string): string | null {
  const m = /\(\s*eff\.?\s+(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/i.exec(heading);
  return m && m[1] && m[2] && m[3] ? isoFromParts(m[1], m[2], m[3]) : null;
}

/** The first M/D/YYYY or M.D.YYYY date in a footnote, ISO. */
export function footnoteDate(text: string): string | null {
  const m = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(text);
  return m && m[1] && m[2] && m[3] ? isoFromParts(m[1], m[2], m[3]) : null;
}

/** ISO date as M/D/YYYY for labels. */
export function usDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}/${y}`;
}

/** The calendar date of `now` in California (the agencies' own time zone), ISO. */
export function pacificDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

const center = (it: PdfItem) => it.x + it.width / 2;
const trimmed = (it: PdfItem) => collapseWhitespace(it.str);

/** Join title or group fragments top to bottom; a fragment ending in "/" runs into the next one. */
export function joinFragments(items: readonly PdfItem[]): string {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  let out = "";
  for (const it of sorted) {
    const s = trimmed(it);
    if (s === "") continue;
    out = out === "" ? s : out.endsWith("/") ? `${out}${s}` : `${out} ${s}`;
  }
  return collapseWhitespace(out);
}

function linesText(items: readonly PdfItem[]): string {
  return groupLines(items)
    .map((l) => l.text)
    .join("\n");
}

function sectionEmployment(heading: string): EmploymentType {
  if (/\bseasonal\b/i.test(heading)) return "seasonal";
  if (/\bpart[\s-]*time\b/i.test(heading)) return "part_time";
  return "unknown";
}

function columnsFromHeader(header: readonly PdfItem[]): PhColumns | null {
  const group = header.filter((h) => /^Employee/.test(trimmed(h)));
  const step = header.find((h) => /^(?:Range|Step)$/.test(trimmed(h)));
  const amounts = header
    .map((h) => ({ key: AMOUNT_HEADER[trimmed(h)], center: center(h) }))
    .filter((a): a is { key: AmountKey; center: number } => a.key !== undefined);
  if (group.length === 0 || !step || amounts.length === 0) return null;
  return { groupX: Math.min(...group.map((g) => g.x)), stepX: step.x, amounts: amounts.sort((a, b) => a.center - b.center) };
}

/** The amount column nearest an item's centre, or null when none is within 25 points. */
export function amountColumn(it: PdfItem, cols: PhColumns): AmountKey | null {
  let best: { key: AmountKey; d: number } | null = null;
  for (const a of cols.amounts) {
    const d = Math.abs(center(it) - a.center);
    if (!best || d < best.d) best = { key: a.key, d };
  }
  return best && best.d <= 25 ? best.key : null;
}

function startsBlock(label: string): boolean {
  return label === "Base" || /^Step\s+1$/.test(label);
}

function stepNo(label: string): number | null {
  const m = /^Step\s+(\d+)$/.exec(label);
  return m && m[1] ? Number(m[1]) : null;
}

/** Rebuild sections, blocks and leftovers from the PDF's text items. */
export function parseSalaryTable(pdf: Pick<PdfText, "items">): PhParsed {
  const sections: PhSection[] = [];
  const blocks: PhBlock[] = [];
  const leftovers: { page: number; text: string }[] = [];
  const pages = [...new Set(pdf.items.map((i) => i.page))].sort((a, b) => a - b);

  for (const page of pages) {
    const items = pdf.items.filter((i) => i.page === page && trimmed(i) !== "");
    const classification = items.find((i) => trimmed(i) === "Classification");
    const header = classification ? items.filter((i) => Math.abs(i.y - classification.y) <= 7 && HEADER_WORD.test(trimmed(i))) : [];
    const labels = items.filter((i) => LABEL.test(trimmed(i)) && !header.includes(i));
    if (labels.length === 0) {
      const text = linesText(items.filter((i) => !CITY_LINE.test(trimmed(i)) && !FOOTER.test(trimmed(i))));
      if (text !== "") leftovers.push({ page, text });
      continue;
    }
    const firstRowY = Math.min(...labels.map((l) => l.y));
    const headingBottom = header.length > 0 ? Math.min(...header.map((h) => h.y)) : firstRowY;
    const tableTop = header.length > 0 ? Math.max(...header.map((h) => h.y)) : firstRowY - 4;
    const headingItems = items.filter((i) => i.y < headingBottom - 2 && !CITY_LINE.test(trimmed(i)));
    const heading = collapseWhitespace(groupLines(headingItems).map((l) => l.text).join(" "));

    let section = sections[sections.length - 1];
    if (!section || section.heading !== heading) {
      section = { index: sections.length, heading, effective: headingEffectiveDate(heading), employment: sectionEmployment(heading), pages: [], columns: null, footnotes: [] };
      sections.push(section);
    }
    section.pages.push(page);
    if (header.length > 0) {
      const cols = columnsFromHeader(header);
      if (cols) section.columns = cols;
    }
    const cols = section.columns;
    if (!cols) {
      leftovers.push({ page, text: `no column header for "${heading}"; page not read` });
      continue;
    }

    // Sort the body into labels, amounts, title and group fragments.
    const body = items.filter((i) => i.y > tableTop + 1 && !header.includes(i) && !headingItems.includes(i) && !CITY_LINE.test(trimmed(i)));
    const labelItems: PdfItem[] = [];
    const amountItems: PdfItem[] = [];
    const titleItems: PdfItem[] = [];
    const groupItems: PdfItem[] = [];
    const otherItems: PdfItem[] = [];
    for (const it of body) {
      const s = trimmed(it);
      if (FOOTER.test(s)) continue;
      if (FOOTNOTE.test(s)) {
        section.footnotes.push({ page, text: s, date: footnoteDate(s) });
        continue;
      }
      if (LABEL.test(s) && it.x >= cols.stepX - 15 && it.x <= cols.stepX + 40) labelItems.push(it);
      else if (s.startsWith("$")) amountItems.push(it);
      else if (it.x < cols.groupX - 10) titleItems.push(it);
      else if (it.x < cols.stepX - 5) groupItems.push(it);
      else otherItems.push(it);
    }

    // One row per label, with the amounts on its baseline.
    const used = new Set<PdfItem>();
    const rowItems = new Map<PhRow, PdfItem[]>();
    const rows: PhRow[] = labelItems
      .sort((a, b) => a.y - b.y)
      .map((label) => {
        const row: PhRow = { label: trimmed(label), y: label.y, amounts: {}, unplaced: [] };
        const mine = amountItems.filter((a) => !used.has(a) && Math.abs(a.y - label.y) <= 2.5);
        for (const a of mine) {
          used.add(a);
          const key = amountColumn(a, cols);
          if (key === null) continue;
          // Two amounts in one column: keep neither.
          row.amounts[key] = key in row.amounts ? null : parseMoney(trimmed(a));
        }
        rowItems.set(row, [label, ...mine]);
        return row;
      });

    // Group rows into blocks: Base, Mid, Top or Step 1..n.
    const pageBlocks: { block: PhBlock; items: PdfItem[] }[] = [];
    let current: { block: PhBlock; items: PdfItem[] } | null = null;
    for (const row of rows) {
      const prev: PhRow | undefined = current?.block.rows[current.block.rows.length - 1];
      const continues =
        current !== null &&
        prev !== undefined &&
        ((current.block.kind === "range" && ((prev.label === "Base" && row.label === "Mid") || (prev.label === "Mid" && row.label === "Top"))) ||
          (current.block.kind === "steps" && stepNo(row.label) !== null && stepNo(row.label) === (stepNo(prev.label) ?? -1) + 1));
      if (current && continues) {
        current.block.rows.push(row);
        current.items.push(...(rowItems.get(row) ?? []));
        continue;
      }
      const kind: PhBlock["kind"] = stepNo(row.label) !== null ? "steps" : "range";
      current = { block: { section: section.index, page, kind, rows: [row], title: "", group: "", raw: "", problems: [] }, items: [...(rowItems.get(row) ?? [])] };
      if (!startsBlock(row.label)) current.block.problems.push(`block starts with "${row.label}"`);
      pageBlocks.push(current);
    }

    // Amounts with no label on their baseline: single-amount rows ("Police Officer Trainee  Unrep  $34.38").
    const loose = amountItems.filter((a) => !used.has(a)).sort((a, b) => a.y - b.y);
    for (const a of loose) {
      if (used.has(a)) continue;
      const same = loose.filter((b) => !used.has(b) && Math.abs(b.y - a.y) <= 2.5);
      const row: PhRow = { label: "", y: a.y, amounts: {}, unplaced: [] };
      for (const b of same) {
        used.add(b);
        const key = amountColumn(b, cols);
        const value = parseMoney(trimmed(b));
        if (key === null) {
          if (value !== null) row.unplaced.push(value);
        } else row.amounts[key] = key in row.amounts ? null : value;
      }
      pageBlocks.push({ block: { section: section.index, page, kind: "flat", rows: [row], title: "", group: "", raw: "", problems: [] }, items: same });
    }

    // Title and group fragments go to the block whose rows span their baseline (nearest centre wins).
    const ownerOf = (it: PdfItem): (typeof pageBlocks)[number] | null => {
      let best: { entry: (typeof pageBlocks)[number]; d: number } | null = null;
      for (const entry of pageBlocks) {
        const ys = entry.block.rows.map((r) => r.y);
        const y0 = Math.min(...ys) - 4;
        const y1 = Math.max(...ys) + 4;
        if (it.y < y0 || it.y > y1) continue;
        const d = Math.abs(it.y - (y0 + y1) / 2);
        if (!best || d < best.d) best = { entry, d };
      }
      return best?.entry ?? null;
    };
    const titleOf = new Map<PhBlock, PdfItem[]>();
    const groupOf = new Map<PhBlock, PdfItem[]>();
    for (const [list, target] of [
      [titleItems, titleOf],
      [groupItems, groupOf],
    ] as const) {
      for (const it of list) {
        const owner = ownerOf(it);
        if (!owner) {
          leftovers.push({ page, text: trimmed(it) });
          continue;
        }
        owner.items.push(it);
        target.set(owner.block, [...(target.get(owner.block) ?? []), it]);
      }
    }
    for (const it of otherItems) leftovers.push({ page, text: trimmed(it) });

    for (const { block, items: blockItems } of pageBlocks) {
      block.title = joinFragments(titleOf.get(block) ?? []);
      block.group = joinFragments(groupOf.get(block) ?? []);
      block.raw = linesText(blockItems);
      blocks.push(block);
    }
  }
  return { sections, blocks, leftovers };
}

// ---------------------------------------------------------------------------
// Pay
// ---------------------------------------------------------------------------

export interface BlockPay {
  pay: Pay | null;
  /** Why pay is null, or "" when it is not. */
  reason: string;
  /** Checks that failed without making the row unusable (Mid off the midpoint). */
  warnings: string[];
  /** Hours per year the printed annual implies for hourly rows (annual / hourly), when an annual is printed. */
  impliedHours: number | null;
}

const near = (printed: number, computed: number) => Math.abs(printed - computed) <= Math.max(1, computed * ANNUAL_TOLERANCE);

/** Pay for one block, with every check from the module comment. effective_from is set by the caller. */
export function blockPay(block: PhBlock, cols: PhColumns | null): BlockPay {
  const fail = (reason: string): BlockPay => ({ pay: null, reason, warnings: [], impliedHours: null });
  if (block.problems.length > 0) return fail(block.problems.join("; "));
  const keys = new Set(cols?.amounts.map((a) => a.key) ?? []);

  if (block.kind === "flat") {
    const row = block.rows[0];
    if (!row) return fail("empty row");
    const placed = Object.entries(row.amounts) as [AmountKey, number | null][];
    if (placed.length === 1 && placed[0] && placed[0][0] === "hourly" && placed[0][1] !== null) {
      const v = placed[0][1];
      return { pay: buildPay({ min: v, max: v, unit: "hourly" }), reason: "", warnings: [], impliedHours: null };
    }
    if (placed.length === 0 && row.unplaced.length === 1 && row.unplaced[0] !== undefined && row.unplaced[0] < HOURLY_CEILING) {
      const v = row.unplaced[0];
      return {
        pay: buildPay({ min: v, max: v, unit: "hourly" }),
        reason: "",
        warnings: [`the single amount $${v.toFixed(2)} sits between two column headers; read as an hourly rate because it is below $${HOURLY_CEILING}`],
        impliedHours: null,
      };
    }
    return fail("a row with no Base/Mid/Top labels and amounts that cannot be placed in a column");
  }

  if (block.kind === "steps") {
    const values = block.rows.map((r) => r.amounts.hourly ?? null);
    if (values.some((v) => v === null)) return fail("a step amount is missing or did not parse");
    const steps = values as number[];
    if (steps.length < 2) return fail("fewer than two steps");
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1] ?? 0;
      const cur = steps[i] ?? 0;
      if (cur <= prev) return fail(`step ${i + 1} ($${cur}) is not above step ${i} ($${prev})`);
    }
    const min = steps[0] ?? 0;
    const max = steps[steps.length - 1] ?? 0;
    return checked(buildPay({ min, max, unit: "hourly", steps }), [], null);
  }

  // Base / Mid / Top.
  const [base, mid, top] = block.rows;
  if (block.rows.length !== 3 || base?.label !== "Base" || mid?.label !== "Mid" || top?.label !== "Top") return fail("not a complete Base/Mid/Top block");
  const warnings: string[] = [];
  for (const key of keys) {
    const b = base.amounts[key];
    const m = mid.amounts[key];
    const t = top.amounts[key];
    if (b === undefined || m === undefined || t === undefined || b === null || m === null || t === null) return fail(`a ${key} amount is missing or did not parse`);
    if (!(b < t && b <= m && m <= t)) return fail(`${key} amounts are not in order (Base $${b}, Mid $${m}, Top $${t})`);
    const midpoint = (b + t) / 2;
    if (Math.abs(m - midpoint) > midpoint * MID_TOLERANCE) warnings.push(`${key} Mid $${m} is not the midpoint of Base and Top ($${midpoint.toFixed(2)})`);
  }
  const hb = base.amounts.hourly ?? null;
  const ht = top.amounts.hourly ?? null;
  const mb = base.amounts.monthly ?? null;
  const mt = top.amounts.monthly ?? null;
  const ab = base.amounts.annual ?? null;
  const at = top.amounts.annual ?? null;
  const impliedHours = hb !== null && ab !== null ? Math.round(ab / hb) : null;
  // Base and Top must imply the same whole number of hours before it is used for anything.
  const impliedTop = ht !== null && at !== null ? Math.round(at / ht) : null;
  const consistentHours = impliedHours !== null && impliedHours === impliedTop ? impliedHours : null;

  if (mb !== null && mt !== null) {
    if (ab === null || at === null) return fail("monthly printed without annual");
    if (!near(ab, mb * 12) || !near(at, mt * 12)) return fail(`printed annual (${ab}, ${at}) is not monthly x 12 (${mb}, ${mt})`);
    // Monthly is the unit as printed (annual = monthly x 12). hours_per_year records the hours the
    // printed annual and hourly imply (PHPOA sworn rows: about 2,184), so that annual / hours_per_year
    // gives back the printed hourly rate instead of a figure at 2,080 hours.
    return checked(
      buildPay({ min: mb, max: mt, unit: "monthly", hours_per_year: consistentHours ?? HOURS_PER_YEAR, published_annual: { min: ab, max: at } }),
      warnings,
      impliedHours,
    );
  }
  if (hb === null || ht === null) return fail("no hourly amounts");
  if (ab !== null && at !== null) {
    if (!near(ab, hb * HOURS_PER_YEAR) || !near(at, ht * HOURS_PER_YEAR)) {
      return fail(`printed annual ($${ab}, $${at}) is not hourly x ${HOURS_PER_YEAR} ($${hb}, $${ht})`);
    }
    return checked(buildPay({ min: hb, max: ht, unit: "hourly", published_annual: { min: ab, max: at } }), warnings, impliedHours);
  }
  if (keys.has("annual")) return fail("the annual column is empty");
  return checked(buildPay({ min: hb, max: ht, unit: "hourly" }), warnings, impliedHours);
}

function checked(pay: Pay, warnings: string[], impliedHours: number | null): BlockPay {
  const ok = PaySchema.safeParse(pay);
  if (!ok.success) return { pay: null, reason: ok.error.issues.map((i) => i.message).join("; "), warnings, impliedHours };
  return { pay, reason: "", warnings, impliedHours };
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export interface PhEntry {
  block: PhBlock;
  section: PhSection;
  /** Title with the footnote asterisk removed. */
  title: string;
  asterisk: boolean;
  effective: string | null;
  pay: Pay | null;
  bp: BlockPay;
  unit: string;
}

export interface PhBuildResult {
  classes: GovClass[];
  confirm: string[];
  skipped: number;
}

function payUnitWord(unit: PayUnit): string {
  return unit === "hourly" ? "/hr" : unit === "monthly" ? "/mo" : unit === "biweekly" ? "/biweekly" : "/yr";
}

function money(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function rangeText(pay: Pay): string {
  return pay.min === pay.max ? `${money(pay.min)}${payUnitWord(pay.unit)}` : `${money(pay.min)}-${money(pay.max)}${payUnitWord(pay.unit)}`;
}

function variantFrom(entry: PhEntry, label: string, docId: string): PayVariant | null {
  if (!entry.pay) return null;
  return { ...entry.pay, bargaining_unit: entry.unit || null, label, source_document_id: docId, raw_row: entry.block.raw };
}

function entryLabel(entry: PhEntry): string {
  const unit = entry.unit || entry.section.heading;
  return entry.effective ? `${unit}, from ${usDate(entry.effective)}` : unit;
}

/** Turn parsed blocks into classes joined on the normalized title, with pay as of `today` (ISO). */
export function buildPortHuenemeClasses(parsed: PhParsed, agency: AgencyEntry, docId: string, today: string): PhBuildResult {
  const confirm: string[] = [];
  let skipped = 0;
  const entries: PhEntry[] = [];
  const noFootnote: string[] = [];
  const tripleLetters: string[] = [];
  const twoNames: string[] = [];
  const poaHours = new Map<number, string[]>();

  for (const block of parsed.blocks) {
    const section = parsed.sections[block.section];
    if (!section) continue;
    if (block.title === "") {
      skipped++;
      confirm.push(`[CONFIRM: p. ${block.page}: a pay row with no title was skipped. Raw: "${block.raw.replace(/\n/g, " | ")}"]`);
      continue;
    }
    const asterisk = /\*\s*$/.test(block.title);
    const title = collapseWhitespace(block.title.replace(/\*\s*$/, ""));
    let effective = section.effective;
    if (asterisk) {
      const dated = section.footnotes.filter((f) => f.date !== null);
      const first = dated[0];
      if (dated.length === 1 && first?.date) effective = first.date;
      else noFootnote.push(`${title} (${section.heading})`);
    }
    const bp = blockPay(block, section.columns);
    const pay = bp.pay ? { ...bp.pay, effective_from: effective } : null;
    entries.push({ block, section, title, asterisk, effective, pay, bp, unit: block.group });

    if (!pay) confirm.push(`[CONFIRM: pay left null for "${title}" (p. ${block.page}, ${section.heading}): ${bp.reason}. Raw: "${block.raw.replace(/\n/g, " | ")}"]`);
    for (const w of bp.warnings) confirm.push(`[CONFIRM: "${title}" (p. ${block.page}): ${w}. Raw: "${block.raw.replace(/\n/g, " | ")}"]`);
    if (block.kind === "flat" && pay) {
      confirm.push(
        `[CONFIRM: "${title}" (p. ${block.page}) has a single rate with no Base/Mid/Top, employee group "${block.group}", printed under "${section.heading}"; effective_from uses that heading's date.]`,
      );
    }
    if (/([a-z])\1\1/.test(title)) tripleLetters.push(title);
    if (/\band\s+-\s/.test(title)) twoNames.push(title);
    if (pay?.unit === "monthly" && bp.impliedHours !== null && bp.impliedHours !== HOURS_PER_YEAR) {
      poaHours.set(bp.impliedHours, [...(poaHours.get(bp.impliedHours) ?? []), title]);
    }
  }

  // Join on the normalized title.
  const byKey = new Map<string, PhEntry[]>();
  for (const e of entries) {
    const key = normalizeTitle(e.title);
    byKey.set(key, [...(byKey.get(key) ?? []), e]);
  }

  const classes: GovClass[] = [];
  const futureOnly: string[] = [];
  for (const group of byKey.values()) {
    const first = group[0];
    if (!first) continue;
    const perSection = new Map<number, PhEntry[]>();
    for (const e of group) perSection.set(e.section.index, [...(perSection.get(e.section.index) ?? []), e]);
    const duplicated = [...perSection.values()].filter((list) => list.length > 1);

    let primary: PhEntry | null = null;
    const variants: PayVariant[] = [];
    if (duplicated.length > 0) {
      // The same title twice in one schedule: no way to tell which row is the class's pay.
      for (const e of group) {
        const list = perSection.get(e.section.index) ?? [];
        const nth = list.indexOf(e) + 1;
        const label = list.length > 1 ? `${entryLabel(e)} (row ${nth} of ${list.length})` : entryLabel(e);
        const v = variantFrom(e, label, docId);
        if (v) variants.push(v);
      }
      const rows = group.map((e) => `p. ${e.block.page} ${e.pay ? rangeText(e.pay) : "(unreadable)"}`).join("; ");
      confirm.push(`[CONFIRM: "${first.title}" is listed ${group.length} times in "${first.section.heading}" with different pay (${rows}); pay is null and every row is a pay variant. Which row applies, or is one of them another class?]`);
    } else {
      const current = group.filter((e) => e.pay !== null && (e.effective === null || e.effective <= today));
      const ordered = [...current].sort((a, b) => (b.effective ?? "").localeCompare(a.effective ?? "") || entries.indexOf(a) - entries.indexOf(b));
      primary = ordered[0] ?? null;
      for (const e of group) {
        if (e === primary) continue;
        const v = variantFrom(e, entryLabel(e), docId);
        if (v) variants.push(v);
      }
      if (current.length > 1 && primary) {
        const others = current.filter((e) => e !== primary).map((e) => `${entryLabel(e)} ${e.pay ? rangeText(e.pay) : ""}`);
        confirm.push(
          `[CONFIRM: "${first.title}" is in ${current.length} schedules in effect today: pay uses ${entryLabel(primary)} (${primary.pay ? rangeText(primary.pay) : ""}), the most recently effective; ${others.join("; ")} kept as pay variants. Which unit does the class belong to now?]`,
        );
      }
      if (!primary && group.some((e) => e.pay !== null)) {
        const next = group.filter((e) => e.pay !== null && e.effective !== null && e.effective > today);
        if (next.length === group.filter((e) => e.pay !== null).length) futureOnly.push(first.title);
      }
    }

    const lead = primary ?? first;
    classes.push(
      makeClass(agency, {
        title: lead.title,
        bargaining_unit: lead.unit || null,
        // The schedule's section decides, except a title that says Temporary ("Intern (Temporary)" in Part Time Unrep).
        employment_type: employmentTypeFromTitle(lead.title) === "temporary" ? "temporary" : lead.section.employment,
        pay: primary?.pay ?? null,
        pay_variants: variants,
        source_document_id: docId,
        raw_row: primary ? primary.block.raw : group.map((e) => e.block.raw).join("\n"),
      }),
    );
  }

  const retyped = classes.filter((c) => c.employment_type === "temporary" && entries.some((e) => e.title === c.title && e.section.employment !== "temporary"));
  if (retyped.length > 0) {
    confirm.push(
      `[CONFIRM: ${retyped.map((c) => `"${c.title}"`).join(", ")} ${retyped.length === 1 ? "is" : "are"} printed in a part-time or seasonal schedule but the title says Temporary; employment_type is temporary. Which is right?]`,
    );
  }
  if (futureOnly.length > 0) {
    const sectionsWithFuture = [...new Set(entries.filter((e) => e.effective !== null && e.effective > today).map((e) => `"${e.section.heading}"`))];
    confirm.push(
      `[CONFIRM: ${futureOnly.length} classes have no rate in effect on ${today}: their only schedule, ${sectionsWithFuture.join(", ")}, is future-dated, so pay is null and the future rate is a pay variant with effective_from. ` +
        `Rerun on or after the effective date to make it current. The current rates may be in a per-unit PDF on the Compensation-MOAs page (survey: View/10401, 10404, 10232, 10231), which is not an allowed auto-fetch document. ` +
        `Classes: ${futureOnly.join("; ")}.]`,
    );
  }
  if (noFootnote.length > 0) {
    confirm.push(`[CONFIRM: these titles carry an asterisk but their schedule prints no dated footnote, so effective_from is the schedule's date: ${noFootnote.join("; ")}. What does the asterisk mean?]`);
  }
  for (const [hours, titles] of poaHours) {
    confirm.push(
      `[CONFIRM: in the PHPOA schedule the printed annual is monthly x 12 and equals about hourly x ${hours} (not 2,080) for: ${titles.join("; ")}. These rows use the monthly unit as printed, with hours_per_year ${hours} (implied by printed annual / printed hourly, not printed itself), so annual / hours_per_year gives the printed hourly rate. Is ${hours} hours a year the schedule for these classes?]`,
    );
  }
  if (tripleLetters.length > 0) confirm.push(`[CONFIRM: possible typo in the printed title (a lower-case letter three times in a row), kept as printed: ${tripleLetters.join("; ")}.]`);
  if (twoNames.length > 0) {
    confirm.push(`[CONFIRM: these seasonal titles read like two positions sharing one rate ("X and - Y"); kept as one class with the title as printed: ${twoNames.join("; ")}. Split them?]`);
  }
  for (const l of parsed.leftovers) {
    skipped++;
    confirm.push(`[CONFIRM: p. ${l.page}: text that belongs to no pay row was not read: "${l.text.replace(/\n/g, " | ")}"]`);
  }
  for (const s of parsed.sections) {
    if (s.effective === null) confirm.push(`[CONFIRM: no "(eff ...)" date could be read from the heading "${s.heading}"; effective_from is null for its rows.]`);
  }
  return { classes, confirm, skipped };
}

// ---------------------------------------------------------------------------
// Source document and parser
// ---------------------------------------------------------------------------

/** Notes for the source document, built from what the PDF prints. */
export function documentNotes(parsed: PhParsed, fetched: Pick<FetchedSource, "final_url">): string {
  const title = /\/View\/\d+\/([^/?#]+)/.exec(fetched.final_url)?.[1]?.replace(/-/g, " ");
  const parts = parsed.sections.map((s) => {
    const notes = s.footnotes.map((f) => `footnote "${f.text}"`);
    return `${s.heading} (pages ${s.pages.join(", ")})${notes.length > 0 ? `, ${notes.join(", ")}` : ""}`;
  });
  return [
    title ? `Download name: "${title}".` : "",
    `Schedules and effective dates as printed: ${parts.join("; ")}.`,
    "No resolution number or adoption date is printed. Base/Mid/Top hourly with annual (PHPOA also monthly); seasonal rows Step 1-10 hourly; part-time rows hourly only.",
  ]
    .filter((s) => s !== "")
    .join(" ");
}

export const portHuenemeParser: GovParser = {
  agency: AGENCY_SLUG,
  name: "city-of-port-hueneme-salary-table",
  version: "1.1.0",
  async parse(ctx): Promise<ParseResult> {
    const spec = getDocument(ctx.agency, DOCUMENT_ID);
    if (!spec.url) throw new Error(`${AGENCY_SLUG}/${DOCUMENT_ID} has no URL`);
    const fetched = await ctx.fetch(spec.url);
    const pdf = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));
    return buildPortHuenemeResult(ctx.agency, pdf, fetched, pacificDate(ctx.now));
  },
};

/** The whole parse from extracted items (tests call this with fixtures). */
export function buildPortHuenemeResult(agency: AgencyEntry, pdf: Pick<PdfText, "items">, fetched: FetchedSource, today: string): ParseResult {
  const parsed = parseSalaryTable(pdf);
  const doc = sourceDocument(agency, DOCUMENT_ID, fetched, {
    effective_date: null,
    adopted_date: null,
    adoption_ref: null,
    adoption_url: null,
    status: "hr_report",
    notes: documentNotes(parsed, fetched),
  });
  const built = buildPortHuenemeClasses(parsed, agency, doc.id, today);
  const confirm = [
    "[CONFIRM: View/10402 prints no resolution number or adoption date and its schedules have different effective dates, so the document's effective_date is null and its status is hr_report (a compiled salary table). Are these the council-approved MOA schedules, and under which resolutions?]",
    ...built.confirm,
  ];
  return { source_documents: [doc], classes: built.classes, skipped: built.skipped, confirm };
}
