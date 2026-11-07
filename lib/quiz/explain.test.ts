import { describe, expect, it } from "vitest";
import {
  interestLines,
  MAX_WHY_LINES,
  pickedSetting,
  practicalLines,
  resultsSentence,
  schoolLine,
  showFirstStepLine,
  whyThisFits,
  whyThisFitsForCards,
  type ExplainableCareerType,
} from "./explain";
import type { Dimension } from "./questions";
import { scoreQuiz } from "./scoring";
import { FIXTURE_CAREER_TYPES, buildAnswers, randomAnswerSets } from "./test-helpers";

const R_ANSWERS = buildAnswers({ interests: { r: 5, c: 4 }, interestDefault: 1, practical: { 36: "A" } });
const rProfile = scoreQuiz(R_ANSWERS, FIXTURE_CAREER_TYPES);

/** A trade job with no answer-based practical match for rProfile (Q34 E, no paid training, office). */
const base: ExplainableCareerType = {
  slug: "x",
  title: "Electrician",
  industry: "construction-trades",
  riasec: { r: 6.5, i: 3.5, a: 1.5, s: 2, e: 2.5, c: 3.5 },
  education_level: "high_school",
  training_years_min: 4,
  training_years_max: 5,
  paid_training: false,
  setting: "office",
  schedule: "shifts",
  openings_annual: null,
};

const HANDS_ON_STRONG = "You picked hands-on work, and this job is hands-on most of the day.";
const ORGANIZED_STRONG = "You like order and accuracy, and this job runs on careful, organized work.";

describe("interestLines", () => {
  it("leads with a strong line for the dimension where taker and job meet most", () => {
    expect(interestLines(base, rProfile)).toEqual([HANDS_ON_STRONG]);
  });

  it("still gives the strongest match below 5, in softer words", () => {
    const helper = scoreQuiz(buildAnswers({ interests: { s: 5 }, interestDefault: 1 }), FIXTURE_CAREER_TYPES);
    const lines = interestLines({ riasec: { r: 4, i: 3.8, a: 1, s: 4.8, e: 2, c: 5.75 } }, helper);
    expect(lines).toEqual(["You like helping people, and this job has you working with people."]);
  });

  it("adds a line per top-two dimension where the job scores 5+ (SPEC 8.3)", () => {
    const lines = interestLines({ riasec: { r: 6.5, i: 2, a: 1, s: 1, e: 1, c: 6 } }, rProfile);
    expect(lines).toEqual([HANDS_ON_STRONG, ORGANIZED_STRONG]);
  });

  it("never claims an interest the taker did not lean toward, or one the job barely has", () => {
    const lowJob = interestLines({ riasec: { r: 3.9, i: 1, a: 1, s: 1, e: 1, c: 3.9 } }, rProfile);
    expect(lowJob).toEqual([]);
    const noInterest = scoreQuiz(buildAnswers({ interestDefault: 1 }), FIXTURE_CAREER_TYPES);
    for (const d of ["r", "i", "a", "s", "e", "c"] as Dimension[]) {
      if (noInterest.scores.interest[d] > 0) continue;
      const riasec = { r: 1, i: 1, a: 1, s: 1, e: 1, c: 1, [d]: 7 };
      expect(interestLines({ riasec }, noInterest), d).toEqual([]);
    }
    expect(interestLines({ riasec: null }, rProfile)).toEqual([]);
  });
});

describe("practical lines (the taker's own answers)", () => {
  const certificate = scoreQuiz(
    buildAnswers({ interests: { r: 5 }, interestDefault: 1, practical: { 34: "B", 35: "A", 36: "E", 38: "B", 40: "A" } }),
    FIXTURE_CAREER_TYPES,
  );

  it("quotes the school answer with the job's real training time", () => {
    const ct = { ...base, education_level: "certificate" as const, training_years_min: 0.5, training_years_max: 1 };
    expect(schoolLine(ct, certificate)?.text).toBe("You said a short certificate works for you, and this takes 6 months to 1 year.");
  });

  it("gives no school line when the training is longer than the answer allows, or the job needs more school", () => {
    expect(schoolLine({ ...base, training_years_min: 5, training_years_max: 6 }, certificate)).toBeNull();
    expect(schoolLine({ ...base, education_level: "bachelor" }, certificate)).toBeNull();
  });

  it("says a four-year degree is the usual start when the training runs past four years", () => {
    const fourYear = scoreQuiz(buildAnswers({ practical: { 34: "D" } }), FIXTURE_CAREER_TYPES);
    const ct = { ...base, education_level: "bachelor" as const, training_years_min: 4, training_years_max: 5 };
    expect(schoolLine(ct, fourYear)?.text).toBe("You said a four-year degree works for you, and this job usually starts with one.");
    // A job two levels below the plan is not called a fit for it.
    expect(schoolLine({ ...base, training_years_min: 0, training_years_max: 0.1 }, fourYear)).toBeNull();
  });

  it("names paid training, the place picked in Q36, and regular hours only when they match", () => {
    const ct: ExplainableCareerType = {
      ...base,
      paid_training: true,
      setting: "workshop_lab",
      schedule: "regular",
      training_years_min: 0.5,
      training_years_max: 2,
    };
    const answers = buildAnswers({ interests: { r: 5 }, interestDefault: 1, practical: { 34: "B", 35: "A", 36: "E", 38: "B", 40: "A" } });
    expect(practicalLines(ct, certificate, answers)).toEqual([
      "You want a job that trains you, and this one trains you on the job.",
      "You picked a shop, studio or kitchen, and this job is done in a shop or lab.",
      "You like knowing what each day looks like, and this job keeps regular hours.",
    ]);
    // No answers, no Q36 line; a different setting, no Q36 line.
    expect(practicalLines(ct, certificate)).not.toContain("You picked a shop, studio or kitchen, and this job is done in a shop or lab.");
    expect(practicalLines({ ...ct, setting: "office" }, certificate, answers).join(" ")).not.toMatch(/You picked/);
  });

  it("keeps the clinic line to healthcare jobs (classrooms share the setting)", () => {
    const answers = buildAnswers({ practical: { 36: "B" } });
    const result = scoreQuiz(answers, FIXTURE_CAREER_TYPES);
    expect(pickedSetting(answers)).toBe("clinic_classroom");
    const nurse = { ...base, setting: "clinic_classroom" as const, industry: "healthcare" };
    expect(practicalLines(nurse, result, answers)).toContain(
      "You picked a lab, clinic or hospital, and this job is done in a clinic or hospital.",
    );
    expect(practicalLines({ ...nurse, industry: "education" }, result, answers).join(" ")).not.toMatch(/clinic/);
  });

  it("matches the start date to the training time without repeating the school line", () => {
    const soon = scoreQuiz(buildAnswers({ practical: { 34: "D", 38: "B" } }), FIXTURE_CAREER_TYPES);
    const shortJob = { ...base, training_years_min: 0.5, training_years_max: 1 };
    expect(practicalLines(shortJob, soon)).toContain("You want to start working within a year, and this takes 6 months to 1 year.");
    // A certificate taker already hears the training time in the school line.
    const lines = practicalLines({ ...shortJob, education_level: "certificate" }, certificate);
    expect(lines.filter((l) => l.includes("6 months to 1 year"))).toHaveLength(1);
  });
});

describe("whyThisFits", () => {
  it("leads with a line from the taker's answers and drops the median pay line", () => {
    const lines = whyThisFits({ ...base, openings_annual: 120, firstStepInstitution: "Oxnard College" }, rProfile, { answers: R_ANSWERS });
    expect(lines[0]).toBe(HANDS_ON_STRONG);
    expect(lines.join(" ")).not.toMatch(/Median pay/);
    expect(lines).toContain("You can start this path at Oxnard College.");
  });

  it("leads with a practical match when no interest line holds", () => {
    const answers = buildAnswers({ interests: { a: 5 }, interestDefault: 1, practical: { 34: "B", 36: "C" } });
    const result = scoreQuiz(answers, FIXTURE_CAREER_TYPES);
    const lines = whyThisFits({ ...base, training_years_min: 0, training_years_max: 0.1 }, result, { answers });
    expect(lines[0]).toBe("You said a short certificate works for you, and this takes under 3 months.");
    expect(lines[1]).toBe("You picked working at a desk, and this is a desk job.");
  });

  it("falls back to the rank, still from the answers, when nothing else holds", () => {
    const lines = whyThisFits({ ...base, riasec: null }, rProfile);
    expect(lines).toEqual([`Your answers put this in your top 3 out of ${rProfile.ranked.length} careers.`]);
  });

  it("adds openings only when the data exists, and never more than three lines", () => {
    const withOpenings = whyThisFits({ ...base, openings_annual: 1200 }, rProfile);
    expect(withOpenings.at(-1)).toBe("About 1,200 openings a year are expected in Ventura County.");
    const full = whyThisFits(
      { ...base, riasec: { r: 6.5, i: 2, a: 1, s: 1, e: 1, c: 6 }, setting: "field", openings_annual: 50, firstStepInstitution: "Ventura College" },
      rProfile,
      { answers: R_ANSWERS },
    );
    expect(full).toHaveLength(MAX_WHY_LINES);
  });

  it("hides the first-step line on request", () => {
    const lines = whyThisFits({ ...base, firstStepInstitution: "Moorpark College" }, rProfile, { showFirstStep: false });
    expect(lines.join(" ")).not.toContain("Moorpark College");
  });

  it("every top-3 card for any answer set leads with a line from the answers, in one to three short lines", () => {
    const ctFor = (slug: string): ExplainableCareerType => {
      const f = FIXTURE_CAREER_TYPES.find((c) => c.slug === slug)!;
      return {
        ...f,
        title: slug,
        training_years_min: 1,
        training_years_max: 2,
        firstStepInstitution: "Ventura College",
      };
    };
    const reasonOpeners = /^(You picked |You like |You said |You want |Your answers )/;
    for (const answers of randomAnswerSets(200)) {
      const result = scoreQuiz(answers, FIXTURE_CAREER_TYPES);
      const all = whyThisFitsForCards(result.top3.map(ctFor), result, answers);
      for (const lines of all) {
        expect(lines.length).toBeGreaterThanOrEqual(1);
        expect(lines.length).toBeLessThanOrEqual(MAX_WHY_LINES);
        expect(lines[0]).toMatch(reasonOpeners);
        expect(lines[0]).not.toMatch(/^You can start this path|openings a year/);
        for (const line of lines) {
          expect(line).not.toContain("!");
          expect(line.endsWith(".")).toBe(true);
          expect(line.length).toBeLessThanOrEqual(110);
        }
      }
      // Same institution on all three cards: it shows on none.
      expect(all.flat().join(" ")).not.toContain("Ventura College");
    }
  });
});

describe("first-step line across cards", () => {
  it("shows only when the institutions differ between the cards shown", () => {
    expect(showFirstStepLine(["Moorpark College", "Moorpark College", "Moorpark College"])).toBe(false);
    expect(showFirstStepLine(["Moorpark College", "Moorpark College", "Ventura College"])).toBe(true);
    expect(showFirstStepLine(["Moorpark College", null, null])).toBe(true);
    expect(showFirstStepLine(["Moorpark College"])).toBe(true);
  });

  it("whyThisFitsForCards applies the rule", () => {
    const same = whyThisFitsForCards(
      [
        { ...base, firstStepInstitution: "Moorpark College" },
        { ...base, slug: "y", firstStepInstitution: "Moorpark College" },
      ],
      rProfile,
    );
    expect(same.flat().join(" ")).not.toContain("Moorpark College");
    const differ = whyThisFitsForCards(
      [
        { ...base, firstStepInstitution: "Moorpark College" },
        { ...base, slug: "y", firstStepInstitution: "Ventura College" },
      ],
      rProfile,
    );
    expect(differ[0]).toContain("You can start this path at Moorpark College.");
    expect(differ[1]).toContain("You can start this path at Ventura College.");
  });
});

describe("resultsSentence", () => {
  it("names the top two interest areas", () => {
    expect(resultsSentence(rProfile)).toBe("Your answers lean toward hands-on and organized work.");
  });
});
