/**
 * Pure helpers for the City and County careers pages (docs/public-careers/README.md "Rules"). Shared
 * copy comes from lib/data/gov-types.ts (GOV_COPY), so every page says the same thing about the same
 * rule. Nothing here invents a number: a null input gives a null output, and every pay figure and
 * ladder step carries where it came from.
 */
import {
  GOV_BASE_PATH,
  GOV_COPY,
  payStatusNote,
  type GovAccess,
  type GovAgency,
  type GovAgencyKind,
  type GovClassSummary,
  type GovLadderEdge,
  type GovPay,
  type GovPayStatus,
  type GovSourceDocument,
  type PayUnit,
} from "@/lib/data/gov-types";
import { formatMonthYear, formatUsd } from "@/lib/format";

export { GOV_COPY };

export const GOV_SEARCH_PATH = `${GOV_BASE_PATH}/search`;

/** Search params the search page reads and writes. */
export interface GovSearchState {
  q: string;
  agency: string | null;
  /** A starter job family (the landing's cards). */
  series: string | null;
  /** One of the agency's own job families (the agency page's family cards); needs `agency`. */
  family: string | null;
  page: number;
}

/** A search URL with only the params that are set, in a fixed order. */
export function searchHref(params: Partial<GovSearchState>): string {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set("q", params.q.trim());
  if (params.agency) sp.set("agency", params.agency);
  if (params.series) sp.set("series", params.series);
  if (params.family && params.agency) sp.set("family", params.family);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `${GOV_SEARCH_PATH}?${qs}` : GOV_SEARCH_PATH;
}

/**
 * A name mid-sentence. A sentence-case name loses its capital ("Accounting assistant" -> "accounting
 * assistant"; "IT support technician" keeps its acronym). A title-case agency family name is a proper
 * name and stays as printed ("Accounting Assistant").
 */
export function midSentence(name: string): string {
  const [first = "", ...rest] = name.split(" ");
  const acronym = first.length > 1 && first === first.toUpperCase();
  const titleCase = rest.some((w) => /^[A-Z][a-z]/.test(w));
  if (acronym || titleCase) return name;
  return [first.charAt(0).toLowerCase() + first.slice(1), ...rest].join(" ");
}

/** Parts of a search page title: `“accounting”`, the agency name, the job family names. */
export function searchTitleParts(
  state: Pick<GovSearchState, "q">,
  names: { agency: string | null; series: string | null; family?: string | null },
): string[] {
  const parts: string[] = [];
  if (state.q) parts.push(`“${state.q}”`);
  if (names.agency) parts.push(names.agency);
  for (const n of new Set([names.series, names.family ?? null])) if (n) parts.push(n);
  return parts;
}

/**
 * The live count under the search bar: "54 jobs match “account” at the County of Ventura. Showing 1 to 25."
 * Past the last page it says so rather than "Showing 26 to 25".
 */
export function searchCountLine(
  result: { total: number; page: number; perPage: number; items: readonly unknown[] },
  what: { q: string; agencyName: string | null; seriesName: string | null },
): string {
  const scope = [
    what.q ? ` match “${what.q}”` : "",
    what.agencyName ? ` at ${agencyInSentence(what.agencyName)}` : "",
    what.seriesName ? ` in the ${midSentence(what.seriesName)} family` : "",
  ].join("");
  if (result.total === 0) return `No jobs${scope}.`;
  const jobs = `${formatCount(result.total)} ${result.total === 1 ? "job" : "jobs"}${scope}.`;
  if (result.items.length === 0) return `${jobs} This page is past the last one.`;
  const first = (result.page - 1) * result.perPage + 1;
  const last = Math.min(result.total, first + result.items.length - 1);
  return `${jobs} Showing ${formatCount(first)} to ${formatCount(last)}.`;
}

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/**
 * Reads q, agency, series, family and page from URL params. Agency, series and family must be known
 * slugs (unknown ones are dropped, so a stale link still shows results); q is capped at 100
 * characters. A series is a starter family; a family is one of the chosen agency's own families
 * (`agencySeries`, by agency slug), so it is dropped without its agency.
 */
export function parseSearchParams(
  raw: Record<string, string | string[] | undefined>,
  known: { agencies: readonly string[]; series: readonly string[]; agencySeries?: Readonly<Record<string, readonly string[]>> },
): GovSearchState {
  const q = one(raw.q).slice(0, 100);
  const agencyRaw = one(raw.agency);
  const agency = known.agencies.includes(agencyRaw) ? agencyRaw : null;
  const series = one(raw.series);
  const family = one(raw.family);
  const ownSeries = agency ? (known.agencySeries?.[agency] ?? []) : [];
  const page = Number.parseInt(one(raw.page), 10);
  return {
    q,
    agency,
    series: known.series.includes(series) ? series : null,
    family: ownSeries.includes(family) ? family : null,
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 1000) : 1,
  };
}

/* ---------- Status ---------- */

/** A short label for a pay schedule's status. `hr_report` from the County is its payroll salary listing. */
export function payStatusLabel(status: GovPayStatus, kind: GovAgencyKind): string {
  if (status === "adopted") return "Adopted pay schedule";
  if (status === "proposed") return "Proposed pay schedule";
  return kind === "county" ? "County payroll salary listing" : "City HR salary table";
}

/**
 * The status line under a pay figure: "Adopted pay schedule. Adopted on June 23, 2026 by Reso 2026-26.",
 * or the plain note (proposed: not adopted yet; County hr_report: its payroll salary listing).
 */
export function statusText(status: GovPayStatus, kind: GovAgencyKind, adopted: string | null, ref: string | null): string {
  // The notes for proposed and hr_report name the status themselves ("This is the County's payroll salary listing.").
  if (status !== "adopted") return payStatusNote(status, kind) ?? payStatusLabel(status, kind);
  const when = adopted ? ` on ${adopted}` : "";
  const by = ref ? ` by ${ref}` : "";
  return when || by ? `Adopted pay schedule. Adopted${when}${by}.` : "Adopted pay schedule.";
}

/**
 * Why an agency has no pages yet, in a few plain words: the fallback when the data has no note
 * (GovAgency.note). It never promises a date (review finding 14): no parser exists yet for the
 * manual-download cities.
 */
export function unavailableReason(access: GovAccess): string {
  if (access === "records_request") return "Waiting on a public records request";
  if (access === "manual_download") return "Its pay schedule has to be added by hand";
  return "Not in our catalog yet";
}

/** A short status for a job row: "County payroll listing", "Adopted schedule". */
export function payStatusShort(status: GovPayStatus, kind: GovAgencyKind): string {
  if (status === "adopted") return "Adopted schedule";
  if (status === "proposed") return "Proposed schedule";
  return kind === "county" ? "County payroll listing" : "City HR salary table";
}

type RowStatusSource = Pick<GovClassSummary, "payStatus" | "agencyKind" | "payAsOf" | "payAsOfKind">;

/**
 * The status and date in a job row (rule 1: every pay figure with its date and status):
 * "County payroll listing as of Sep 2026", "Adopted Jul 2026" (Moorpark prints only its adoption
 * date), "Proposed schedule, no date printed".
 */
export function rowStatusText(job: RowStatusSource): string {
  const label = payStatusShort(job.payStatus, job.agencyKind);
  const date = formatMonthYear(job.payAsOf);
  if (!date) return `${label}, no date printed`;
  if (job.payAsOfKind === "adopted") return job.payStatus === "adopted" ? `Adopted ${date}` : `${label}, adopted ${date}`;
  return `${label} as of ${date}`;
}

type AgencyDates = Pick<GovAgency, "payAsOf" | "payAsOfKind" | "payDatesVary" | "payDatesFrom" | "payDatesTo">;

/**
 * The agency's pay date. `long` for the agency header, `short` for the landing list:
 * - one effective date: "Pay as of September 13, 2026."
 * - only an adoption date printed (Moorpark): "Adopted July 1, 2026." (review finding 9)
 * - a date per section (Port Hueneme): "Pay dates vary by section of the schedule, from ... to ...". (finding 4)
 * - none printed (Santa Paula): "The schedule does not print an effective date."
 */
export function agencyPayDateText(a: AgencyDates, style: "long" | "short"): string {
  if (a.payDatesVary) {
    const from = formatLongDate(a.payDatesFrom);
    const to = formatLongDate(a.payDatesTo);
    if (style === "short") return "Pay dates vary by section";
    const span = from && to ? `, from ${from} to ${to}` : "";
    return `Pay dates vary by section of the schedule${span}. Each job page shows its date.`;
  }
  const date = formatLongDate(a.payAsOf);
  if (date && a.payAsOfKind === "adopted") {
    return style === "short" ? `Adopted ${date}` : `Adopted ${date}. The schedule does not print the date the pay takes effect.`;
  }
  if (date) return style === "short" ? `Pay as of ${date}` : `Pay as of ${date}.`;
  return style === "short" ? "Pay schedule date not printed" : "The schedule does not print an effective date.";
}

/**
 * The Effective line in the class pay block: the date the shown pay takes effect. With no current
 * rate, the date the rate on file starts (Port Hueneme management: January 2, 2027). With only an
 * adoption date printed, it points at it (the Status line shows it).
 */
export function effectiveText(
  cls: Pick<GovClassSummary, "pay" | "ratesOnFile">,
  source: Pick<GovSourceDocument, "effectiveDate" | "adoptedDate">,
): string {
  if (!cls.pay && cls.ratesOnFile?.futureOnly && cls.ratesOnFile.earliestFrom) {
    return `${formatLongDate(cls.ratesOnFile.earliestFrom)}, for the rate on file below`;
  }
  const date = formatLongDate(cls.pay?.effectiveFrom ?? source.effectiveDate);
  if (date) return date;
  if (source.adoptedDate) return "No single effective date printed; see the adoption date below.";
  return "The schedule does not print an effective date.";
}

/* ---------- Agency names ---------- */

/** "City of Port Hueneme" -> "Port Hueneme"; "County of Ventura" stays. For dense lists and cards. */
export function shortAgencyName(name: string): string {
  return name.replace(/^City of\s+/i, "");
}

/** "the County of Ventura", "the City of Ojai": the name mid-sentence. */
export function agencyInSentence(name: string): string {
  return /^(City|County|Town) of /i.test(name) ? `the ${name}` : name;
}

/** Capitalizes the first letter: "the County of Ventura" -> "The County of Ventura". */
export function sentenceStart(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function agencyKindLabel(kind: GovAgencyKind): string {
  return kind === "county" ? "County" : "City";
}

/* ---------- Class page sentences ---------- */

/**
 * The sentence under a class page's h1. A Superior Court position is not presented as a County job
 * (review finding 2; data/public/README.md: "Not present it as a County job until Luke decides"), and
 * an elected or single-incumbent office does not read like a job you apply for (finding 11).
 */
export function classIntro(cls: Pick<GovClassSummary, "title" | "flags" | "payWithheld" | "pay">, where: string): string {
  if (cls.flags.courtPosition) {
    return `${cls.title} is a Superior Court (state) position. The County's salary listing includes it, but the court is part of the state.`;
  }
  if (cls.flags.singleIncumbent) {
    return `${cls.title} is an elected office or the top job at ${where}. Here is where its pay is set and the official links.`;
  }
  if (cls.payWithheld) {
    return `${cls.title} is a job at ${where}. Here is where its pay is set, the jobs around it and the official links.`;
  }
  if (!cls.pay) {
    return `${cls.title} is a job at ${where}. Here is what its pay schedule says, the jobs that lead to it and where it can take you.`;
  }
  return `${cls.title} is a job at ${where}. Here is what it pays, the jobs that lead to it and where it can take you.`;
}

/** The intro of "Official links", true to which links the agency has (Fillmore and Ojai post no job descriptions). */
export function officialLinksIntro(where: string, links: { classSpecUrl: string | null; openingsUrl: string | null }): string | undefined {
  const who = sentenceStart(where);
  if (links.classSpecUrl && links.openingsUrl) return `${who} keeps the official job descriptions and the openings on its own job site.`;
  if (links.classSpecUrl) return `${who} keeps the official job descriptions on its own job site.`;
  if (links.openingsUrl) return `${who} posts its openings on its own job site.`;
  return undefined;
}

/* ---------- Employment type ---------- */

const EMPLOYMENT_LABEL: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  seasonal: "Seasonal",
  temporary: "Temporary",
  per_diem: "Per diem (as needed)",
  volunteer: "Volunteer",
};

/** Null when the schedule does not say (`unknown`): it is never guessed from pay. */
export function employmentTypeLabel(type: string | null | undefined): string | null {
  if (!type) return null;
  return EMPLOYMENT_LABEL[type] ?? null;
}

/* ---------- Money ---------- */

const cents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const count = new Intl.NumberFormat("en-US");

export function formatCount(n: number): string {
  return count.format(n);
}

/** A published rate in its own unit: cents for hourly, biweekly and monthly; whole dollars for annual. */
export function formatRate(n: number | null | undefined, unit: PayUnit): string | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return unit === "annual" ? formatUsd(n) : cents.format(n);
}

const UNIT_WORDS: Record<string, string> = {
  hourly: "an hour",
  biweekly: "every two weeks",
  monthly: "a month",
  annual: "a year",
};

export function unitWords(unit: PayUnit): string {
  return UNIT_WORDS[unit] ?? unit;
}

/** "$X to $Y", "$X" when they match, or null. */
export function rangeText(min: string | null, max: string | null): string | null {
  if (min && max) return min === max ? min : `${min} to ${max}`;
  return min ?? max ?? null;
}

export function annualRange(min: number | null | undefined, max: number | null | undefined): string | null {
  return rangeText(formatUsd(min ?? null), formatUsd(max ?? null));
}

/** "$32.71 to $45.73 an hour", in the unit the schedule prints. */
export function publishedRange(pay: Pick<GovPay, "min" | "max" | "unit">): string | null {
  const r = rangeText(formatRate(pay.min, pay.unit), formatRate(pay.max, pay.unit));
  return r ? `${r} ${unitWords(pay.unit)}` : null;
}

type PaySource = Pick<GovClassSummary, "pay" | "payWithheld">;

/** What the row and pay block need to say about a class's pay. */
export type RowPaySource = PaySource & Pick<GovClassSummary, "flags" | "employmentType" | "ratesOnFile">;

/**
 * One pay figure in words, in the order the rules want:
 * - volunteer: the published rate only, never a yearly figure (Fillmore [CONFIRM]: may be a stipend);
 * - hourly full-time equivalent: the hourly rate first, the yearly figure labeled (review finding 10);
 * - otherwise the yearly range, with the published unit in parentheses when `withPublished`.
 */
export function payText(pay: GovPay, employmentType: string, { withPublished = false }: { withPublished?: boolean } = {}): string | null {
  const published = publishedRange(pay);
  const annual = annualRange(pay.annualMin, pay.annualMax);
  if (employmentType === "volunteer") return published ? `${published} (volunteer)` : null;
  if (pay.fullTimeEquivalent && pay.unit === "hourly" && published) {
    return annual ? `${published} (${annual} a year ${GOV_COPY.fullTimeEquivalent})` : published;
  }
  if (!annual) return published;
  if (pay.fullTimeEquivalent) return `${annual} a year, ${GOV_COPY.fullTimeEquivalent}`;
  return withPublished && pay.unit !== "annual" && published ? `${annual} a year (${published})` : `${annual} a year`;
}

/**
 * The one-line pay text in a job row. Court positions say so (review finding 2); withheld pay never
 * shows an amount; a class whose only rate is future-dated says when it starts (finding 12).
 */
export function rowPayText({ pay, payWithheld, flags, employmentType, ratesOnFile }: RowPaySource): string {
  if (flags.courtPosition) return "Superior Court position, pay set separately";
  if (payWithheld) return "Pay set separately";
  if (!pay) {
    if (ratesOnFile?.futureOnly && ratesOnFile.earliestFrom) return `Rate starts ${formatLongDate(ratesOnFile.earliestFrom)}`;
    if (ratesOnFile && ratesOnFile.count > 1) return "More than one rate listed";
    return "Pay not published";
  }
  return payText(pay, employmentType) ?? "Pay not published";
}

export interface PayDisplay {
  kind: "shown" | "withheld" | "none";
  /** The big number (type-stat). */
  headline: string | null;
  /** The words under it: "a year", "an hour". */
  headlineUnit: string | null;
  /** Caption lines under the number, in order. */
  lines: string[];
}

/**
 * The class page pay block: the annual range first, with the published unit and values under it. An
 * hourly full-time-equivalent class leads with the hourly rate and labels the annual figure; a
 * volunteer class shows its rate only. A withheld class (single_incumbent, court_position) shows the
 * sentence and no amount. Hours a year are named only for hourly rates the schedule prints with
 * other than 2,080 hours (finding 3: Port Hueneme's 2,184 is implied, not printed, and its pay is monthly).
 */
export function payDisplay({ pay, payWithheld, employmentType, ratesOnFile }: PaySource & Pick<GovClassSummary, "employmentType" | "ratesOnFile">): PayDisplay {
  if (payWithheld) return { kind: "withheld", headline: null, headlineUnit: null, lines: [GOV_COPY.payWithheld] };
  if (!pay) {
    let line = "The agency's schedule does not list a current rate for this job that we could read exactly.";
    if (ratesOnFile?.futureOnly && ratesOnFile.earliestFrom) {
      line = `No rate in effect yet. The schedule's rate for this job starts ${formatLongDate(ratesOnFile.earliestFrom)}.`;
    } else if (ratesOnFile && ratesOnFile.count > 1) {
      line = `The schedule lists this job ${formatCount(ratesOnFile.count)} times with different rates, so we show each one below instead of picking one.`;
    }
    return { kind: "none", headline: null, headlineUnit: null, lines: [line] };
  }
  const annual = annualRange(pay.annualMin, pay.annualMax);
  const published = rangeText(formatRate(pay.min, pay.unit), formatRate(pay.max, pay.unit));
  const lines: string[] = [];
  const hoursLine =
    pay.unit === "hourly" && pay.hoursPerYear !== 2080
      ? `Based on ${formatCount(pay.hoursPerYear)} hours a year, as the schedule prints it.`
      : null;

  if (employmentType === "volunteer" && published) {
    return { kind: "shown", headline: published, headlineUnit: unitWords(pay.unit), lines };
  }
  if (pay.fullTimeEquivalent && pay.unit === "hourly" && published) {
    if (annual) {
      lines.push(`${annual} a year as a ${GOV_COPY.fullTimeEquivalent} (the hourly rate times ${formatCount(pay.hoursPerYear)} hours).`);
    }
    return { kind: "shown", headline: published, headlineUnit: unitWords("hourly"), lines };
  }
  if (!annual) {
    if (hoursLine) lines.push(hoursLine);
    return { kind: "shown", headline: published, headlineUnit: unitWords(pay.unit), lines };
  }
  if (pay.unit !== "annual" && published) lines.push(`Published as ${published} ${unitWords(pay.unit)}.`);
  if (hoursLine) lines.push(hoursLine);
  return {
    kind: "shown",
    headline: annual,
    headlineUnit: pay.fullTimeEquivalent ? `a year, ${GOV_COPY.fullTimeEquivalent}` : "a year",
    lines,
  };
}

/** The class with the lowest starting pay that shows an amount: the entry job of a list. */
export function lowestPaid<T extends PaySource>(classes: readonly T[]): T | null {
  let best: T | null = null;
  for (const c of classes) {
    if (c.payWithheld || !c.pay) continue;
    if (!best || c.pay.annualMin < best.pay!.annualMin) best = c;
  }
  return best;
}

/* ---------- Dates ---------- */

const longDate = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "September 13, 2026" from an ISO date, or null. */
export function formatLongDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : longDate.format(d);
}

/* ---------- Ladder ---------- */

/**
 * How a ladder step was derived: the data module's own label (review finding 17), which is "official"
 * only for an approved edge from the official qualifications, "not yet reviewed" for one read from the
 * official text, and "inferred" for title-and-pay edges (every edge today). Rule 5 is checked once
 * more here: an edge that is not official is never labeled official.
 */
export function edgeBasisLabel(edge: Pick<GovLadderEdge, "basisLabel" | "official">): string {
  if (!edge.official && edge.basisLabel === GOV_COPY.ladderOfficial) return GOV_COPY.ladderPendingReview;
  return edge.basisLabel || GOV_COPY.ladderInferred;
}

/* ---------- Entry pay ---------- */

/**
 * Classes whose starting pay can stand for a job family on a card with no room for a caveat
 * (review finding 5): not withheld, with pay, not from a proposed schedule, not below the state
 * minimum wage, not a volunteer rate.
 */
export function isCardPay(c: RowPaySource & Pick<GovClassSummary, "payStatus">): boolean {
  return (
    !c.payWithheld &&
    c.pay !== null &&
    c.payStatus !== "proposed" &&
    !c.flags.belowStateMinimumWage &&
    c.employmentType !== "volunteer"
  );
}
