import { EDUCATION_LABEL, formatCount, formatMonthYear, formatUsd } from "@/lib/format";
import type { CareerType } from "@/lib/data/types";

/**
 * Pure helpers for the career type pages (SPEC 13, brand patterns.md "Career type page").
 * Nothing here invents a number: a null input gives a null (or "Not published") output.
 */

/** What a stat shows when no sourced figure exists. */
export const NOT_PUBLISHED = "Not published";

/** The O*NET CC BY 4.0 attribution for modified data, word for word from data/sources/README.md. */
export const ONET_ATTRIBUTION =
  "This page includes information from the O*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license. O*NET® is a trademark of USDOL/ETA. venturacountycareers.com has modified all or some of this information. USDOL/ETA has not approved, endorsed, or tested these modifications.";

function trimNumber(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/**
 * Training time from training_years_min and training_years_max, in words a 17-year-old can scan.
 * `long` spells out years ("5 to 6 years", for the stat row); the default is short ("5 to 6 yrs",
 * for CareerCards). Under 1 year it never claims more precision than the data has.
 *
 * - 5, 6 -> "5 to 6 yrs"; 4, 4 -> "4 yrs"; 4, 4.5 -> "4 to 4.5 yrs"
 * - 0, 4 -> "Up to 4 yrs" (you can start without more school; the path goes up to 4 years)
 * - 0.5, 2 -> "6 months to 2 yrs"; 0.1, 1 -> "1 month to 1 yr"
 * - max 0.25 or less -> "Under 3 months"; max under 1 -> "Under 1 yr"
 */
export function formatTrainingTime(
  min: number | null,
  max: number | null,
  { long = false }: { long?: boolean } = {},
): string | null {
  if (min === null && max === null) return null;
  const lo = Math.max(0, min ?? max ?? 0);
  const hi = Math.max(lo, max ?? min ?? 0);
  const years = (n: number) => (long ? (n === 1 ? "year" : "years") : n === 1 ? "yr" : "yrs");
  if (hi <= 0.25) return "Under 3 months";
  if (hi < 1) return `Under 1 ${years(1)}`;
  if (lo === hi) return `${trimNumber(hi)} ${years(hi)}`;
  if (lo === 0) return `Up to ${trimNumber(hi)} ${years(hi)}`;
  if (lo < 1) {
    const months = Math.max(1, Math.round(lo * 12));
    return `${months} ${months === 1 ? "month" : "months"} to ${trimNumber(hi)} ${years(hi)}`;
  }
  return `${trimNumber(lo)} to ${trimNumber(hi)} ${years(hi)}`;
}

/** The career title as it reads mid-sentence: "Registered nurse" -> "registered nurse"; "CNC machinist" stays. */
export function titleInSentence(title: string): string {
  const [first = "", ...rest] = title.split(" ");
  const isAcronym = first.length > 1 && first === first.toUpperCase() && /[A-Z]/.test(first);
  const word = isAcronym ? first : first.charAt(0).toLowerCase() + first.slice(1);
  return [word, ...rest].join(" ");
}

/** "a" or "an" before a phrase, by sound: "an electrician", "a CNC machinist", "an RN". */
export function indefiniteArticle(phrase: string): "a" | "an" {
  const first = phrase.trim().split(/\s+/)[0] ?? "";
  if (first === "") return "a";
  const isAcronym = first.length > 1 && first === first.toUpperCase() && /[A-Z]/.test(first);
  if (isAcronym) return "AEFHILMNORSX".includes(first.charAt(0)) ? "an" : "a";
  return /^[aeiou]/i.test(first) ? "an" : "a";
}

/** The title mid-sentence with its article: "an electrician", "a CNC machinist", "a registered nurse". */
export function withArticle(title: string): string {
  const phrase = titleInSentence(title);
  return `${indefiniteArticle(phrase)} ${phrase}`;
}

/**
 * True when a title names a field of work rather than a person ("Warehouse operations"): the title,
 * minus any trailing "(...)", ends in a plural word. "Sales representative" and "Truck driver (CDL)" do not.
 */
export function isFieldTitle(title: string): boolean {
  const last = title.replace(/\s*\([^)]*\)\s*$/, "").trim().split(/\s+/).pop() ?? "";
  return /[^s]s$/i.test(last);
}

/** The verb phrase for a career: "become an electrician", or "work in warehouse operations" for a field. */
export function becomePhrase(title: string): string {
  return isFieldTitle(title) ? `work in ${titleInSentence(title)}` : `become ${withArticle(title)}`;
}

/** The page title, written for the target query (SPEC 13.1): "How to become an electrician in Ventura County". */
export function howToBecomeTitle(title: string): string {
  return `How to ${becomePhrase(title)} in Ventura County`;
}

/** Meta description: the summary, plus a line on what the page covers when it still fits in 160 characters. */
export function careerMetaDescription(summary: string): string {
  const extra = " See local pay, the steps to get there and who hires here.";
  const base = summary.trim();
  return base.length + extra.length <= 160 ? `${base}${extra}` : base;
}

export interface CareerStat {
  /** Visible label under the number. */
  label: string;
  /** The formatted figure, or null when no sourced figure is published. */
  value: string | null;
}

/** The stat row: median pay, entry pay (the 25th percentile, and the label says so), openings a year, training time. */
export function careerStats(
  ct: Pick<
    CareerType,
    "median_pay_annual" | "entry_pay_annual" | "openings_annual" | "training_years_min" | "training_years_max"
  >,
): CareerStat[] {
  return [
    { label: "Median pay a year", value: formatUsd(ct.median_pay_annual) },
    { label: "Entry pay a year (25th percentile)", value: formatUsd(ct.entry_pay_annual) },
    { label: "Openings a year", value: formatCount(ct.openings_annual) },
    { label: "Training time", value: formatTrainingTime(ct.training_years_min, ct.training_years_max, { long: true }) },
  ];
}

/** Ends a source string with exactly one period. */
function sentence(s: string): string {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/**
 * The sources caption under the stat row: one line for pay and one for openings, each with its
 * source and as-of date, as stored (pay_source and pay_as_of, openings_source and openings_as_of).
 */
export function careerSourceLines(
  ct: Pick<CareerType, "pay_source" | "pay_as_of" | "openings_source" | "openings_as_of">,
): string[] {
  const lines: string[] = [];
  if (ct.pay_source) {
    const asOf = formatMonthYear(ct.pay_as_of);
    lines.push(`Pay: ${sentence(ct.pay_source)}${asOf ? ` As of ${asOf}.` : ""}`);
  }
  if (ct.openings_source) {
    const asOf = formatMonthYear(ct.openings_as_of);
    lines.push(`Openings: ${sentence(ct.openings_source)}${asOf ? ` As of ${asOf}.` : ""}`);
  }
  return lines;
}

/** The publisher and dataset at the start of a source string: "California EDD LMI, OEWS, ..." -> "California EDD LMI, OEWS". */
export function sourcePublisher(source: string | null): string | null {
  if (!source) return null;
  const parts = source.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  return parts.slice(0, Math.min(2, parts.length)).join(", ");
}

/**
 * The body of the once-per-page `Pay figures are county medians` Callout, with its source.
 * Without a median it says so instead of showing a number.
 */
export function payCalloutBody(ct: Pick<CareerType, "median_pay_annual" | "pay_source" | "pay_as_of">): string {
  const publisher = sourcePublisher(ct.pay_source);
  const asOf = formatMonthYear(ct.pay_as_of);
  const source = publisher ? ` Source: ${publisher}${asOf ? `, as of ${asOf}` : ""}.` : "";
  if (ct.median_pay_annual === null) {
    return `No county median is published for this job yet, so we show none.${source}`;
  }
  return `Half the people in this job in Ventura County earn more than the median and half earn less.${source}`;
}

/** Education level as a Tag label ("Four-year degree"). */
export function educationLabel(level: string): string {
  return EDUCATION_LABEL[level] ?? level;
}

/** "$52,000 to $78,000 a year", "From $52,000 a year", or null when the agency publishes no range. */
export function payRangeText(min: number | null, max: number | null): string | null {
  const lo = formatUsd(min);
  const hi = formatUsd(max);
  if (lo && hi) return lo === hi ? `${lo} a year` : `${lo} to ${hi} a year`;
  if (lo) return `From ${lo} a year`;
  if (hi) return `Up to ${hi} a year`;
  return null;
}

/** The OG image's pay line, or null when no county median is published (never a made-up figure). */
export function ogPayLine(median: number | null): string | null {
  const pay = formatUsd(median);
  return pay ? `${pay} median pay in Ventura County` : null;
}
