import { describe, expect, it } from "vitest";
import { resultsSentence, whyThisFits } from "./explain";
import { scoreQuiz } from "./scoring";
import { FIXTURE_CAREER_TYPES, buildAnswers } from "./test-helpers";

const rProfile = scoreQuiz(buildAnswers({ interests: { r: 5, c: 4 }, interestDefault: 1, practical: { 36: "A" } }), FIXTURE_CAREER_TYPES);

describe("whyThisFits", () => {
  const base = { slug: "x", title: "Electrician", riasec: { r: 6.5, i: 3.5, a: 1.5, s: 2, e: 2.5, c: 3.5 } };

  it("adds a line for each top-two dimension the type scores 5+ on", () => {
    const lines = whyThisFits({ ...base, median_pay_annual: null, openings_annual: null }, rProfile);
    expect(lines).toEqual(["You picked hands-on work, and this job is hands-on most of the day."]);
  });

  it("names the institution of the first pathway step", () => {
    const lines = whyThisFits({ ...base, median_pay_annual: null, openings_annual: null, firstStepInstitution: "Ventura College" }, rProfile);
    expect(lines).toContain("You can start this path at Ventura College.");
  });

  it("adds pay or openings only when the data exists, and never more than three lines", () => {
    const withPay = whyThisFits({ ...base, median_pay_annual: 81234, openings_annual: 120, firstStepInstitution: "Oxnard College" }, rProfile);
    expect(withPay).toHaveLength(3);
    expect(withPay[2]).toBe("Median pay in Ventura County is $81,234 a year.");
    const withOpenings = whyThisFits({ ...base, median_pay_annual: null, openings_annual: 1200 }, rProfile);
    expect(withOpenings.at(-1)).toBe("About 1,200 openings a year in Ventura County.");
    const none = whyThisFits({ ...base, riasec: null, median_pay_annual: null, openings_annual: null }, rProfile);
    expect(none).toEqual([]);
  });
});

describe("resultsSentence", () => {
  it("names the top two interest areas", () => {
    expect(resultsSentence(rProfile)).toBe("Your answers lean toward hands-on and organized work.");
  });
});
