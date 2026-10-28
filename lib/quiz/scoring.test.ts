import { describe, expect, it } from "vitest";
import { QUESTIONS, QUESTION_COUNT, LIKERT_LABELS, BLOCKS } from "./questions";
import { computeScores, parseAnswers, scoreQuiz, topFive, EDUCATION_RANK } from "./scoring";
import { FIXTURE_CAREER_TYPES as CTS, buildAnswers, randomAnswerSets } from "./test-helpers";

const bySlug = new Map(CTS.map((ct) => [ct.slug, ct]));

describe("questions v1", () => {
  it("has 40 questions in three blocks: 24 interests, 8 work style, 8 practical", () => {
    expect(QUESTION_COUNT).toBe(40);
    expect(QUESTIONS.map((q) => q.id)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(QUESTIONS.filter((q) => q.block === "interests")).toHaveLength(24);
    expect(QUESTIONS.filter((q) => q.block === "work_style")).toHaveLength(8);
    expect(QUESTIONS.filter((q) => q.block === "practical")).toHaveLength(8);
    expect(BLOCKS.map((b) => b.name)).toEqual(["Interests", "Work style", "Practical"]);
  });

  it("loads each Block A dimension with four statements", () => {
    for (const d of ["r", "i", "a", "s", "e", "c"]) {
      expect(QUESTIONS.filter((q) => q.kind === "likert" && q.dimension === d)).toHaveLength(4);
    }
  });

  it("keeps the five scale labels fixed", () => {
    expect(LIKERT_LABELS).toEqual(["Not for me", "Probably not", "Maybe", "Sounds good", "Sounds great"]);
  });

  it("keeps copy short, plain and free of exclamation points", () => {
    for (const q of QUESTIONS) {
      const text = q.kind === "likert" ? q.statement : q.prompt;
      expect(text).not.toMatch(/!/);
      expect(text.length).toBeLessThanOrEqual(80);
      if (q.kind === "choice") {
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(q.options.length).toBeLessThanOrEqual(5);
        for (const o of q.options) expect(o.label.length).toBeLessThan(60);
      }
    }
  });
});

describe("parseAnswers", () => {
  it("rejects incomplete or out-of-range answers", () => {
    const good = buildAnswers();
    expect(() => parseAnswers(good)).not.toThrow();
    const missing = { ...good } as Record<number, unknown>;
    delete missing[12];
    expect(() => parseAnswers(missing)).toThrow();
    expect(() => parseAnswers({ ...good, 3: 6 })).toThrow();
    expect(() => parseAnswers({ ...good, 33: "E" })).toThrow(); // Q33 has only A to D
    expect(() => parseAnswers({ ...good, 34: "Z" })).toThrow();
  });
});

describe("computeScores", () => {
  it("is mean(Likert) - 3 on Block A with neutral other answers", () => {
    const scores = computeScores(
      buildAnswers({ interests: { r: 5, i: 1 }, practical: { 34: "C", 35: "A", 36: "D", 39: "A", 40: "C" } }),
    );
    // Q36 D adds s+1, e+1; Q39 A adds r+1, s+1; Q40 C adds s+1, e+1; all scaled by 0.5.
    expect(scores.interest.r).toBeCloseTo(2 + 0.5);
    expect(scores.interest.i).toBeCloseTo(-2);
    expect(scores.interest.s).toBeCloseTo(0 + 1.5);
    expect(scores.interest.e).toBeCloseTo(0 + 1);
  });

  it("applies Block B loads per point above 3, scaled by 0.5", () => {
    const base = computeScores(buildAnswers());
    const leader = computeScores(buildAnswers({ workStyle: { 28: 5 } }));
    expect(leader.interest.e - base.interest.e).toBeCloseTo(1 * 2 * 0.5);
    const lowLeader = computeScores(buildAnswers({ workStyle: { 28: 1 } }));
    expect(lowLeader.interest.e).toBeCloseTo(base.interest.e);
  });

  it("sets the practical signals", () => {
    const s = computeScores(
      buildAnswers({ workStyle: { 29: 4 }, practical: { 33: "C", 34: "A", 36: "A", 37: "B", 38: "A", 39: "B" } }),
    ).signals;
    expect(s).toMatchObject({
      eduMax: 0,
      paidTrainingPref: true,
      settingPref: "field",
      excludedSetting: "clinic_classroom",
      region: "east",
      currentStatus: "working",
      startHorizon: "now",
    });
  });

  it("derives routine from Q25, Q35 and Q40", () => {
    expect(computeScores(buildAnswers({ workStyle: { 25: 5 }, practical: { 40: "A" } })).signals.routine).toBe(1);
    expect(computeScores(buildAnswers({ practical: { 40: "B" } })).signals.routine).toBe(-1);
    expect(computeScores(buildAnswers({ practical: { 35: "D", 40: "B" } })).signals.routine).toBe(0);
  });

  it("lets strong Block B leans outweigh the setting question only when they add up", () => {
    const deskButOutdoorsy = computeScores(buildAnswers({ workStyle: { 30: 5, 26: 5 }, practical: { 36: "C" } }));
    // office 2 (Q36) vs field 1*2 + 0.5*2 = 3
    expect(deskButOutdoorsy.signals.settingPref).toBe("field");
    expect(computeScores(buildAnswers({ practical: { 36: "C" } })).signals.settingPref).toBe("office");
  });

  it("produces a unit user vector with negatives floored at 0", () => {
    const { user } = computeScores(buildAnswers({ interests: { r: 5, i: 1, a: 1, s: 1, e: 1, c: 1 }, practical: { 36: "E" } }));
    expect(user.i).toBe(0);
    const length = Math.sqrt(Object.values(user).reduce((s, v) => s + v * v, 0));
    expect(length).toBeCloseTo(1, 5);
  });
});

describe("scoreQuiz", () => {
  it("all-R profile returns trades first", () => {
    const answers = buildAnswers({
      interests: { r: 5 },
      interestDefault: 1,
      practical: { 34: "B", 35: "A", 36: "A", 39: "B", 40: "A" },
    });
    const result = scoreQuiz(answers, CTS);
    const trades = ["fixture-electrical-trade", "fixture-machining", "fixture-trucking"];
    expect(trades).toContain(result.top3[0]);
    expect(result.top3.every((s) => trades.includes(s))).toBe(true);
  });

  it("all-S profile with no blood still never shows clinic settings in the top 3 or top five", () => {
    const answers = buildAnswers({ interests: { s: 5 }, interestDefault: 1, practical: { 39: "B", 36: "B" } });
    const result = scoreQuiz(answers, CTS);
    for (const slug of [...result.top3, ...topFive(result)]) {
      expect(bySlug.get(slug)?.setting).not.toBe("clinic_classroom");
    }
    const nursing = result.ranked.find((r) => r.slug === "fixture-nursing");
    expect(nursing?.factors).toContain("excluded_setting");
  });

  it("edu_max 0 never places a graduate-level type in the top 3 unless fit > 0.95", () => {
    let checked = 0;
    for (const answers of randomAnswerSets(600, 7)) {
      answers[34] = "A";
      const result = scoreQuiz(answers, CTS);
      for (const slug of result.top3) {
        if (bySlug.get(slug)?.education_level === "graduate") {
          expect(result.ranked.find((r) => r.slug === slug)!.baseFit).toBeGreaterThan(0.95);
        }
      }
      checked++;
    }
    expect(checked).toBe(600);
  });

  it("still lets a near-perfect interest match for a graduate type into the top 3", () => {
    const solo = [
      { ...CTS[5]!, riasec: { r: 0.1, i: 7, a: 0.1, s: 0.1, e: 0.1, c: 0.1 } },
      ...CTS.filter((c) => c.education_level !== "graduate"),
    ];
    const result = scoreQuiz(buildAnswers({ interests: { i: 5 }, interestDefault: 1, practical: { 34: "A", 35: "C", 36: "C", 39: "C", 40: "B" } }), solo);
    const grad = result.ranked.find((r) => r.slug === "fixture-research-scientist")!;
    expect(grad.baseFit).toBeGreaterThan(0.95);
    expect(result.top3).toContain("fixture-research-scientist");
  });

  it("tags types above the taker's education with more_school and down-weights them by 0.6", () => {
    const result = scoreQuiz(buildAnswers({ practical: { 34: "B" } }), CTS);
    const grad = result.ranked.find((r) => r.slug === "fixture-physician")!;
    expect(grad.moreSchool).toBe(true);
    expect(grad.factors).toContain("more_school");
    const cert = result.ranked.find((r) => r.slug === "fixture-machining")!;
    expect(cert.moreSchool).toBe(false);
    expect(EDUCATION_RANK.graduate).toBeGreaterThan(EDUCATION_RANK.certificate);
  });

  it("identical answers produce identical results", () => {
    for (const answers of randomAnswerSets(50, 99)) {
      expect(scoreQuiz({ ...answers }, CTS)).toEqual(scoreQuiz({ ...answers }, [...CTS].reverse()));
    }
  });

  it("skips unpublished types and types without riasec", () => {
    const result = scoreQuiz(buildAnswers({ interests: { r: 5 }, interestDefault: 1 }), CTS);
    const slugs = result.ranked.map((r) => r.slug);
    expect(slugs).not.toContain("fixture-unpublished");
    expect(slugs).not.toContain("fixture-no-riasec");
  });

  it("picks 3 more from industries not in the top 3 where possible", () => {
    for (const answers of randomAnswerSets(100, 3)) {
      const result = scoreQuiz(answers, CTS);
      expect(result.top3).toHaveLength(3);
      expect(result.more).toHaveLength(3);
      expect(new Set([...result.top3, ...result.more]).size).toBe(6);
      const topIndustries = new Set(result.top3.map((s) => bySlug.get(s)!.industry));
      const outside = result.ranked.filter((r) => !result.top3.includes(r.slug) && !topIndustries.has(r.industry));
      const expectedOutside = Math.min(3, outside.length);
      expect(result.more.filter((s) => !topIndustries.has(bySlug.get(s)!.industry)).length).toBe(expectedOutside);
    }
  });

  it("breaks fit ties by openings_annual desc", () => {
    const twins = [
      { ...CTS[0]!, slug: "twin-few", openings_annual: 10 },
      { ...CTS[0]!, slug: "twin-many", openings_annual: 500 },
      { ...CTS[0]!, slug: "twin-unknown", openings_annual: null },
    ];
    const result = scoreQuiz(buildAnswers(), twins);
    expect(result.ranked.map((r) => r.slug)).toEqual(["twin-many", "twin-few", "twin-unknown"]);
  });

  it("scores are reproducible from answers alone (regression fixture)", () => {
    const answers = buildAnswers({
      interests: { r: 4, i: 5, a: 2, s: 3, e: 1, c: 4 },
      workStyle: { 25: 4, 26: 2, 27: 3, 28: 5, 29: 4, 30: 1, 31: 3, 32: 5 },
      practical: { 33: "B", 34: "D", 35: "C", 36: "C", 37: "A", 38: "B", 39: "D", 40: "B" },
    });
    const result = scoreQuiz(answers, CTS);
    expect({ scores: result.scores, top3: result.top3, more: result.more, topDimensions: result.topDimensions }).toMatchSnapshot();
  });
});
