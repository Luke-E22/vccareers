/**
 * City of Ojai: "CITY OF OJAI Salary Schedule Effective July 6, 2026", Exhibit A to Reso 2026-26
 * (adopted 06/23/26), DocumentCenter/View/3042 (linked from https://ojai.ca.gov/549/Salary-Schedule).
 *
 * - Page 1 opens with ELECTED OFFICIALS and a monthly amount each.
 * - Pages 1-2: every classification with its salary range code and hourly Steps A-E, in groups
 *   (Executive Management, Senior Management, Management Employees, Regular Employees, Hourly Rated
 *   Positions). A leading "*" marks a class "Exempt from the Fair Labor Standards Act (FLSA)".
 *   Specialty pay tables (standby, trolley retention, certifications) follow; they are not classes.
 * - Page 3: the range table, hourly, monthly and annual Steps A-E per range code (24F-60F, MGMT,
 *   MGMT2, MGMT3, ASDIR, DIR, ACM; 12R-27R hourly only; OPEN).
 *
 * Classes join the range table on range code. Pay is the class row's hourly steps at 2,080 hours;
 * when the range table prints annual figures for the same steps, they are copied as published.
 */
import { readFile } from "node:fs/promises";
import type { AgencyEntry } from "../agencies";
import { DEFAULT_HOURS_PER_YEAR, buildPay, type GovClass, type Pay } from "../contract";
import { employmentTypeFromTitle } from "../normalize";
import { columnsFromAnchors, extractPdfItems, groupLines, joinItems, splitColumns, type ColumnSpec, type PdfItem, type PdfLine } from "../pdf";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { cell, cellText, cellValue, centerX, isEmptyCell, parseLongDate, parseSlashDate, publishedClose, rangeProblem, stepsFromCells, type Cell } from "./valley-common";

export const OJAI_DOC = "salary-schedule-2026";
const STEPS = ["A", "B", "C", "D", "E"] as const;

export interface OjaiClassRow {
  kind: "class";
  /** Title as printed, without the leading "*". */
  title: string;
  exempt: boolean;
  /** The Range column as printed: a range code, "Contract" or "Flat Rate". */
  range: string;
  steps: Cell[];
  group: string | null;
  text: string;
  page: number;
}

export interface OjaiElectedRow {
  kind: "elected";
  title: string;
  monthly: Cell;
  text: string;
  page: number;
}

export interface OjaiRange {
  code: string;
  hourly: Cell[];
  monthly: Cell[];
  annual: Cell[];
  text: string;
}

export interface OjaiSchedule {
  resolution: string | null;
  adoptedText: string | null;
  adopted: string | null;
  effectiveText: string | null;
  effective: string | null;
  /** The legend for the asterisk was found. */
  flsaLegend: boolean;
  classes: OjaiClassRow[];
  elected: OjaiElectedRow[];
  ranges: Map<string, OjaiRange>;
  groups: string[];
  /** Specialty pay table headings (not classes). */
  specialty: string[];
  unrecognized: string[];
}

const IGNORED = /^(?:CITY OF OJAI|Salary(?: Schedule| Ranges)?|HOURLY|HOURLY MONTHLY ANNUAL|EXHIBIT A)$/i;

function stepAnchors(line: PdfLine): { key: string; x: number }[] {
  return line.items.filter((it) => /^Step [A-E]$/i.test(it.str.trim())).map((it) => ({ key: it.str.trim().slice(-1).toUpperCase(), x: centerX(it) }));
}

function headerBounds(anchors: { key: string; x: number }[]): { cols: ColumnSpec[]; x0: number } | null {
  const sorted = [...anchors].sort((p, q) => p.x - q.x);
  const [a0, a1] = sorted;
  const last = sorted[sorted.length - 1];
  if (!a0 || !a1 || !last) return null;
  const half = (a1.x - a0.x) / 2;
  return { cols: columnsFromAnchors(sorted, { x0: a0.x - half, x1: last.x + half }), x0: a0.x - half };
}

/** Rebuild the classification tables and the range table. Pure: no I/O. */
export function parseOjaiSchedule(items: readonly PdfItem[]): OjaiSchedule {
  const out: OjaiSchedule = {
    resolution: null,
    adoptedText: null,
    adopted: null,
    effectiveText: null,
    effective: null,
    flsaLegend: false,
    classes: [],
    elected: [],
    ranges: new Map(),
    groups: [],
    specialty: [],
    unrecognized: [],
  };
  type Mode =
    | { kind: "none" }
    | { kind: "elected"; valueX0: number }
    | { kind: "classes"; rangeX0: number; cols: ColumnSpec[]; stepsX0: number }
    | { kind: "specialty" }
    | { kind: "ranges"; cols: ColumnSpec[]; x0: number };
  let mode: Mode = { kind: "none" };
  let group: string | null = null;

  for (const line of groupLines(items)) {
    const text = line.text;
    const reso = /^Reso\s+(\S+)$/i.exec(text);
    if (reso?.[1]) {
      out.resolution ??= reso[1];
      continue;
    }
    const adopted = /^Adopted\s+(\S+)$/i.exec(text);
    if (adopted?.[1]) {
      out.adoptedText ??= text;
      out.adopted ??= parseSlashDate(adopted[1]);
      continue;
    }
    const eff = /^Effective\s+(.+)$/i.exec(text);
    if (eff?.[1]) {
      out.effectiveText ??= text;
      out.effective ??= parseLongDate(eff[1]);
      continue;
    }
    if (/^\*\s*Denotes Classification Exempt from the Fair Labor Standards Act/i.test(text)) {
      out.flsaLegend = true;
      continue;
    }
    if (IGNORED.test(text)) continue;

    const elected = /^ELECTED OFFICIALS\b/i.exec(text);
    if (elected) {
      const monthly = line.items.find((it) => /^Monthly$/i.test(it.str.trim()));
      if (!monthly) out.unrecognized.push(text);
      else mode = { kind: "elected", valueX0: monthly.x - 8 };
      continue;
    }
    if (/^Classification\s+Range\b/i.test(text)) {
      const range = line.items.find((it) => /^Range$/i.test(it.str.trim()));
      const bounds = headerBounds(stepAnchors(line));
      if (!range || !bounds || bounds.cols.length !== STEPS.length) out.unrecognized.push(text);
      else mode = { kind: "classes", rangeX0: range.x - 8, cols: bounds.cols, stepsX0: bounds.x0 };
      continue;
    }
    if (/^Range\s+Step A\b/i.test(text)) {
      // Range table: three groups of Steps A-E (hourly, monthly, annual), left to right.
      const anchors = stepAnchors(line).sort((p, q) => p.x - q.x);
      if (anchors.length !== 3 * STEPS.length) {
        out.unrecognized.push(text);
        continue;
      }
      const kinds = ["hourly", "monthly", "annual"];
      const keyed = anchors.map((a, i) => ({ key: `${kinds[Math.floor(i / STEPS.length)] ?? "?"}-${a.key}`, x: a.x }));
      const bounds = headerBounds(keyed);
      if (!bounds) out.unrecognized.push(text);
      else mode = { kind: "ranges", cols: bounds.cols, x0: bounds.x0 };
      continue;
    }
    if (/^SPECIALTY PAY\b/i.test(text)) {
      out.specialty.push(text);
      mode = { kind: "specialty" };
      continue;
    }
    if (mode.kind === "specialty") continue;

    // A group heading inside the class table: ALL CAPS words, no amounts.
    if (mode.kind === "classes" && /^[A-Z][A-Z &/-]+$/.test(text)) {
      group = text;
      out.groups.push(text);
      continue;
    }

    const m = mode;
    if (m.kind === "elected") {
      const title = joinItems(line.items.filter((it) => it.x < m.valueX0));
      const value = joinItems(line.items.filter((it) => it.x >= m.valueX0));
      if (title === "" || value === "") out.unrecognized.push(text);
      else out.elected.push({ kind: "elected", title, monthly: cell(value), text, page: line.page });
      continue;
    }
    if (m.kind === "classes") {
      const titleText = joinItems(line.items.filter((it) => it.x < m.rangeX0));
      const range = joinItems(line.items.filter((it) => it.x >= m.rangeX0 && it.x < m.stepsX0));
      const cells = splitColumns({ items: line.items.filter((it) => it.x >= m.stepsX0) }, m.cols, { anchor: "center" });
      const exempt = /^\*/.test(titleText);
      const title = titleText.replace(/^\*\s*/, "");
      if (title === "" || cells._unassigned) {
        out.unrecognized.push(text);
        continue;
      }
      out.classes.push({ kind: "class", title, exempt, range, steps: STEPS.map((s) => cell(cells[s])), group, text, page: line.page });
      continue;
    }
    if (m.kind === "ranges") {
      const code = joinItems(line.items.filter((it) => it.x < m.x0));
      const cells = splitColumns({ items: line.items.filter((it) => it.x >= m.x0) }, m.cols, { anchor: "center" });
      if (!/^[A-Z0-9]+$/i.test(code) || cells._unassigned) {
        out.unrecognized.push(text);
        continue;
      }
      const pick = (kind: string) => STEPS.map((s) => cell(cells[`${kind}-${s}`]));
      if (out.ranges.has(code)) out.unrecognized.push(text);
      else out.ranges.set(code, { code, hourly: pick("hourly"), monthly: pick("monthly"), annual: pick("annual"), text });
      continue;
    }
    out.unrecognized.push(text);
  }
  return out;
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface OjaiClassPay {
  pay: Pay | null;
  problem: string | null;
  notes: string[];
  /** The range table row used for published annual figures, if any. */
  range: OjaiRange | null;
}

/**
 * Pay for a class row: its own hourly Steps A-E (or a single flat rate) at 2,080 hours. When the
 * range table row for its code prints the same hourly steps and annual Steps A and E, those annual
 * figures are copied as published.
 */
export function ojaiClassPay(row: OjaiClassRow, ranges: ReadonlyMap<string, OjaiRange>): OjaiClassPay {
  const notes: string[] = [];
  const hours = DEFAULT_HOURS_PER_YEAR;
  const range = ranges.get(row.range) ?? null;
  const fail = (problem: string): OjaiClassPay => ({ pay: null, problem, notes, range });

  let min: number;
  let max: number;
  let steps: number[] | null;
  const s = stepsFromCells(row.steps);
  if ("problem" in s) {
    // Steps A and E only (the OPEN range): a minimum and a maximum, no steps.
    const a = cellValue(row.steps[0]);
    const e = cellValue(row.steps[STEPS.length - 1]);
    if (a === null || e === null || !row.steps.slice(1, -1).every(isEmptyCell)) return fail(s.problem);
    [min, max, steps] = [a, e, null];
  } else {
    ({ min, max, steps } = s);
  }
  const limit = rangeProblem(min, max, "hourly", hours);
  if (limit) return fail(`hourly ${money(min)}-${money(max)}: ${limit}`);

  let published: { min: number; max: number } | undefined;
  if (range) {
    const same = row.steps.every((c, i) => {
      const r = range.hourly[i];
      return (isEmptyCell(c) && isEmptyCell(r)) || (c.kind === "value" && r?.kind === "value" && c.value === r.value);
    });
    if (!same) {
      notes.push(`its hourly steps (${row.steps.map((c) => cellText(c) || "-").join(", ")}) differ from range ${range.code} (${range.hourly.map((c) => cellText(c) || "-").join(", ")}); the class row is used`);
    } else {
      const aMin = cellValue(range.annual[0]);
      const aMax = cellValue(range.annual[STEPS.length - 1]);
      if (aMin !== null && aMax !== null) {
        if (publishedClose(aMin, min * hours) && publishedClose(aMax, max * hours)) published = { min: aMin, max: aMax };
        else notes.push(`range ${range.code} annual ${money(aMin)}-${money(aMax)} is not hourly x ${hours}; annual pay computed instead`);
      }
      // Cross-checks: monthly = annual / 12, annual = hourly x 2,080 for every step.
      STEPS.forEach((step, i) => {
        const h = cellValue(range.hourly[i]);
        const m = cellValue(range.monthly[i]);
        const y = cellValue(range.annual[i]);
        if (h !== null && y !== null && !publishedClose(y, h * hours)) notes.push(`range ${range.code} Step ${step}: annual ${money(y)} is not hourly ${money(h)} x ${hours}`);
        if (m !== null && y !== null && Math.abs(m - y / 12) > 0.01) notes.push(`range ${range.code} Step ${step}: monthly ${money(m)} is not annual ${money(y)} / 12`);
      });
    }
  }
  return { pay: buildPay({ min, max, unit: "hourly", hours_per_year: hours, steps, published_annual: published }), problem: null, notes, range };
}

export interface OjaiBuild {
  classes: GovClass[];
  confirm: string[];
  skipped: number;
}

export function buildOjaiClasses(agency: AgencyEntry, docId: string, schedule: OjaiSchedule): OjaiBuild {
  const confirm: string[] = [];
  let skipped = 0;
  for (const t of schedule.unrecognized) {
    skipped += 1;
    confirm.push(`Line not read as a class or range row: "${t}".`);
  }
  if (!schedule.flsaLegend) confirm.push("The asterisk legend (FLSA exempt) was not found, so flsa_status is null for every class.");

  const classes: GovClass[] = [];
  // The document's effective date ("Effective July 6, 2026") applies to every pay row.
  const effective = schedule.effective;
  for (const row of schedule.elected) {
    const value = cellValue(row.monthly);
    if (value === null) confirm.push(`${row.title} (elected): monthly amount "${cellText(row.monthly)}" not readable; pay left null.`);
    classes.push(
      makeClass(agency, {
        title: row.title,
        employment_type: "unknown",
        pay: value === null ? null : buildPay({ min: value, max: value, unit: "monthly", effective_from: effective }),
        source_document_id: docId,
        raw_row: row.text,
        // An elected office: one flat amount is one person's pay (README rule 6).
        caveats: ["single_incumbent"],
      }),
    );
  }
  if (schedule.elected.length > 0) {
    confirm.push(
      `Elected offices (${schedule.elected.map((r) => r.title).join(", ")}) are included as classes with their published monthly amount. Keep them in the jobs catalog?`,
    );
  }

  const hourlyRated: string[] = [];
  for (const row of schedule.classes) {
    const r = ojaiClassPay(row, schedule.ranges);
    // "HOURLY RATED POSITIONS": the annual figure is the hourly rate x 2,080, not a salary.
    const isHourlyRated = row.group !== null && /^HOURLY RATED\b/i.test(row.group);
    if (isHourlyRated) hourlyRated.push(row.title);
    if (r.problem) confirm.push(`${row.title} (range ${row.range || "none"}): ${r.problem}; pay left null.`);
    for (const n of r.notes) confirm.push(`${row.title}: ${n}.`);
    const known = schedule.ranges.has(row.range);
    if (!known && row.range !== "" && !/^(?:Contract|Flat Rate)$/i.test(row.range)) {
      confirm.push(`${row.title}: range "${row.range}" is not in the range table.`);
    }
    classes.push(
      makeClass(agency, {
        title: row.title,
        // "Contract" and "Flat Rate" are printed in the Range column but are not range codes.
        range_code: known ? row.range : null,
        flsa_status: schedule.flsaLegend ? (row.exempt ? "exempt" : "non_exempt") : null,
        employment_type: employmentTypeFromTitle(row.title) ?? "unknown",
        pay: r.pay ? { ...r.pay, effective_from: effective } : null,
        source_document_id: docId,
        raw_row: r.pay?.annual_basis === "published" && r.range ? `${row.text}\n${r.range.text}` : row.text,
        extra_acronyms: ["OTT"],
        caveats: isHourlyRated && r.pay?.unit === "hourly" ? ["annual_is_full_time_equivalent"] : [],
      }),
    );
  }

  if (hourlyRated.length > 0) {
    confirm.push(
      `[CONFIRM: ${hourlyRated.length} classes are under "HOURLY RATED POSITIONS" (${hourlyRated.join(", ")}). The schedule does not say part-time, seasonal or temporary, so employment_type stays unknown; their annual figures are hourly x 2,080 (flagged annual_is_full_time_equivalent). Are they part-time?]`,
    );
  }
  const seen = new Set<string>();
  const unique = classes.filter((c) => {
    if (!seen.has(c.key)) {
      seen.add(c.key);
      return true;
    }
    skipped += 1;
    confirm.push(`"${c.title}" is listed twice; kept the first row and skipped "${c.raw_row}".`);
    return false;
  });
  return { classes: unique, confirm, skipped };
}

export const ojaiParser: GovParser = {
  agency: "city-of-ojai",
  name: "city-of-ojai-salary-schedule",
  version: "1.1.0",
  async parse(ctx): Promise<ParseResult> {
    const spec = ctx.agency.documents.find((d) => d.id === OJAI_DOC);
    if (!spec?.url) throw new Error(`city-of-ojai has no URL for ${OJAI_DOC}`);
    const fetched = await ctx.fetch(spec.url);
    const { items } = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));
    const schedule = parseOjaiSchedule(items);
    ctx.log(`${schedule.classes.length} classes, ${schedule.elected.length} elected offices, ${schedule.ranges.size} ranges`);

    const confirm: string[] = [];
    if (!schedule.effective) confirm.push(`Effective date not read (line "${schedule.effectiveText ?? "missing"}").`);
    if (!schedule.adopted || !schedule.resolution) confirm.push(`Adoption not read (lines "${schedule.resolution ?? "missing"}", "${schedule.adoptedText ?? "missing"}").`);
    const adopted = schedule.adopted !== null && schedule.resolution !== null;
    const doc = sourceDocument(ctx.agency, OJAI_DOC, fetched, {
      effective_date: schedule.effective,
      adopted_date: schedule.adopted,
      adoption_ref: schedule.resolution ? `Reso ${schedule.resolution}` : null,
      adoption_url: null,
      status: adopted ? "adopted" : "hr_report",
      notes:
        `Exhibit A to Reso ${schedule.resolution ?? "?"}, "${schedule.adoptedText ?? ""}", "${schedule.effectiveText ?? ""}". ` +
        `Pages 1-2: elected officials (monthly) and ${schedule.classes.length} classifications with range code and hourly Steps A-E; ` +
        '"* Denotes Classification Exempt from the Fair Labor Standards Act (FLSA)". ' +
        `Page 3: ${schedule.ranges.size} salary ranges with hourly, monthly and annual Steps A-E. Classes join the range table on range code; ` +
        "annual figures are copied from it as published where its hourly steps match the class row. " +
        `Specialty pay tables are not parsed: ${schedule.specialty.join("; ") || "none"}.`,
    });
    const built = buildOjaiClasses(ctx.agency, doc.id, schedule);
    return { source_documents: [doc], classes: built.classes, skipped: built.skipped, confirm: [...confirm, ...built.confirm] };
  },
};
