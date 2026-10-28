import { z } from "zod";
import {
  DIMENSIONS,
  QUESTIONS,
  QUIZ_VERSION,
  type CurrentStatus,
  type Dimension,
  type EducationLevel,
  type Effect,
  type OptionKey,
  type Region,
  type Schedule,
  type Setting,
  type StartHorizon,
} from "./questions";

/**
 * Deterministic scoring (SPEC 8.3). Everything here is a pure function of the answers and the
 * career types, so a stored session can be re-scored exactly and every result can be explained.
 */

/** The fields scoring needs from a career type. lib/data's CareerType satisfies this shape. */
export interface ScorableCareerType {
  slug: string;
  industry: string;
  riasec: Record<Dimension, number> | null;
  education_level: EducationLevel;
  paid_training: boolean;
  setting: Setting;
  schedule: Schedule;
  in_demand: boolean;
  openings_annual: number | null;
  published?: boolean;
}

/** Likert answers are 1 to 5 (questions 1 to 32); choice answers are option keys (33 to 40). */
export type Answers = Record<number, number | OptionKey>;

export const EDUCATION_RANK: Record<EducationLevel, number> = {
  high_school: 0,
  certificate: 1,
  associate: 2,
  bachelor: 3,
  graduate: 4,
};

/**
 * SPEC 8.3 test: "edu_max 0 never places a graduate-level type in the top 3 unless fit > 0.95".
 * The flat 0.6 penalty alone cannot guarantee that (every type above high school gets the same
 * penalty), so a type four levels above what the taker wants is kept out of the top 3 unless its
 * interest match before multipliers (baseFit) is above 0.95. It can still appear in "more".
 */
export const MAX_TOP3_EDUCATION_GAP = 3;
export const NEAR_PERFECT_MATCH = 0.95;

/** Secondary loads from Blocks B and C are scaled by 0.5 before they join the interest vector. */
export const SECONDARY_SCALE = 0.5;

export const MULTIPLIERS = {
  moreSchool: 0.6,
  paidTraining: 1.15,
  setting: 1.1,
  routineSchedule: 1.05,
  excludedSetting: 0.5,
  inDemand: 1.05,
} as const;

export interface Signals {
  eduMax: 0 | 1 | 2 | 3 | 4;
  paidTrainingPref: boolean;
  settingPref: Setting | null;
  excludedSetting: Setting | null;
  /** +1 likes routine, -1 likes variety, 0 neither. */
  routine: -1 | 0 | 1;
  region: Region | null;
  currentStatus: CurrentStatus;
  startHorizon: StartHorizon;
}

export interface RankedCareerType {
  slug: string;
  industry: string;
  setting: Setting;
  fit: number;
  baseFit: number;
  /** Education level is above what the taker said they're up for: tag "With more school". */
  moreSchool: boolean;
  /** Which multipliers applied, for explanations and debugging. */
  factors: string[];
}

export interface QuizScores {
  version: typeof QUIZ_VERSION;
  /** Interest per dimension after Block A and the scaled secondary loads (can be negative). */
  interest: Record<Dimension, number>;
  /** The unit vector used for matching (negatives floored at 0). */
  user: Record<Dimension, number>;
  settingWeights: Partial<Record<Setting, number>>;
  routineScore: number;
  signals: Signals;
}

export interface QuizResult {
  scores: QuizScores;
  ranked: RankedCareerType[];
  top3: string[];
  more: string[];
  /** The taker's two strongest dimensions, for the results sentence. */
  topDimensions: [Dimension, Dimension];
}

const optionKey = z.enum(["A", "B", "C", "D", "E"]);

/** Validates a full set of 40 answers. Throws on anything missing or out of range. */
export function parseAnswers(raw: unknown): Answers {
  const record = z.record(z.string(), z.union([z.number(), z.string()])).parse(raw);
  const answers: Answers = {};
  for (const q of QUESTIONS) {
    const value = record[String(q.id)];
    if (q.kind === "likert") {
      answers[q.id] = z.number().int().min(1).max(5).parse(value);
    } else {
      const key = optionKey.parse(value);
      if (!q.options.some((o) => o.key === key)) throw new Error(`Question ${q.id} has no option ${key}`);
      answers[q.id] = key;
    }
  }
  return answers;
}

function emptyVector(): Record<Dimension, number> {
  return { r: 0, i: 0, a: 0, s: 0, e: 0, c: 0 };
}

/** Rounds away floating point noise so stored scores compare exactly. */
function round(n: number, places = 6): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function normalize(v: Record<Dimension, number>): Record<Dimension, number> {
  const length = Math.sqrt(DIMENSIONS.reduce((sum, d) => sum + v[d] ** 2, 0));
  const out = emptyVector();
  if (length === 0) return out;
  for (const d of DIMENSIONS) out[d] = v[d] / length;
  return out;
}

function cosine(a: Record<Dimension, number>, b: Record<Dimension, number>): number {
  return DIMENSIONS.reduce((sum, d) => sum + a[d] * b[d], 0);
}

/** Setting order for ties, after Q36's own choice. */
const SETTING_ORDER: Setting[] = ["field", "workshop_lab", "clinic_classroom", "office", "mixed"];

export function computeScores(answers: Answers): QuizScores {
  const parsed = parseAnswers(answers);
  const interest = emptyVector();
  const secondary = emptyVector();
  const settingWeights: Partial<Record<Setting, number>> = {};
  let routineScore = 0;
  const signals: Omit<Signals, "settingPref" | "routine"> = {
    eduMax: 4,
    paidTrainingPref: false,
    excludedSetting: null,
    region: null,
    currentStatus: "high_school",
    startHorizon: "not_sure",
  };
  let explicitSetting: Setting | null = null;

  const apply = (effect: Effect, times: number) => {
    for (const [d, load] of Object.entries(effect.dims ?? {}) as [Dimension, number][]) secondary[d] += load * times;
    for (const [s, w] of Object.entries(effect.settings ?? {}) as [Setting, number][]) {
      settingWeights[s] = (settingWeights[s] ?? 0) + w * times;
    }
    if (effect.routine) routineScore += effect.routine * times;
    if (effect.paidTrainingPref) signals.paidTrainingPref = true;
    if (effect.excludeSetting) signals.excludedSetting = effect.excludeSetting;
    if (effect.eduMax !== undefined) signals.eduMax = effect.eduMax;
    if (effect.region !== undefined) signals.region = effect.region;
    if (effect.currentStatus) signals.currentStatus = effect.currentStatus;
    if (effect.startHorizon) signals.startHorizon = effect.startHorizon;
  };

  // Block A: interest[d] = mean(Likert answers for d) - 3.
  const sums = emptyVector();
  const counts = emptyVector();
  for (const q of QUESTIONS) {
    const value = parsed[q.id];
    if (q.kind === "likert" && q.dimension && typeof value === "number") {
      sums[q.dimension] += value;
      counts[q.dimension] += 1;
    }
  }
  for (const d of DIMENSIONS) interest[d] = counts[d] ? sums[d] / counts[d] - 3 : 0;

  // Blocks B and C: secondary loads.
  for (const q of QUESTIONS) {
    const value = parsed[q.id];
    if (q.kind === "likert" && !q.dimension && typeof value === "number") {
      const pointsAbove3 = Math.max(0, value - 3);
      if (q.effect && pointsAbove3 > 0) apply(q.effect, pointsAbove3);
      if (q.threshold && value >= q.threshold.min) apply(q.threshold.effect, 1);
    } else if (q.kind === "choice") {
      const option = q.options.find((o) => o.key === value);
      if (!option) continue;
      apply(option.effect, 1);
      if (q.id === 36) explicitSetting = (Object.keys(option.effect.settings ?? {})[0] as Setting) ?? null;
    }
  }
  for (const d of DIMENSIONS) interest[d] = round(interest[d] + secondary[d] * SECONDARY_SCALE);

  // user = normalize(clamp(interest, 0, +)). With no positive interest at all, every dimension counts equally.
  const clamped = emptyVector();
  for (const d of DIMENSIONS) clamped[d] = Math.max(0, interest[d]);
  const anyPositive = DIMENSIONS.some((d) => clamped[d] > 0);
  const user = normalize(anyPositive ? clamped : { r: 1, i: 1, a: 1, s: 1, e: 1, c: 1 });
  for (const d of DIMENSIONS) user[d] = round(user[d]);

  // setting_pref: the highest-weighted setting; ties go to the Q36 answer, then a fixed order.
  let settingPref: Setting | null = null;
  let best = 0;
  const candidates = explicitSetting
    ? [explicitSetting, ...SETTING_ORDER.filter((s) => s !== explicitSetting)]
    : SETTING_ORDER;
  for (const s of candidates) {
    const w = settingWeights[s] ?? 0;
    if (w > best) {
      best = w;
      settingPref = s;
    }
  }

  return {
    version: QUIZ_VERSION,
    interest,
    user,
    settingWeights,
    routineScore,
    signals: {
      ...signals,
      settingPref,
      routine: routineScore > 0 ? 1 : routineScore < 0 ? -1 : 0,
    },
  };
}

export function fitCareerType(scores: QuizScores, ct: ScorableCareerType): RankedCareerType | null {
  if (!ct.riasec) return null;
  const { signals } = scores;
  const factors: string[] = [];
  const baseFit = cosine(scores.user, normalize(ct.riasec));
  let fit = baseFit;
  const moreSchool = EDUCATION_RANK[ct.education_level] > signals.eduMax;
  if (moreSchool) {
    fit *= MULTIPLIERS.moreSchool;
    factors.push("more_school");
  }
  if (signals.paidTrainingPref && ct.paid_training) {
    fit *= MULTIPLIERS.paidTraining;
    factors.push("paid_training");
  }
  if (signals.settingPref && ct.setting === signals.settingPref) {
    fit *= MULTIPLIERS.setting;
    factors.push("setting");
  }
  if (signals.routine === 1 && ct.schedule === "regular") {
    fit *= MULTIPLIERS.routineSchedule;
    factors.push("routine_regular");
  }
  if (signals.routine === -1 && ct.schedule === "shifts") {
    fit *= MULTIPLIERS.routineSchedule;
    factors.push("variety_shifts");
  }
  if (signals.excludedSetting && ct.setting === signals.excludedSetting) {
    fit *= MULTIPLIERS.excludedSetting;
    factors.push("excluded_setting");
  }
  if (ct.in_demand) {
    fit *= MULTIPLIERS.inDemand;
    factors.push("in_demand");
  }
  return { slug: ct.slug, industry: ct.industry, setting: ct.setting, fit: round(fit), baseFit: round(baseFit), moreSchool, factors };
}

/** Ranks published career types for a set of answers and picks the top 3 and 3 more (SPEC 8.3). */
export function scoreQuiz(answers: Answers, careerTypes: readonly ScorableCareerType[]): QuizResult {
  const scores = computeScores(answers);
  const bySlug = new Map(careerTypes.map((ct) => [ct.slug, ct]));
  const ranked = careerTypes
    .filter((ct) => ct.published !== false)
    .map((ct) => fitCareerType(scores, ct))
    .filter((r): r is RankedCareerType => r !== null)
    .sort((a, b) => {
      if (b.fit !== a.fit) return b.fit - a.fit;
      // Ties break by openings_annual desc (unknown openings last), then slug for determinism.
      const oa = bySlug.get(a.slug)?.openings_annual ?? -1;
      const ob = bySlug.get(b.slug)?.openings_annual ?? -1;
      if (ob !== oa) return ob - oa;
      return a.slug.localeCompare(b.slug);
    });

  // Q39 B ("no blood") keeps the excluded setting out of the top three entirely, not just down-weighted.
  const excluded = scores.signals.excludedSetting;
  const tooMuchSchool = (r: RankedCareerType) => {
    const ct = bySlug.get(r.slug);
    if (!ct) return false;
    const gap = EDUCATION_RANK[ct.education_level] - scores.signals.eduMax;
    return gap > MAX_TOP3_EDUCATION_GAP && r.baseFit <= NEAR_PERFECT_MATCH;
  };
  const top3: string[] = [];
  for (const r of ranked) {
    if (top3.length === 3) break;
    if (excluded && r.setting === excluded) continue;
    if (tooMuchSchool(r)) continue;
    top3.push(r.slug);
  }

  // more = next 3 from industries not in the top 3 where possible, then the next best of any industry.
  const topIndustries = new Set(top3.map((slug) => bySlug.get(slug)?.industry));
  const rest = ranked.filter((r) => !top3.includes(r.slug));
  const more = rest.filter((r) => !topIndustries.has(r.industry)).slice(0, 3).map((r) => r.slug);
  for (const r of rest) {
    if (more.length === 3) break;
    if (!more.includes(r.slug)) more.push(r.slug);
  }

  const dims = [...DIMENSIONS].sort((a, b) => scores.interest[b] - scores.interest[a] || DIMENSIONS.indexOf(a) - DIMENSIONS.indexOf(b));
  return { scores, ranked, top3, more, topDimensions: [dims[0]!, dims[1]!] };
}

/**
 * The five career types employers are matched against (SPEC 9.1, 9.2): the top 3 plus the next two
 * by fit, skipping a setting the taker excluded so a "no blood" taker is not shown hospital employers.
 */
export function topFive(result: QuizResult): string[] {
  const excluded = result.scores.signals.excludedSetting;
  const five = [...result.top3];
  for (const r of result.ranked) {
    if (five.length === 5) break;
    if (excluded && r.setting === excluded) continue;
    if (!five.includes(r.slug)) five.push(r.slug);
  }
  return five;
}
