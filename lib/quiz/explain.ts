import type { Dimension } from "./questions";
import type { QuizResult } from "./scoring";

/**
 * "Why this fits" bullets and the results sentence (SPEC 8.3). Every line is built from the
 * taker's own scores and the career type's sourced data; nothing is generated or guessed.
 */

/** O*NET Interest scores of 5 or more (1 to 7 scale) count as a strong match on that dimension. */
export const STRONG_INTEREST = 5;

const DIMENSION_WORD: Record<Dimension, string> = {
  r: "hands-on",
  i: "problem-solving",
  a: "creative",
  s: "helping",
  e: "leading",
  c: "organized",
};

/** One line per dimension: what the taker picked, and what the work is like (RIASEC definitions). */
const DIMENSION_LINE: Record<Dimension, string> = {
  r: "You picked hands-on work, and this job is hands-on most of the day.",
  i: "You like figuring things out, and this job is about solving problems.",
  a: "You picked creative work, and this job is about making things look and work well.",
  s: "You like helping people, and this job is about working with people and helping them.",
  e: "You like to lead and persuade, and this job rewards taking the lead.",
  c: "You like order and accuracy, and this job runs on careful, organized work.",
};

export interface ExplainableCareerType {
  slug: string;
  title: string;
  riasec: Record<Dimension, number> | null;
  median_pay_annual: number | null;
  openings_annual: number | null;
  /** Name of the institution in the first pathway step, when there is one. */
  firstStepInstitution?: string | null;
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const count = new Intl.NumberFormat("en-US");

export function whyThisFits(ct: ExplainableCareerType, result: QuizResult): string[] {
  const lines: string[] = [];
  if (ct.riasec) {
    for (const d of result.topDimensions) {
      if (ct.riasec[d] >= STRONG_INTEREST && result.scores.interest[d] > 0) lines.push(DIMENSION_LINE[d]);
    }
  }
  if (ct.firstStepInstitution) lines.push(`You can start this path at ${ct.firstStepInstitution}.`);
  if (ct.median_pay_annual !== null) {
    lines.push(`Median pay in Ventura County is ${dollars.format(ct.median_pay_annual)} a year.`);
  } else if (ct.openings_annual !== null) {
    lines.push(`About ${count.format(ct.openings_annual)} openings a year in Ventura County.`);
  }
  return lines.slice(0, 3);
}

/** The body-lg sentence under the results headline, from the taker's top two interest areas. */
export function resultsSentence(result: QuizResult): string {
  const [first, second] = result.topDimensions;
  return `Your answers lean toward ${DIMENSION_WORD[first]} and ${DIMENSION_WORD[second]} work.`;
}

export function dimensionWord(d: Dimension): string {
  return DIMENSION_WORD[d];
}
