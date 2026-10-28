/**
 * Display caveats on job classes (contract.ts CAVEATS). They never change a number: every amount
 * stays as the schedule prints it. They tell a page what to say next to it, and each kind of
 * caveat adds one [CONFIRM] line to the agency's file.
 *
 * Parsers add the caveats only they can know (an "HOURLY RATED POSITIONS" heading, an elected
 * office); applyCaveats (called by runner.ts for every agency) adds the generic ones.
 */
import type { Caveat, GovClass, Pay } from "./contract";
import { sortCaveats } from "./parser";

// ---------------------------------------------------------------------------
// California minimum wage
// ---------------------------------------------------------------------------

/**
 * The statewide minimum wage by start date (Labor Code 1182.12, adjusted each January 1 by the
 * Department of Finance). [CONFIRM: figures from the DIR minimum wage FAQ, not re-read on this run;
 * add the 2027 rate when it is announced.] No city in Ventura County has a higher local minimum.
 */
export const CA_MINIMUM_WAGE: readonly { from: string; hourly: number }[] = [
  { from: "2024-01-01", hourly: 16.0 },
  { from: "2025-01-01", hourly: 16.5 },
  { from: "2026-01-01", hourly: 16.9 },
];
export const CA_MINIMUM_WAGE_SOURCE = "https://www.dir.ca.gov/dlse/faq_minimumwage.htm";

/** The minimum wage in effect on an ISO date, or null before the first entry. */
export function stateMinimumWage(isoDate: string): { from: string; hourly: number } | null {
  let found: { from: string; hourly: number } | null = null;
  for (const w of CA_MINIMUM_WAGE) if (w.from <= isoDate) found = w;
  return found;
}

/** The lowest hourly rate a pay row implies: the hourly min, else annual_min / hours_per_year. */
export function lowestHourly(pay: Pay): number {
  return pay.unit === "hourly" ? pay.min : pay.annual_min / pay.hours_per_year;
}

/** Calendar date in California (pay schedules and wage orders are dated there). */
export function californiaDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** Employment types whose annual figure for an hourly rate is a full-time equivalent, not anyone's pay. */
const NOT_FULL_TIME = new Set<GovClass["employment_type"]>(["part_time", "seasonal", "temporary", "per_diem", "volunteer"]);

/**
 * Elected offices and heads of the agency (normalized titles, exact match). With one flat rate the
 * amount is one person's pay (README rule 6), so they are flagged, not dropped. [CONFIRM: Luke]
 */
const HEAD_OR_ELECTED =
  /^(?:city manager(?: contract employee)?|county executive officer|county counsel|sheriff|district attorney|public defender|assessor|auditor[ -]controller|clerk[ -]recorder|treasurer-tax collector|county supervisor|mayor and council members?|council ?members?|city clerk|(?:city )?treasurer)$/;

/** Superior Court judicial positions (state employees) that the County's report lists. */
const COURT_POSITION = /\bcourt (?:judge|commissioner)\b/;

function payRows(cls: Pick<GovClass, "pay" | "pay_variants">): Pay[] {
  return [...(cls.pay ? [cls.pay] : []), ...cls.pay_variants];
}

/** True when the class has at least one pay row and every one is a single flat rate. */
export function isFlatRate(cls: Pick<GovClass, "pay" | "pay_variants">): boolean {
  const rows = payRows(cls);
  // Within a cent: some schedules print min and max a rounding step apart for one flat rate.
  return rows.length > 0 && rows.every((p) => Math.abs(p.max - p.min) <= 0.01);
}

/** The generic caveats for one class (parser caveats are kept). */
export function classCaveats(cls: GovClass, today: string): Caveat[] {
  const out = new Set<Caveat>(cls.caveats);
  if (HEAD_OR_ELECTED.test(cls.title_normalized) && isFlatRate(cls)) out.add("single_incumbent");
  if (COURT_POSITION.test(cls.title_normalized)) out.add("court_position");
  if (cls.pay?.unit === "hourly" && NOT_FULL_TIME.has(cls.employment_type)) out.add("annual_is_full_time_equivalent");
  const wage = stateMinimumWage(today);
  if (cls.pay && wage && !out.has("single_incumbent") && cls.employment_type !== "volunteer" && lowestHourly(cls.pay) < wage.hourly - 0.005) {
    out.add("below_state_minimum_wage");
  }
  return sortCaveats(out);
}

function label(c: GovClass): string {
  return c.class_code ? `${c.class_code} ${c.title}` : c.title;
}

function money(n: number): string {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Add the generic caveats to every class, and one [CONFIRM] line per kind found. */
export function applyCaveats(classes: readonly GovClass[], now: Date): { classes: GovClass[]; confirm: string[] } {
  const today = californiaDate(now);
  const out = classes.map((c) => ({ ...c, caveats: classCaveats(c, today) }));
  const confirm: string[] = [];
  const having = (k: Caveat) => out.filter((c) => c.caveats.includes(k));

  const wage = stateMinimumWage(today);
  const low = having("below_state_minimum_wage");
  if (wage && low.length > 0) {
    confirm.push(
      `[CONFIRM: step 1 is below the California minimum wage (${money(wage.hourly)} an hour from ${wage.from}, ${CA_MINIMUM_WAGE_SOURCE}) on ${today} for: ` +
        `${low.map((c) => `${label(c)} (${money(c.pay ? lowestHourly(c.pay) : 0)}/hr)`).join("; ")}. ` +
        "The printed numbers are kept and flagged below_state_minimum_wage. Is the schedule out of date for these rows, and what is paid?]",
    );
  }
  const single = having("single_incumbent");
  if (single.length > 0) {
    confirm.push(
      `[CONFIRM: these are elected offices or heads of the agency at one flat rate, so the amount is effectively one person's pay (README rule 6): ${single.map(label).join("; ")}. ` +
        "Keep them, exclude them, or show them without the amount? They are flagged single_incumbent; pages should not show the amount until Luke decides.]",
    );
  }
  const court = having("court_position");
  if (court.length > 0) {
    confirm.push(
      `[CONFIRM: ${court.map(label).join("; ")} ${court.length === 1 ? "is a Superior Court position" : "are Superior Court positions"} (state, not County, employment) in the County's listing. ` +
        "Keep them in the catalog? They are flagged court_position.]",
    );
  }
  return { classes: out, confirm };
}
