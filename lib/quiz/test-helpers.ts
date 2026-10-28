import { DIMENSIONS, QUESTIONS, type Dimension, type OptionKey } from "./questions";
import type { Answers, ScorableCareerType } from "./scoring";

/**
 * Fixtures for the quiz unit tests. The career types here are fictional shapes, not seed data:
 * they exist to exercise the scoring rules. Real data is tested in lib/data/seed-data.test.ts.
 */
export const FIXTURE_CAREER_TYPES: ScorableCareerType[] = [
  { slug: "fixture-electrical-trade", industry: "construction-trades", riasec: { r: 6.5, i: 3.5, a: 1.5, s: 2, e: 2.5, c: 3.5 }, education_level: "high_school", paid_training: true, setting: "field", schedule: "regular", in_demand: true, openings_annual: 150 },
  { slug: "fixture-machining", industry: "manufacturing", riasec: { r: 6.8, i: 3.8, a: 2, s: 1.3, e: 1.8, c: 4.2 }, education_level: "certificate", paid_training: true, setting: "workshop_lab", schedule: "regular", in_demand: false, openings_annual: 90 },
  { slug: "fixture-trucking", industry: "transportation-logistics", riasec: { r: 6, i: 1.8, a: 1.2, s: 1.8, e: 2.2, c: 4 }, education_level: "certificate", paid_training: false, setting: "field", schedule: "shifts", in_demand: true, openings_annual: 400 },
  { slug: "fixture-lab-tech", industry: "life-sciences", riasec: { r: 4, i: 6.4, a: 1.6, s: 2, e: 1.6, c: 4.4 }, education_level: "bachelor", paid_training: false, setting: "workshop_lab", schedule: "regular", in_demand: false, openings_annual: 40 },
  { slug: "fixture-software", industry: "technology", riasec: { r: 2.2, i: 6.6, a: 3.3, s: 1.6, e: 2.5, c: 4.5 }, education_level: "bachelor", paid_training: false, setting: "office", schedule: "regular", in_demand: true, openings_annual: 200 },
  { slug: "fixture-research-scientist", industry: "life-sciences", riasec: { r: 3, i: 7, a: 2.5, s: 2.2, e: 2, c: 3.2 }, education_level: "graduate", paid_training: false, setting: "workshop_lab", schedule: "regular", in_demand: false, openings_annual: 20 },
  { slug: "fixture-nursing", industry: "healthcare", riasec: { r: 2.5, i: 4.5, a: 1.5, s: 6.6, e: 2.5, c: 3.5 }, education_level: "associate", paid_training: false, setting: "clinic_classroom", schedule: "shifts", in_demand: true, openings_annual: 380 },
  { slug: "fixture-physician", industry: "healthcare", riasec: { r: 3.5, i: 6.8, a: 2, s: 6, e: 3, c: 3.5 }, education_level: "graduate", paid_training: false, setting: "clinic_classroom", schedule: "shifts", in_demand: false, openings_annual: 60 },
  { slug: "fixture-teaching", industry: "education", riasec: { r: 1.5, i: 3, a: 4, s: 6.5, e: 3, c: 3.2 }, education_level: "bachelor", paid_training: false, setting: "clinic_classroom", schedule: "regular", in_demand: false, openings_annual: 250 },
  { slug: "fixture-design", industry: "technology", riasec: { r: 1.8, i: 3.5, a: 6.8, s: 2.2, e: 3, c: 2.8 }, education_level: "bachelor", paid_training: false, setting: "office", schedule: "regular", in_demand: false, openings_annual: 30 },
  { slug: "fixture-sales", industry: "sales-marketing", riasec: { r: 1.6, i: 2.2, a: 2, s: 3.6, e: 6.6, c: 3.8 }, education_level: "high_school", paid_training: false, setting: "mixed", schedule: "regular", in_demand: true, openings_annual: 300 },
  { slug: "fixture-accounting", industry: "finance-business", riasec: { r: 1.2, i: 3.8, a: 1.3, s: 2, e: 3.8, c: 6.8 }, education_level: "bachelor", paid_training: false, setting: "office", schedule: "regular", in_demand: false, openings_annual: 180 },
  { slug: "fixture-unpublished", industry: "healthcare", riasec: { r: 7, i: 1, a: 1, s: 1, e: 1, c: 1 }, education_level: "high_school", paid_training: true, setting: "field", schedule: "regular", in_demand: true, openings_annual: 999, published: false },
  { slug: "fixture-no-riasec", industry: "healthcare", riasec: null, education_level: "high_school", paid_training: true, setting: "field", schedule: "regular", in_demand: true, openings_annual: 999 },
];

export interface AnswerSpec {
  /** Likert value for every Block A statement of a dimension. */
  interests?: Partial<Record<Dimension, number>>;
  /** Default Likert value for Block A dimensions not listed. */
  interestDefault?: number;
  /** Likert values for Block B by question id (25 to 32); others default to 3. */
  workStyle?: Partial<Record<number, number>>;
  /** Option keys for Block C by question id (33 to 40). */
  practical?: Partial<Record<number, OptionKey>>;
}

/** Builds a full, valid answer set. Unlisted Block C answers default to neutral options. */
export function buildAnswers(spec: AnswerSpec = {}): Answers {
  const practicalDefaults: Record<number, OptionKey> = { 33: "A", 34: "E", 35: "B", 36: "D", 37: "D", 38: "D", 39: "A", 40: "C" };
  const answers: Answers = {};
  for (const q of QUESTIONS) {
    if (q.kind === "likert" && q.dimension) {
      answers[q.id] = spec.interests?.[q.dimension] ?? spec.interestDefault ?? 3;
    } else if (q.kind === "likert") {
      answers[q.id] = spec.workStyle?.[q.id] ?? 3;
    } else {
      answers[q.id] = spec.practical?.[q.id] ?? practicalDefaults[q.id]!;
    }
  }
  return answers;
}

/** Deterministic pseudo-random answer sets for property-style tests. */
export function* randomAnswerSets(count: number, seed = 42): Generator<Answers> {
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let n = 0; n < count; n++) {
    const answers: Answers = {};
    for (const q of QUESTIONS) {
      if (q.kind === "likert") answers[q.id] = 1 + Math.floor(next() * 5);
      else answers[q.id] = q.options[Math.floor(next() * q.options.length)]!.key;
    }
    yield answers;
  }
}

export { DIMENSIONS };
