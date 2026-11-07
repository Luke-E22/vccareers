import { formatTrainingTime } from "@/components/careers/format";
import { DIMENSIONS, QUESTIONS, type Dimension, type EducationLevel, type Schedule, type Setting } from "./questions";
import { EDUCATION_RANK, type Answers, type QuizResult } from "./scoring";

/**
 * "Why this fits" bullets and the results sentence (SPEC 8.3, audit fix Q2). Every line is built
 * from the taker's own answers and the career type's sourced data; nothing is generated or guessed.
 *
 * Each top-3 card leads with a line drawn from the taker's answers: the interest area where the
 * taker and the job meet most strongly (even below the 5+ "strong" mark), else a practical match
 * (school, paid training, where they want to work, when they want to start, routine). Then the local
 * institution of the first pathway step when it differs between the cards shown, and the openings
 * figure as filler. The median pay line is gone: the card's stat row already shows it. Three lines
 * at most (SPEC 8.3: two or three).
 */

/** O*NET Interest scores of 5 or more (1 to 7 scale) count as a strong match on that dimension. */
export const STRONG_INTEREST = 5;

/** From 4 up to 5 a job still has a real share of that kind of work: the softer line says so. */
export const MODERATE_INTEREST = 4;

/** SPEC 8.3: two or three bullets per career type. */
export const MAX_WHY_LINES = 3;

const DIMENSION_WORD: Record<Dimension, string> = {
  r: "hands-on",
  i: "problem-solving",
  a: "creative",
  s: "helping",
  e: "leading",
  c: "organized",
};

/** One line per dimension for a strong match (5+): what the taker picked, and what the work is like. */
const DIMENSION_LINE: Record<Dimension, string> = {
  r: "You picked hands-on work, and this job is hands-on most of the day.",
  i: "You like figuring things out, and this job is about solving problems.",
  a: "You picked creative work, and this job is about making things look and work well.",
  s: "You like helping people, and this job is about working with people and helping them.",
  e: "You like to lead and persuade, and this job rewards taking the lead.",
  c: "You like order and accuracy, and this job runs on careful, organized work.",
};

/** The softer line for a moderate match (4 up to 5): the job has some of this work, not mostly. */
const DIMENSION_LINE_MODERATE: Record<Dimension, string> = {
  r: "You picked hands-on work, and this job has a hands-on side.",
  i: "You like figuring things out, and this job has problems to solve.",
  a: "You picked creative work, and this job has a creative side.",
  s: "You like helping people, and this job has you working with people.",
  e: "You like to lead and persuade, and this job gives you room to lead.",
  c: "You like order and accuracy, and this job takes careful, organized work.",
};

/** Q34 answers B to D, as the taker picked them. */
const SCHOOL_PHRASE: Record<1 | 2 | 3, string> = {
  1: "a short certificate",
  2: "a two-year degree",
  3: "a four-year degree",
};

/** The longest training (years) each Q34 answer covers, for "and this takes ...". */
const SCHOOL_YEARS: Record<1 | 2 | 3, number> = { 1: 1, 2: 2, 3: 4 };

const LEVEL_WITH_ARTICLE: Record<EducationLevel, string> = {
  high_school: "a high school diploma",
  certificate: "a certificate",
  associate: "a two-year degree",
  bachelor: "a four-year degree",
  graduate: "a graduate degree",
};

export interface ExplainableCareerType {
  slug: string;
  title: string;
  /** Industry slug. */
  industry: string;
  riasec: Record<Dimension, number> | null;
  education_level: EducationLevel;
  training_years_min: number | null;
  training_years_max: number | null;
  paid_training: boolean;
  setting: Setting;
  schedule: Schedule;
  openings_annual: number | null;
  /** Name of the institution in the first pathway step, when there is one. */
  firstStepInstitution?: string | null;
}

export interface WhyThisFitsOptions {
  /** The taker's 40 answers. Only the line that quotes Q36 (where they want to spend the day) needs them. */
  answers?: Answers | null;
  /**
   * Show "You can start this path at ...". whyThisFitsForCards turns it off when every card shown
   * would name the same institution. Default true.
   */
  showFirstStep?: boolean;
}

const count = new Intl.NumberFormat("en-US");

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** "6 months to 1 year", "under 3 months", "4 years": the training time mid-sentence, or null. */
function trainingPhrase(ct: ExplainableCareerType): string | null {
  const t = formatTrainingTime(ct.training_years_min, ct.training_years_max, { long: true });
  return t ? lowerFirst(t) : null;
}

/**
 * Interest lines, strongest first. The first is the dimension where the taker's interest and the
 * job's O*NET score meet most strongly (their product), as long as the taker leaned toward it
 * (interest above 0) and the job scores 4 or more. Then, per SPEC 8.3, a line for each of the
 * taker's top two dimensions where the job scores 5 or more.
 */
export function interestLines(ct: Pick<ExplainableCareerType, "riasec">, result: QuizResult): string[] {
  const riasec = ct.riasec;
  if (!riasec) return [];
  const interest = result.scores.interest;
  const candidates = DIMENSIONS.filter((d) => interest[d] > 0 && riasec[d] >= MODERATE_INTEREST).sort(
    (a, b) => interest[b] * riasec[b] - interest[a] * riasec[a] || DIMENSIONS.indexOf(a) - DIMENSIONS.indexOf(b),
  );
  const first = candidates[0];
  if (!first) return [];
  const lines = [riasec[first] >= STRONG_INTEREST ? DIMENSION_LINE[first] : DIMENSION_LINE_MODERATE[first]];
  for (const d of result.topDimensions) {
    if (d !== first && candidates.includes(d) && riasec[d] >= STRONG_INTEREST) lines.push(DIMENSION_LINE[d]);
  }
  return lines;
}

/**
 * Q34 ("School after high school you're up for") against the job's education level and training.
 * Only when the job sits at the taker's level or one below: a four-year-degree taker is not told
 * a three-month job "fits" their plan. A job above the taker's level gets no line (the card shows
 * "With more school").
 */
export function schoolLine(ct: ExplainableCareerType, result: QuizResult): { text: string; usesTraining: boolean } | null {
  const eduMax = result.scores.signals.eduMax;
  const rank = EDUCATION_RANK[ct.education_level];
  if (rank > eduMax) return null;
  if (eduMax === 0) {
    return { text: "You said you want to start working, and you can start this job with a high school diploma.", usesTraining: false };
  }
  if (eduMax === 4) {
    return rank >= 3
      ? {
          text: `You said you're up for as much school as it takes, and this job usually starts with ${LEVEL_WITH_ARTICLE[ct.education_level]}.`,
          usesTraining: false,
        }
      : null;
  }
  if (rank < eduMax - 1) return null;
  const phrase = SCHOOL_PHRASE[eduMax];
  const training = trainingPhrase(ct);
  if (training && ct.training_years_max !== null && ct.training_years_max <= SCHOOL_YEARS[eduMax]) {
    return { text: `You said ${phrase} works for you, and this takes ${training}.`, usesTraining: true };
  }
  if (rank === eduMax) return { text: `You said ${phrase} works for you, and this job usually starts with one.`, usesTraining: false };
  return null;
}

/** Q35 A or Q29 at 4+ (paid_training_pref) and a job with apprenticeship or on-the-job training. */
export function paidTrainingLine(ct: Pick<ExplainableCareerType, "paid_training">, result: QuizResult): string | null {
  return result.scores.signals.paidTrainingPref && ct.paid_training
    ? "You want a job that trains you, and this one trains you on the job."
    : null;
}

/** The setting the taker picked in Q36 ("Where do you want to spend most of the day"), or null. */
export function pickedSetting(answers: Answers | null | undefined): Setting | null {
  if (!answers) return null;
  const q = QUESTIONS.find((question) => question.id === 36);
  if (!q || q.kind !== "choice") return null;
  const option = q.options.find((o) => o.key === answers[36]);
  const setting = Object.keys(option?.effect.settings ?? {})[0];
  return (setting as Setting | undefined) ?? null;
}

/**
 * Q36 against the job's setting. Each line says only what that setting means for every job filed
 * under it; `clinic_classroom` covers classrooms too, so its clinic line is for healthcare jobs only.
 */
export function settingLine(ct: Pick<ExplainableCareerType, "setting" | "industry">, answers: Answers | null | undefined): string | null {
  const picked = pickedSetting(answers);
  if (!picked || picked !== ct.setting) return null;
  switch (picked) {
    case "field":
      return "You picked working outside or on a job site, and this job keeps you out of the office.";
    case "workshop_lab":
      return "You picked a shop, studio or kitchen, and this job is done in a shop or lab.";
    case "clinic_classroom":
      return ct.industry === "healthcare"
        ? "You picked a lab, clinic or hospital, and this job is done in a clinic or hospital."
        : null;
    case "office":
      return "You picked working at a desk, and this is a desk job.";
    case "mixed":
      return "You picked moving around a building, and this job keeps you on your feet.";
  }
}

/** Q38 ("When do you want to start working") against the training time. */
export function startLine(ct: ExplainableCareerType, result: QuizResult): string | null {
  const horizon = result.scores.signals.startHorizon;
  const max = ct.training_years_max;
  const training = trainingPhrase(ct);
  if (max === null || !training) return null;
  if (horizon === "now" && max <= 0.25) return `You want to start working now, and this takes ${training}.`;
  if (horizon === "within_year" && max <= 1) return `You want to start working within a year, and this takes ${training}.`;
  return null;
}

/** Q25, Q35 D and Q40 A (routine +1) and a job with a regular schedule (O*NET Work Context). */
export function routineLine(ct: Pick<ExplainableCareerType, "schedule">, result: QuizResult): string | null {
  return result.scores.signals.routine === 1 && ct.schedule === "regular"
    ? "You like knowing what each day looks like, and this job keeps regular hours."
    : null;
}

/** The practical matches that hold, in the order they are shown. */
export function practicalLines(ct: ExplainableCareerType, result: QuizResult, answers?: Answers | null): string[] {
  const school = schoolLine(ct, result);
  return [
    school?.text ?? null,
    paidTrainingLine(ct, result),
    settingLine(ct, answers),
    // The school line already names the training time; the start line would repeat it.
    school?.usesTraining ? null : startLine(ct, result),
    routineLine(ct, result),
  ].filter((line): line is string => line !== null);
}

export function whyThisFits(ct: ExplainableCareerType, result: QuizResult, opts: WhyThisFitsOptions = {}): string[] {
  const interest = interestLines(ct, result);
  const practical = practicalLines(ct, result, opts.answers);
  // Always true for a top-3 card, and still from the taker's answers: the lead when nothing else holds.
  const fallback = `Your answers put this in your top 3 out of ${count.format(result.ranked.length)} careers.`;
  const firstStep =
    opts.showFirstStep !== false && ct.firstStepInstitution ? `You can start this path at ${ct.firstStepInstitution}.` : null;
  const openings =
    ct.openings_annual !== null ? `About ${count.format(ct.openings_annual)} openings a year are expected in Ventura County.` : null;

  const lines: string[] = [];
  const add = (line: string | null | undefined) => {
    if (line && lines.length < MAX_WHY_LINES && !lines.includes(line)) lines.push(line);
  };
  add(interest[0] ?? practical[0] ?? fallback);
  add(practical[0]);
  add(firstStep);
  add(interest[1]);
  for (const line of practical.slice(1)) add(line);
  for (const line of interest.slice(2)) add(line);
  add(openings);
  return lines;
}

/**
 * Show the first-step institution only when it tells cards apart: with two or more cards that all
 * name the same institution, the line would repeat on every card, so none shows it.
 */
export function showFirstStepLine(institutions: readonly (string | null | undefined)[]): boolean {
  if (institutions.length <= 1) return true;
  return new Set(institutions.map((i) => i ?? null)).size > 1;
}

/** "Why this fits" for the cards shown together (the top 3), applying the first-step rule across them. */
export function whyThisFitsForCards(
  cts: readonly ExplainableCareerType[],
  result: QuizResult,
  answers?: Answers | null,
): string[][] {
  const showFirstStep = showFirstStepLine(cts.map((ct) => ct.firstStepInstitution));
  return cts.map((ct) => whyThisFits(ct, result, { answers, showFirstStep }));
}

/** The body-lg sentence under the results headline, from the taker's top two interest areas. */
export function resultsSentence(result: QuizResult): string {
  const [first, second] = result.topDimensions;
  return `Your answers lean toward ${DIMENSION_WORD[first]} and ${DIMENSION_WORD[second]} work.`;
}

export function dimensionWord(d: Dimension): string {
  return DIMENSION_WORD[d];
}
