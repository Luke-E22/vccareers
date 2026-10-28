/**
 * City of Fillmore: "CITY OF FILLMORE ALL EMPLOYEE PAY SCHEDULE", DocumentCenter/View/807
 * (linked from https://www.fillmoreca.gov/1361/Employee-Compensation-and-Benefits).
 *
 * Three pages, rotated 90 degrees (pdf.ts turns them into reading order). Page 1 holds the step
 * tables, one per group: title, range, annual hours, Steps 1-7, each "$" left-aligned and its
 * amount right-aligned in the step column.
 * - Mid-management/management and confidential rows are annual amounts.
 * - IUOE Local 501 rows are hourly; every row states its annual hours (1,885 or 2,080).
 * - FPFA IAFF Local 5382 rows appear twice, as annual amounts and as hourly rates, at 2,912 hours
 *   (a "*Temporary Alternative Schedule*" row at 2,080 hours follows each class).
 * Page 2 holds part-time hourly rates (Min, Max) and paid fire volunteer rates (hourly, or a
 * daily/per-shift Min and Max). Page 3 is CalPERS special compensation, which is not a class.
 *
 * Hourly pay is annualized with the hours the row states. Fire classes use the hourly row at
 * 2,912 hours as pay, with the annual row's figures copied as published; the alternative schedule
 * becomes a pay variant of the same class.
 */
import { readFile } from "node:fs/promises";
import type { AgencyEntry } from "../agencies";
import { DEFAULT_HOURS_PER_YEAR, buildPay, type GovClass, type Pay, type PayUnit, type PayVariant } from "../contract";
import { employmentTypeFromTitle, isAllCaps, slugify, titleCase } from "../normalize";
import { extractPdfItems, groupLines, joinItems, splitColumns, type ColumnSpec, type PdfItem, type PdfLine } from "../pdf";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { cell, cellText, cellValue, columnsFromStarts, isEmptyCell, parseLongDate, publishedClose, rangeProblem, stepsFromCells, type Cell } from "./valley-common";

export const FILLMORE_DOC = "pay-schedule-2026";
const STEP_COUNT = 7;

type SectionKind = "steps" | "minmax" | "volunteer" | "special";

interface Section {
  kind: SectionKind;
  /** The group heading as printed ("IUOE, Local 501"). */
  heading: string;
  /** "annual" or "hourly" for step tables. */
  unit: PayUnit | null;
  confidential: boolean;
}

export interface FillmoreStepRow {
  kind: "steps";
  section: Section;
  /** Title as printed, markers included ("Executive Assistant*"). */
  rawTitle: string;
  range: string;
  hours: string;
  steps: Cell[];
  text: string;
  page: number;
}

export interface FillmoreMinMaxRow {
  kind: "minmax";
  section: Section;
  rawTitle: string;
  min: Cell;
  max: Cell;
  text: string;
  page: number;
}

export interface FillmoreVolunteerRow {
  kind: "volunteer";
  section: Section;
  rawTitle: string;
  hourly: Cell;
  shiftMin: Cell;
  shiftMax: Cell;
  /** Lines with values but no title, printed just above this row (a wrapped cell). */
  lead: string[];
  text: string;
  page: number;
}

export type FillmoreRow = FillmoreStepRow | FillmoreMinMaxRow | FillmoreVolunteerRow;

export interface FillmoreSchedule {
  /** "Effective July 1, 2026" as printed, and parsed. */
  effectiveText: string | null;
  effective: string | null;
  /** The "Adopted 03/13/18, Revised/Updated ..." footer. */
  footer: string | null;
  rows: FillmoreRow[];
  /** Lines inside a table that were not read as a row. */
  unrecognized: string[];
  /** Section headings seen, in order. */
  sections: string[];
}

const DOC_LINE = /^(?:CITY OF FILLMORE ALL EMPLOYEE PAY SCHEDULE|Page \d+)$/i;

/** A group heading for a step table: "<group> ANNUAL SALARY STEPS 1-7" or "<group> HOURLY SALARY STEPS 1-7". */
function stepHeading(text: string): { group: string; unit: PayUnit } | null {
  const m = /^(.*?)\s*\b(ANNUAL|ANNUALLY|HOURLY) SALARY STEPS 1-7$/i.exec(text);
  if (!m || m[2] === undefined) return null;
  return { group: (m[1] ?? "").trim(), unit: m[2].toUpperCase() === "HOURLY" ? "hourly" : "annual" };
}

function itemX(line: PdfLine, re: RegExp): number | null {
  const it = line.items.find((i) => re.test(i.str.trim()));
  return it ? it.x : null;
}

/** Rebuild the tables from the schedule's text items. Pure: no I/O. */
export function parseFillmoreSchedule(items: readonly PdfItem[]): FillmoreSchedule {
  const out: FillmoreSchedule = { effectiveText: null, effective: null, footer: null, rows: [], unrecognized: [], sections: [] };
  // Declared with casts so TypeScript does not narrow them to null (startSection assigns them).
  let section = null as Section | null;
  let cols = null as ColumnSpec[] | null;
  let titleX1 = 0;
  let lastRangeX = 205;
  let volunteerHourlyX: number | null = null;
  let pendingLead: string[] = [];
  let pendingLeadCells: PdfItem[] = [];

  const flushLead = () => {
    for (const t of pendingLead) out.unrecognized.push(t);
    pendingLead = [];
    pendingLeadCells = [];
  };
  /** keepColumns: a continuation table with no header row of its own (the fire HOURLY table). */
  const startSection = (s: Section, keepColumns = false) => {
    flushLead();
    section = s;
    if (!keepColumns) cols = null;
    if (!keepColumns) out.sections.push(s.heading);
  };

  for (const line of groupLines(items)) {
    const text = line.text;
    if (DOC_LINE.test(text)) continue;
    const eff = /^Effective\s+(.+)$/i.exec(text);
    if (eff?.[1]) {
      out.effectiveText ??= text;
      out.effective ??= parseLongDate(eff[1]);
      continue;
    }
    if (/^Adopted\s/i.test(text)) {
      out.footer ??= text;
      continue;
    }
    if (/CALPERS REPORTABLE SPECIAL COMPENSATION|^UNIT and\/or DEPT/i.test(text)) {
      if (section?.kind !== "special") startSection({ kind: "special", heading: "CalPERS reportable special compensation", unit: null, confidential: false });
      continue;
    }
    // Page 3 lists allowances (uniform, certification, bilingual pay), not classes.
    if (section?.kind === "special") continue;

    const sh = stepHeading(text);
    if (sh) {
      const continuation = sh.group === "" && section?.kind === "steps";
      const heading = continuation && section ? section.heading : sh.group;
      startSection({ kind: "steps", heading, unit: sh.unit, confidential: /CONFIDENTIAL/i.test(heading) }, continuation);
      continue;
    }
    if (/^REPRESENTED EMPLOYEES$/i.test(text) || /^HOURLY RATE$/i.test(text)) continue;
    if (/^PART-TIME\b.*EMPLOYEES$/i.test(text)) {
      startSection({ kind: "minmax", heading: text, unit: "hourly", confidential: false });
      continue;
    }
    if (/^PAID FIRE VOLUNTEER PERSONNEL\b/i.test(text)) {
      startSection({ kind: "volunteer", heading: "PAID FIRE VOLUNTEER PERSONNEL", unit: null, confidential: false });
      volunteerHourlyX = itemX(line, /^HOURLY$/i);
      continue;
    }

    if (/^Job Title\b/i.test(text)) {
      if (!section) {
        out.unrecognized.push(text);
        continue;
      }
      if (section.kind === "steps") {
        const rangeX = itemX(line, /^Range$/i) ?? lastRangeX;
        lastRangeX = rangeX;
        const hoursX = itemX(line, /^Annual Hours$/i);
        const stepXs = Array.from({ length: STEP_COUNT }, (_v, i) => itemX(line, new RegExp(`^Step ${i + 1}$`, "i")));
        if (hoursX === null || stepXs.some((x) => x === null)) {
          out.unrecognized.push(text);
          continue;
        }
        titleX1 = rangeX - 8;
        cols = columnsFromStarts(
          [
            { key: "range", x: titleX1 + 3 },
            { key: "hours", x: hoursX },
            ...stepXs.map((x, i) => ({ key: `step${i + 1}`, x: x as number })),
          ],
          3,
        );
      } else if (section.kind === "minmax") {
        const minX = itemX(line, /^Min$/i);
        const maxX = itemX(line, /^Max$/i);
        if (minX === null || maxX === null) {
          out.unrecognized.push(text);
          continue;
        }
        titleX1 = minX - 3;
        cols = columnsFromStarts([{ key: "min", x: minX }, { key: "max", x: maxX }], 3);
      } else if (section.kind === "volunteer") {
        const minX = itemX(line, /^Min$/i);
        const maxX = itemX(line, /^Max$/i);
        if (minX === null || maxX === null || volunteerHourlyX === null) {
          out.unrecognized.push(text);
          continue;
        }
        titleX1 = volunteerHourlyX - 3;
        cols = columnsFromStarts([{ key: "hourly", x: volunteerHourlyX }, { key: "shiftMin", x: minX }, { key: "shiftMax", x: maxX }], 3);
      }
      continue;
    }

    if (!section || !cols) {
      out.unrecognized.push(text);
      continue;
    }
    const titleItems = line.items.filter((it) => it.x < titleX1);
    const valueItems = line.items.filter((it) => it.x >= titleX1);
    const rawTitle = joinItems(titleItems);
    const cells = splitColumns({ items: valueItems }, cols);
    const current: Section = section;

    if (rawTitle === "") {
      if (current.kind === "volunteer") {
        // A wrapped cell printed above its row ("$25/hr. or$600" over "... Shift").
        pendingLead.push(text);
        pendingLeadCells.push(...valueItems);
      } else {
        out.unrecognized.push(text);
      }
      continue;
    }
    if (cells._unassigned) {
      out.unrecognized.push(text);
      continue;
    }
    if (current.kind === "steps") {
      out.rows.push({
        kind: "steps",
        section: current,
        rawTitle,
        range: cells.range ?? "",
        hours: cells.hours ?? "",
        steps: Array.from({ length: STEP_COUNT }, (_v, i) => cell(cells[`step${i + 1}`])),
        text,
        page: line.page,
      });
    } else if (current.kind === "minmax") {
      out.rows.push({ kind: "minmax", section: current, rawTitle, min: cell(cells.min), max: cell(cells.max), text, page: line.page });
    } else if (current.kind === "volunteer") {
      const lead = pendingLead;
      const leadCells = pendingLeadCells.length > 0 ? splitColumns({ items: pendingLeadCells }, cols) : {};
      const join = (key: string) => [leadCells[key], cells[key]].filter((s) => s !== undefined && s !== "").join(" ");
      out.rows.push({
        kind: "volunteer",
        section: current,
        rawTitle,
        hourly: cell(join("hourly")),
        shiftMin: cell(join("shiftMin")),
        shiftMax: cell(join("shiftMax")),
        lead,
        text: [...lead, text].join("\n"),
        page: line.page,
      });
      pendingLead = [];
      pendingLeadCells = [];
    }
  }
  flushLead();
  return out;
}

/** Split the markers off a printed title: a trailing "*" and a "*Temporary Alternative Schedule*" suffix. */
export function fillmoreTitle(raw: string): { title: string; asterisk: boolean; schedule: string | null } {
  let title = raw.trim();
  let schedule: string | null = null;
  const sched = /\s*\*([^*]+)\*\s*$/.exec(title);
  if (sched?.[1]) {
    schedule = sched[1].trim();
    title = title.slice(0, sched.index).trim();
  }
  let asterisk = false;
  if (/\*\s*$/.test(title)) {
    asterisk = true;
    title = title.replace(/\s*\*\s*$/, "");
  }
  return { title, asterisk, schedule };
}

/** A group heading as a bargaining unit label: title case when printed ALL CAPS. */
export function groupLabel(heading: string): string {
  return isAllCaps(heading) ? titleCase(heading) : heading;
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

interface PayResult {
  pay: Pay | null;
  problem: string | null;
}

function hoursOf(row: FillmoreStepRow): number | null {
  return /^\d{3,4}$/.test(row.hours) ? Number(row.hours) : null;
}

/** Pay for one step row in its own unit, annualized with the row's stated hours. */
export function fillmoreStepPay(row: FillmoreStepRow): PayResult {
  const unit = row.section.unit;
  if (unit === null) return { pay: null, problem: "no unit" };
  const hours = hoursOf(row);
  if (hours === null) return { pay: null, problem: `annual hours "${row.hours}" not readable` };
  const s = stepsFromCells(row.steps);
  if ("problem" in s) return { pay: null, problem: s.problem };
  const limit = rangeProblem(s.min, s.max, unit, hours);
  if (limit) return { pay: null, problem: limit };
  return { pay: buildPay({ min: s.min, max: s.max, unit, hours_per_year: hours, steps: s.steps }), problem: null };
}

/**
 * Pay for a class printed as both an annual row and an hourly row (fire): the hourly steps at the
 * stated hours, with the annual row's step 1 and step 7 as published annual figures.
 */
export function fillmoreCombinedPay(annual: FillmoreStepRow, hourly: FillmoreStepRow): PayResult & { notes: string[] } {
  const notes: string[] = [];
  const a = fillmoreStepPay(annual);
  const h = fillmoreStepPay(hourly);
  if (!h.pay) return { pay: a.pay, problem: a.pay ? null : `annual: ${a.problem ?? "?"}; hourly: ${h.problem ?? "?"}`, notes: a.pay ? [`hourly row not usable (${h.problem ?? "?"}); annual row used`] : [] };
  if (!a.pay) return { pay: h.pay, problem: null, notes: [`annual row not usable (${a.problem ?? "?"}); annual pay computed from the hourly row`] };
  if (hoursOf(annual) !== hoursOf(hourly)) notes.push(`annual row states ${annual.hours} hours, hourly row ${hourly.hours}`);
  const hours = h.pay.hours_per_year;
  const close = publishedClose(a.pay.min, h.pay.min * hours) && publishedClose(a.pay.max, h.pay.max * hours);
  if (!close) {
    notes.push(`annual ${money(a.pay.min)}-${money(a.pay.max)} is not hourly ${money(h.pay.min)}-${money(h.pay.max)} x ${hours}; the annual row is used`);
    return { pay: a.pay, problem: null, notes };
  }
  // Middle steps: report any that disagree, keep the published ends.
  a.pay.steps?.forEach((v, i) => {
    const r = h.pay?.steps?.[i];
    if (r !== undefined && !publishedClose(v, r * hours)) notes.push(`annual step ${i + 1} ${money(v)} is not hourly ${money(r)} x ${hours}`);
  });
  return {
    pay: buildPay({
      min: h.pay.min,
      max: h.pay.max,
      unit: "hourly",
      hours_per_year: hours,
      steps: h.pay.steps,
      published_annual: { min: a.pay.min, max: a.pay.max },
    }),
    problem: null,
    notes,
  };
}

/** Part-time hourly Min/Max: both printed, or Min only (one rate, recorded as min = max). */
export function fillmoreMinMaxPay(row: FillmoreMinMaxRow): PayResult {
  const min = cellValue(row.min);
  const max = cellValue(row.max);
  if (row.min.kind === "bad" || row.max.kind === "bad") return { pay: null, problem: `unreadable amount "${cellText(row.min)}" / "${cellText(row.max)}"` };
  if (min === null) return { pay: null, problem: `no Min rate (Max "${cellText(row.max)}")` };
  const top = max ?? min;
  const limit = rangeProblem(min, top, "hourly", DEFAULT_HOURS_PER_YEAR);
  if (limit) return { pay: null, problem: limit };
  return { pay: buildPay({ min, max: top, unit: "hourly" }), problem: null };
}

/** Volunteer rates: an hourly rate is pay; a daily or per-shift amount has no unit in the contract, so pay is null. */
export function fillmoreVolunteerPay(row: FillmoreVolunteerRow): PayResult {
  const hourly = cellValue(row.hourly);
  const shiftEmpty = isEmptyCell(row.shiftMin) && isEmptyCell(row.shiftMax);
  if (hourly !== null && shiftEmpty) {
    const limit = rangeProblem(hourly, hourly, "hourly", DEFAULT_HOURS_PER_YEAR);
    return limit ? { pay: null, problem: limit } : { pay: buildPay({ min: hourly, max: hourly, unit: "hourly" }), problem: null };
  }
  const printed = [row.hourly, row.shiftMin, row.shiftMax].map((c) => cellText(c) || "(blank)");
  return {
    pay: null,
    problem: `printed under the "HOURLY" / "DAILY PER SHIFT" Min / Max columns as ${printed.join(" / ")}: a daily or per-shift amount, or text, not an hourly, biweekly, monthly or annual rate`,
  };
}

export interface FillmoreBuild {
  classes: GovClass[];
  confirm: string[];
  skipped: number;
}

interface Entry {
  title: string;
  asterisk: boolean;
  schedule: string | null;
  section: Section;
  rows: FillmoreRow[];
}

/** Turn rows into classes: merge annual and hourly rows of a class, fold alternative schedules into pay variants. */
export function buildFillmoreClasses(agency: AgencyEntry, docId: string, schedule: FillmoreSchedule): FillmoreBuild {
  const confirm: string[] = [];
  let skipped = 0;
  for (const t of schedule.unrecognized) {
    skipped += 1;
    confirm.push(`Line not read as a class row: "${t}".`);
  }

  // Group rows by group heading + title + alternative schedule (annual and hourly rows of one class).
  const entries = new Map<string, Entry>();
  for (const row of schedule.rows) {
    const t = fillmoreTitle(row.rawTitle);
    const k = `${row.section.heading}|${t.title}|${t.schedule ?? ""}`;
    const e = entries.get(k);
    if (e) e.rows.push(row);
    else entries.set(k, { title: t.title, asterisk: t.asterisk, schedule: t.schedule, section: row.section, rows: [row] });
  }

  const asterisked: string[] = [];
  const classes: GovClass[] = [];
  const bases = new Map<string, GovClass>();
  const pendingVariants: { entry: Entry; variant: PayVariant | null; problem: string | null; raw: string }[] = [];

  // Every page prints "Effective July 1, 2026"; each pay row carries that date.
  const dated = <T extends Pay>(pay: T): T => ({ ...pay, effective_from: pay.effective_from ?? schedule.effective });
  const payFor = (e: Entry): { pay: Pay | null; problem: string | null; notes: string[]; raw: string; range: string | null } => {
    const raw = e.rows.map((r) => r.text).join("\n");
    const steps = e.rows.filter((r): r is FillmoreStepRow => r.kind === "steps");
    const range = steps[0] && steps[0].range !== "" && !/^N\/A$/i.test(steps[0].range) ? steps[0].range : null;
    if (steps.length > 0 && steps.some((r) => r.range !== steps[0]?.range)) {
      return { pay: null, problem: `rows disagree on the range (${steps.map((r) => r.range).join(", ")})`, notes: [], raw, range };
    }
    const first = e.rows[0];
    if (!first) return { pay: null, problem: "no rows", notes: [], raw, range };
    if (first.kind === "minmax") return { ...fillmoreMinMaxPay(first), notes: [], raw, range };
    if (first.kind === "volunteer") return { ...fillmoreVolunteerPay(first), notes: [], raw, range };
    const annual = steps.filter((r) => r.section.unit === "annual");
    const hourly = steps.filter((r) => r.section.unit === "hourly");
    if (annual.length > 1 || hourly.length > 1) return { pay: null, problem: "printed more than once in one table", notes: [], raw, range };
    if (annual[0] && hourly[0]) return { ...fillmoreCombinedPay(annual[0], hourly[0]), raw, range };
    return { ...fillmoreStepPay(first), notes: [], raw, range };
  };

  // Fire rows sit in two tables with the same group heading: merge them per (heading, title).
  for (const e of entries.values()) {
    const found = payFor(e);
    const r = { ...found, pay: found.pay ? dated(found.pay) : null };
    const label = `${e.title}${e.schedule ? ` (${e.schedule})` : ""}`;
    for (const n of r.notes) confirm.push(`${label}: ${n}.`);
    if (e.asterisk) asterisked.push(e.title);
    const hours = e.rows.map((x) => (x.kind === "steps" ? x.hours : "")).find((h) => h !== "");
    if (e.schedule) {
      const variant: PayVariant | null = r.pay
        ? {
            ...r.pay,
            bargaining_unit: groupLabel(e.section.heading),
            label: `${e.schedule}${hours ? ` (${Number(hours).toLocaleString("en-US")} annual hours)` : ""}`,
            source_document_id: docId,
            raw_row: r.raw,
          }
        : null;
      pendingVariants.push({ entry: e, variant, problem: r.problem, raw: r.raw });
      continue;
    }
    if (r.problem) confirm.push(`${label}: ${r.problem}; pay left null.`);
    const kind = e.rows[0]?.kind;
    const fromTitle = employmentTypeFromTitle(e.title);
    const cls = makeClass(agency, {
      title: e.title,
      range_code: r.range,
      bargaining_unit: groupLabel(e.section.heading),
      // The section heading decides (PART-TIME ... EMPLOYEES, PAID FIRE VOLUNTEER PERSONNEL); the title only otherwise.
      employment_type: kind === "minmax" ? "part_time" : kind === "volunteer" ? "volunteer" : (fromTitle ?? "unknown"),
      pay: r.pay,
      source_document_id: docId,
      raw_row: r.raw,
      extra_acronyms: ["FF/EMT", "CERT"],
    });
    // The Confidential Unrepresented table marks its classes confidential.
    classes.push(e.section.confidential ? { ...cls, confidential: true } : cls);
    bases.set(`${e.section.heading}|${e.title}`, classes[classes.length - 1] as GovClass);
  }

  for (const v of pendingVariants) {
    const base = bases.get(`${v.entry.section.heading}|${v.entry.title}`);
    if (!base) {
      skipped += 1;
      confirm.push(`${v.entry.title} (${v.entry.schedule ?? ""}): no base row for this schedule variant; skipped "${v.raw}".`);
      continue;
    }
    if (v.variant) base.pay_variants.push(v.variant);
    else confirm.push(`${v.entry.title} (${v.entry.schedule ?? ""}): ${v.problem ?? "unreadable"}; no variant recorded.`);
  }

  // Keys come from titles (Fillmore prints no class codes); add the group to any that collide.
  const seen = new Map<string, number>();
  for (const c of classes) seen.set(c.key, (seen.get(c.key) ?? 0) + 1);
  const deduped = classes.map((c) => {
    if ((seen.get(c.key) ?? 0) < 2) return c;
    confirm.push(`"${c.title}" appears in more than one group; its key gets the group suffix.`);
    return { ...c, key: `${c.key}--${slugify(c.bargaining_unit ?? "group")}` };
  });

  const paidVolunteers = deduped.filter((c) => c.employment_type === "volunteer" && c.pay !== null);
  if (paidVolunteers.length > 0) {
    confirm.push(
      `${paidVolunteers.map((c) => `${c.title} (${c.pay ? `$${c.pay.min.toFixed(2)}/hr` : ""})`).join(", ")} ${paidVolunteers.length === 1 ? "is a" : "are"} PAID FIRE VOLUNTEER rate${paidVolunteers.length === 1 ? "" : "s"} printed in the HOURLY column. ` +
        "Pay is kept as the hourly rate; the annual figure is only hourly x 2,080 (flagged annual_is_full_time_equivalent). Are these hourly stipends? Pages should show the hourly rate only.",
    );
  }
  if (asterisked.length > 0) {
    const hours = [...new Set(schedule.rows.filter((r) => r.kind === "steps" && fillmoreTitle(r.rawTitle).asterisk).map((r) => (r as FillmoreStepRow).hours))];
    confirm.push(
      `An asterisk follows ${asterisked.join(", ")} and the schedule does not explain it (every one states ${hours.map((h) => Number(h).toLocaleString("en-US")).join(" or ")} annual hours). The asterisk is dropped from the title; what does it mean?`,
    );
  }
  return { classes: deduped, confirm, skipped };
}

export const fillmoreParser: GovParser = {
  agency: "city-of-fillmore",
  name: "city-of-fillmore-pay-schedule",
  version: "1.1.0",
  async parse(ctx): Promise<ParseResult> {
    const spec = ctx.agency.documents.find((d) => d.id === FILLMORE_DOC);
    if (!spec?.url) throw new Error(`city-of-fillmore has no URL for ${FILLMORE_DOC}`);
    const fetched = await ctx.fetch(spec.url);
    const { items } = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));
    const schedule = parseFillmoreSchedule(items);
    ctx.log(`${schedule.rows.length} rows in ${schedule.sections.length} sections`);

    const confirm: string[] = [];
    if (!schedule.effective) confirm.push(`Effective date not read (line "${schedule.effectiveText ?? "missing"}").`);
    confirm.push(
      `The footer reads "${schedule.footer ?? "(missing)"}". The last revision listed ("01/01/026" as printed) predates the July 1, 2026 effective date. Which council action adopted the rates effective ${schedule.effective ?? "July 1, 2026"}?`,
    );
    const doc = sourceDocument(ctx.agency, FILLMORE_DOC, fetched, {
      effective_date: schedule.effective,
      adopted_date: null,
      adoption_ref: null,
      adoption_url: null,
      status: "adopted",
      notes:
        `"CITY OF FILLMORE ALL EMPLOYEE PAY SCHEDULE", "${schedule.effectiveText ?? ""}". Footer: "${schedule.footer ?? ""}"; adopted_date is left null because ` +
        `03/13/18 is the schedule's first adoption, not of these rates. Groups: ${schedule.sections.filter((s) => !/special compensation/i.test(s)).join("; ")}. ` +
        "Hourly rates are annualized with each row's stated annual hours; fire classes use the hourly row at 2,912 hours with the annual row's figures as published, " +
        "and each *Temporary Alternative Schedule* row (2,080 hours) is a pay variant. Part-time rows with only a Min rate are one rate (min = max) at 2,080 hours. " +
        "Daily and per-shift volunteer amounts are not a contract unit, so those classes have no pay. Page 3 (CalPERS reportable special compensation) is not parsed.",
    });
    const built = buildFillmoreClasses(ctx.agency, doc.id, schedule);
    return { source_documents: [doc], classes: built.classes, skipped: built.skipped, confirm: [...confirm, ...built.confirm] };
  },
};
