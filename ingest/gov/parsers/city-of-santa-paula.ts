/**
 * City of Santa Paula: the two salary schedules linked from https://www.spcity.org/295/Labor-Relations.
 *
 * - View/6174, headed "Proposed 10.1.25 FY 26/27 Salary Schedule": the class's `pay` and its
 *   source document, status "proposed". FY 25/26 ended on 2026-06-30, so FY 26/27 is the schedule
 *   for the current fiscal year; README rule 1 says it shows with its "Proposed" label until
 *   confirmed, and the label comes from the source document's status.
 * - View/6175, headed "FY 25/26 Salary Schedule": a pay variant labeled "FY 25/26 (prior year)".
 *
 * Both are one table: class code, title (ALL CAPS, some cut short), then 5 steps each as hourly,
 * biweekly and annual. Values are right-aligned under header labels "Hourly-1" ... "Annual-5", so
 * cells are assigned by the centre of each value against the centres of those labels. Neither
 * document prints an adoption, a resolution or an effective date.
 *
 * Pay is the hourly steps at 2,080 hours; where the row prints annual figures they are copied as
 * published (annual_basis "published") after checking them against hourly x 2,080.
 */
import { readFile } from "node:fs/promises";
import type { AgencyEntry } from "../agencies";
import { DEFAULT_HOURS_PER_YEAR, buildPay, type Caveat, type DocumentStatus, type GovClass, type Pay, type PayVariant } from "../contract";
import type { FetchedSource } from "../fetch";
import { employmentTypeFromTitle } from "../normalize";
import { columnsFromAnchors, extractPdfItems, groupLines, joinItems, splitColumns, type ColumnSpec, type PdfItem, type PdfLine } from "../pdf";
import { makeClass, sourceDocument, type GovParser, type ParseResult } from "../parser";
import { cell, cellText, cellValue, centerX, isEmptyCell, publishedClose, rangeProblem, stepsFromCells, type Cell } from "./valley-common";

export const SANTA_PAULA_DOCS = {
  /** FY 25/26 (View/6175): the prior-year pay variant. */
  current: "salary-fy25-26",
  /** FY 26/27 (View/6174), status proposed: the class's pay. */
  proposed: "salary-fy26-27",
} as const;

/** Label of the FY 25/26 pay variant. */
export const PRIOR_YEAR_LABEL = "FY 25/26 (prior year)";

const STEP_COUNT = 5;
const KINDS = ["Hourly", "BiWeekly", "Annual"] as const;
type Kind = (typeof KINDS)[number];

export interface SantaPaulaRow {
  page: number;
  /** Three-digit class code as printed. */
  code: string;
  /** Title as printed. */
  title: string;
  hourly: Cell[];
  biweekly: Cell[];
  annual: Cell[];
  /** The line as extracted (code, title and every value). */
  text: string;
  /** Items under no column (should be none). */
  stray: string | null;
}

export interface SantaPaulaSchedule {
  /** First line of the document, for example "Proposed 10.1.25 FY 26/27 Salary Schedule". */
  heading: string | null;
  /** Other text above the column header, de-duplicated across pages ("0.025 3% Hourly Hourly ..."). */
  preamble: string[];
  rows: SantaPaulaRow[];
  /** Lines after a column header that are not class rows. */
  unrecognized: string[];
}

/** Column specs from the "Position Hourly-1 ... Annual-5" header line, or null if the line is not that header. */
function headerColumns(line: PdfLine): { cols: ColumnSpec[]; valuesX0: number } | null {
  const anchors: { key: string; x: number }[] = [];
  for (const it of line.items) {
    const m = /^(Hourly|BiWeekly|Annual)-([1-5])$/.exec(it.str.trim());
    if (m) anchors.push({ key: `${m[1]}-${m[2]}`, x: centerX(it) });
  }
  if (anchors.length !== KINDS.length * STEP_COUNT) return null;
  anchors.sort((p, q) => p.x - q.x);
  const [a0, a1] = anchors;
  const last = anchors[anchors.length - 1];
  if (!a0 || !a1 || !last) return null;
  const half = (a1.x - a0.x) / 2;
  const cols = columnsFromAnchors(anchors, { x0: a0.x - half, x1: last.x + half });
  return { cols, valuesX0: a0.x - half };
}

/** Rebuild the table from a schedule's text items. Pure: no I/O. */
export function parseSantaPaulaSchedule(items: readonly PdfItem[]): SantaPaulaSchedule {
  const out: SantaPaulaSchedule = { heading: null, preamble: [], rows: [], unrecognized: [] };
  let header: { cols: ColumnSpec[]; valuesX0: number; page: number } | null = null;
  for (const line of groupLines(items)) {
    const h = headerColumns(line);
    if (h) {
      header = { ...h, page: line.page };
      continue;
    }
    if (!header || header.page !== line.page) {
      // Above the column header on this page: the heading and the header's first row repeat on every page.
      if (out.heading === null) out.heading = line.text;
      else if (line.text !== out.heading && !out.preamble.includes(line.text)) out.preamble.push(line.text);
      continue;
    }
    const { valuesX0, cols } = header;
    const left = line.items.filter((it) => it.x < valuesX0);
    const values = line.items.filter((it) => it.x >= valuesX0);
    const [codeItem, ...titleItems] = left;
    const code = codeItem?.str.trim() ?? "";
    const title = joinItems(titleItems);
    if (!/^\d{3}$/.test(code) || title === "") {
      out.unrecognized.push(line.text);
      continue;
    }
    const cells = splitColumns({ items: values }, cols, { anchor: "center" });
    const pick = (kind: Kind) => Array.from({ length: STEP_COUNT }, (_v, i) => cell(cells[`${kind}-${i + 1}`]));
    out.rows.push({
      page: line.page,
      code,
      title,
      hourly: pick("Hourly"),
      biweekly: pick("BiWeekly"),
      annual: pick("Annual"),
      text: line.text,
      stray: cells._unassigned ?? null,
    });
  }
  return out;
}

export interface RowPay {
  /** Null when the row cannot be turned into pay reliably; `problem` says why. */
  pay: Pay | null;
  problem: string | null;
  /** Non-fatal cross-check findings (biweekly or middle annual steps that disagree with hourly). */
  notes: string[];
}

/** Elected and appointed offices: the schedule prints one amount in the Hourly-1 column with no unit that fits. */
const OFFICE_TITLE = /\b(?:COUNCIL\s*MEMBER|COUNCIL|COMMISSIONER|MAYOR)\b/i;

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Pay for one row: hourly steps at 2,080 hours, with the printed annual figures when there are any. */
export function santaPaulaRowPay(row: SantaPaulaRow): RowPay {
  const notes: string[] = [];
  const fail = (problem: string): RowPay => ({ pay: null, problem, notes });
  if (row.stray) return fail(`text outside the columns: "${row.stray}"`);
  if (OFFICE_TITLE.test(row.title)) {
    const printed = row.hourly.map(cellText).find((t) => t !== "" && t !== "-") ?? "nothing";
    return fail(`elected or appointed office: the schedule prints ${printed} in the Hourly-1 column and nothing else, and its unit (per meeting? per month?) is not stated`);
  }
  const hourly = stepsFromCells(row.hourly);
  if ("problem" in hourly) return fail(`hourly: ${hourly.problem}`);
  const hours = DEFAULT_HOURS_PER_YEAR;
  const limit = rangeProblem(hourly.min, hourly.max, "hourly", hours);
  if (limit) return fail(limit);

  // Annual: all five printed, the first only (a flat rate), or none.
  let published: { min: number; max: number } | undefined;
  const annual = row.annual.map(cellValue);
  if (row.annual.some((c) => c.kind === "bad")) return fail(`annual: unreadable amount in "${row.annual.map(cellText).join(" | ")}"`);
  if (annual.every((v) => v !== null)) {
    if (!hourly.steps) return fail("annual steps printed for a single hourly rate");
    const a = annual as number[];
    a.forEach((v, i) => {
      const h = hourly.steps?.[i];
      if (h !== undefined && !publishedClose(v, h * hours)) notes.push(`Annual-${i + 1} ${money(v)} is not Hourly-${i + 1} ${money(h)} x ${hours}`);
    });
    const first = a[0];
    const last = a[a.length - 1];
    if (first === undefined || last === undefined) return fail("no annual steps");
    published = { min: first, max: last };
  } else if (annual[0] !== null && annual[0] !== undefined && row.annual.slice(1).every(isEmptyCell)) {
    if (hourly.steps) return fail("one annual figure printed for a 5-step hourly range");
    published = { min: annual[0], max: annual[0] };
    if (!publishedClose(annual[0], hourly.min * hours)) notes.push(`Annual-1 ${money(annual[0])} is not Hourly-1 ${money(hourly.min)} x ${hours}`);
  } else if (!row.annual.every(isEmptyCell)) {
    return fail(`annual: unexpected pattern "${row.annual.map((c) => cellText(c) || "(blank)").join(" | ")}"`);
  }
  if (published && (!publishedClose(published.min, hourly.min * hours) || !publishedClose(published.max, hourly.max * hours))) {
    return fail(`printed annual ${money(published.min)}-${money(published.max)} does not match hourly ${money(hourly.min)}-${money(hourly.max)} x ${hours}`);
  }

  // Biweekly is a cross-check only (hourly x 80).
  row.biweekly.forEach((c, i) => {
    const h = i === 0 ? hourly.min : hourly.steps?.[i];
    if (c.kind === "value" && h !== undefined && Math.abs(c.value - h * 80) > 1) notes.push(`BiWeekly-${i + 1} ${money(c.value)} is not Hourly-${i + 1} ${money(h)} x 80`);
  });

  return {
    pay: buildPay({ min: hourly.min, max: hourly.max, unit: "hourly", hours_per_year: hours, steps: hourly.steps, published_annual: published }),
    problem: null,
    notes,
  };
}

/**
 * The last word of a title when it looks cut off in the source ("ANIMAL SERVICES COORDINAT").
 * Only flags the title for a human; the title is published as printed.
 */
const CUT_OFF_ENDINGS = /(?:COORDINAT|TECHNIC|LEADWORK|INSPECTO|DISPATCH SUPER|CITY ENGINE|SERVICES OFFICE)$/;
/** Misspellings seen in the source; flagged, never corrected. */
const MISSPELLINGS: readonly [RegExp, string][] = [[/\bMAINTANENCE\b/, "MAINTENANCE"]];

function titleRemarks(row: SantaPaulaRow): string[] {
  const out: string[] = [];
  if (CUT_OFF_ENDINGS.test(row.title)) out.push(`${row.code} "${row.title}": the title looks cut off in the source and is published as printed. What is the full title?`);
  for (const [re, fix] of MISSPELLINGS) {
    if (re.test(row.title)) out.push(`${row.code} "${row.title}": spelled as printed (${fix}?); its normalized title will not match its siblings until the source is fixed.`);
  }
  return out;
}

export interface SantaPaulaBuild {
  classes: GovClass[];
  confirm: string[];
  skipped: number;
}

/** A row that prints hourly rates only (no biweekly or annual figures): its annual pay is a 2,080-hour equivalent. */
export function isHourlyOnly(row: SantaPaulaRow): boolean {
  return row.biweekly.every(isEmptyCell) && row.annual.every(isEmptyCell) && !OFFICE_TITLE.test(row.title);
}

/**
 * Join the two schedules on class code. The proposed FY 26/27 row is `pay` (its document carries
 * the "proposed" status); the FY 25/26 row is a pay variant labeled "FY 25/26 (prior year)". A code
 * found only in FY 25/26 keeps that row as its pay, from the FY 25/26 document, and is listed.
 */
export function buildSantaPaulaClasses(
  agency: AgencyEntry,
  current: { docId: string; schedule: SantaPaulaSchedule },
  proposed: { docId: string; schedule: SantaPaulaSchedule; label: string },
): SantaPaulaBuild {
  const confirm: string[] = [];
  let skipped = 0;
  const index = (s: SantaPaulaSchedule, label: string) => {
    const map = new Map<string, SantaPaulaRow>();
    for (const row of s.rows) {
      if (map.has(row.code)) {
        skipped += 1;
        confirm.push(`[CONFIRM: ${label}: code ${row.code} appears twice; kept the first row and skipped "${row.text}".]`);
        continue;
      }
      map.set(row.code, row);
    }
    for (const text of s.unrecognized) {
      skipped += 1;
      confirm.push(`[CONFIRM: ${label}: line not read as a class row: "${text}".]`);
    }
    return map;
  };
  const prior = index(current.schedule, "FY 25/26");
  const prop = index(proposed.schedule, proposed.label);
  const codes = [...new Set([...prop.keys(), ...prior.keys()])].sort();

  const classes = codes.map((code) => {
    const c = prior.get(code);
    const p = prop.get(code);
    const base = (p ?? c) as SantaPaulaRow;
    const baseLabel = p ? proposed.label : "FY 25/26";
    const r = santaPaulaRowPay(base);
    const pay: Pay | null = r.pay;
    if (r.problem) confirm.push(`[CONFIRM: ${code} ${base.title} (${baseLabel}): ${r.problem}; pay left null.]`);
    for (const n of r.notes) confirm.push(`[CONFIRM: ${code} ${base.title} (${baseLabel}): ${n}.]`);
    const variants: PayVariant[] = [];
    if (p && c) {
      const v = santaPaulaRowPay(c);
      if (v.pay) variants.push({ ...v.pay, bargaining_unit: null, label: PRIOR_YEAR_LABEL, source_document_id: current.docId, raw_row: c.text });
      if (v.problem) confirm.push(`[CONFIRM: ${code} ${c.title} (FY 25/26): ${v.problem}; no prior-year variant recorded.]`);
      for (const n of v.notes) confirm.push(`[CONFIRM: ${code} ${c.title} (FY 25/26): ${n}.]`);
      if (p.title !== c.title) confirm.push(`[CONFIRM: ${code}: titled "${p.title}" in ${proposed.label} and "${c.title}" in FY 25/26; the ${proposed.label} title is used.]`);
    } else if (c) {
      confirm.push(`[CONFIRM: ${code} ${c.title}: in FY 25/26 but not in the ${proposed.label} schedule, so its pay is the FY 25/26 row. Abolished?]`);
    } else {
      confirm.push(`[CONFIRM: ${code} ${base.title}: only in the ${proposed.label} schedule (new in FY 26/27?).]`);
    }
    confirm.push(...titleRemarks(base).map((t) => `[CONFIRM: ${t}]`));
    const caveats: Caveat[] = pay?.unit === "hourly" && isHourlyOnly(base) ? ["annual_is_full_time_equivalent"] : [];
    return makeClass(agency, {
      title: base.title,
      // "WRK" (worker) has no vowel, so title case would keep it upper case like an acronym.
      extra_acronyms: ["Wrk"],
      class_code: code,
      employment_type: employmentTypeFromTitle(base.title) ?? "unknown",
      pay,
      pay_variants: variants,
      source_document_id: p ? proposed.docId : current.docId,
      raw_row: base.text,
      caveats,
    });
  });
  return { classes, confirm, skipped };
}

/** Status as the heading states it: "adopted" or "proposed" only when printed; otherwise hr_report (a published HR listing). */
export function statusFromHeading(heading: string | null): DocumentStatus {
  if (heading && /\badopted\b/i.test(heading)) return "adopted";
  if (heading && /\bproposed\b/i.test(heading)) return "proposed";
  return "hr_report";
}

function documentNotes(schedule: SantaPaulaSchedule, status: DocumentStatus, rows: number): string {
  const said =
    status === "proposed"
      ? "The heading says Proposed"
      : status === "adopted"
        ? "The heading says Adopted"
        : "The document states no adoption, so status is hr_report (a published HR listing), not adopted";
  const preamble = schedule.preamble.find((l) => /Hourly Hourly/.test(l));
  const extra = preamble ? ` The row above the column header begins "${preamble.split(" Hourly")[0] ?? ""}" without explanation.` : "";
  return (
    `Heading "${schedule.heading ?? "(none)"}". ${said}. No resolution number, adoption date or effective date is printed. ` +
    `${rows} rows: class code, title, 5 steps each as hourly, biweekly and annual. Pay uses the hourly steps at 2,080 hours; printed annual figures are copied as published.${extra}`
  );
}

async function readSchedule(fetched: FetchedSource): Promise<SantaPaulaSchedule> {
  const { items } = await extractPdfItems(new Uint8Array(await readFile(fetched.path)));
  return parseSantaPaulaSchedule(items);
}

export const santaPaulaParser: GovParser = {
  agency: "city-of-santa-paula",
  name: "city-of-santa-paula-salary-schedules",
  version: "2.0.0",
  async parse(ctx): Promise<ParseResult> {
    const docUrl = (id: string) => {
      const doc = ctx.agency.documents.find((d) => d.id === id);
      if (!doc?.url) throw new Error(`city-of-santa-paula has no URL for ${id}`);
      return doc.url;
    };
    const curFetched = await ctx.fetch(docUrl(SANTA_PAULA_DOCS.current));
    const propFetched = await ctx.fetch(docUrl(SANTA_PAULA_DOCS.proposed));
    const curSchedule = await readSchedule(curFetched);
    const propSchedule = await readSchedule(propFetched);
    ctx.log(`FY 25/26: ${curSchedule.rows.length} rows; FY 26/27: ${propSchedule.rows.length} rows`);

    const confirm: string[] = [];
    const curStatus = statusFromHeading(curSchedule.heading);
    const propStatus = statusFromHeading(propSchedule.heading);
    if (!/25\/26/.test(curSchedule.heading ?? "")) confirm.push(`[CONFIRM: View/6175 heading is "${curSchedule.heading ?? ""}", not FY 25/26: check which schedule it is now.]`);
    if (!/26\/27/.test(propSchedule.heading ?? "")) confirm.push(`[CONFIRM: View/6174 heading is "${propSchedule.heading ?? ""}", not FY 26/27: check which schedule it is now.]`);
    if (propStatus !== "proposed") {
      confirm.push(`[CONFIRM: View/6174 no longer says Proposed (heading "${propSchedule.heading ?? ""}"); its status is now ${propStatus}. Check the adoption facts before relying on it.]`);
    } else {
      confirm.push(
        `[CONFIRM: FY 26/27 (View/6174) is headed "${propSchedule.heading ?? ""}". Was it adopted, by which resolution, and from what date? Its rows are each class's pay, shown with the "proposed" status of their source document until confirmed (README rule 1); FY 25/26 is kept as the "${PRIOR_YEAR_LABEL}" variant.]`,
      );
    }
    if (curStatus === "hr_report") {
      confirm.push("[CONFIRM: FY 25/26 (View/6175) prints no adoption, resolution or effective date, so its status is hr_report. Which council action adopted it?]");
    }

    const current = sourceDocument(ctx.agency, SANTA_PAULA_DOCS.current, curFetched, {
      effective_date: null,
      adopted_date: null,
      adoption_ref: null,
      adoption_url: null,
      status: curStatus,
      notes: documentNotes(curSchedule, curStatus, curSchedule.rows.length),
    });
    const proposed = sourceDocument(ctx.agency, SANTA_PAULA_DOCS.proposed, propFetched, {
      effective_date: null,
      adopted_date: null,
      adoption_ref: null,
      adoption_url: null,
      status: propStatus,
      notes: documentNotes(propSchedule, propStatus, propSchedule.rows.length),
    });
    const label = propStatus === "proposed" ? "FY 26/27 (proposed)" : "FY 26/27";
    const built = buildSantaPaulaClasses(
      ctx.agency,
      { docId: current.id, schedule: curSchedule },
      { docId: proposed.id, schedule: propSchedule, label },
    );
    const unknown = built.classes.filter((c) => c.employment_type === "unknown").length;
    const hourlyOnly = propSchedule.rows.filter(isHourlyOnly).map((r) => r.code);
    if (unknown > 0) {
      confirm.push(
        `[CONFIRM: employment type is unknown for ${unknown} classes: the schedules have no full-time or part-time headings.` +
          (hourlyOnly.length > 0
            ? ` Codes ${hourlyOnly.join(", ")} print hourly rates only (no biweekly or annual figures), so their annual pay is a 2,080-hour equivalent (flagged annual_is_full_time_equivalent). Are they part-time?]`
            : "]"),
      );
    }
    const policeSenior = built.classes.find((c) => /^police senior$/i.test(c.title));
    if (policeSenior) {
      confirm.push(
        `[CONFIRM: ${policeSenior.class_code ?? ""} "${policeSenior.title}" is published as printed; is it Senior Police Officer? Its normalized title is "${policeSenior.title_normalized}", so it will not match "senior police officer" elsewhere until the full title is known.]`,
      );
    }
    return {
      source_documents: [current, proposed],
      classes: built.classes,
      skipped: built.skipped,
      confirm: [...confirm, ...built.confirm],
    };
  },
};
