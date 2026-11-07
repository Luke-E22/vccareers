import { describe, expect, it } from "vitest";
import {
  NOT_PUBLISHED,
  ONET_ATTRIBUTION,
  becomePhrase,
  careerMetaDescription,
  careerSourceLines,
  careerStats,
  educationLabel,
  formatTrainingTime,
  howToBecomeTitle,
  indefiniteArticle,
  isFieldTitle,
  ogPayLine,
  payCalloutBody,
  payRangeText,
  sourcePublisher,
  titleInSentence,
  withArticle,
} from "./format";

describe("formatTrainingTime", () => {
  it("formats ranges and single values in years", () => {
    expect(formatTrainingTime(5, 6)).toBe("5 to 6 yrs");
    expect(formatTrainingTime(4, 4)).toBe("4 yrs");
    expect(formatTrainingTime(4, 4.5)).toBe("4 to 4.5 yrs");
    expect(formatTrainingTime(1, 1)).toBe("1 yr");
  });
  it("spells years out in the long form", () => {
    expect(formatTrainingTime(5, 6, { long: true })).toBe("5 to 6 years");
    expect(formatTrainingTime(1, 1, { long: true })).toBe("1 year");
    expect(formatTrainingTime(0.1, 0.5, { long: true })).toBe("Under 1 year");
  });
  it("says Up to when you can start with no more school", () => {
    expect(formatTrainingTime(0, 4)).toBe("Up to 4 yrs");
    expect(formatTrainingTime(0, 1)).toBe("Up to 1 yr");
  });
  it("gives months for a short minimum", () => {
    expect(formatTrainingTime(0.5, 2)).toBe("6 months to 2 yrs");
    expect(formatTrainingTime(0.1, 1)).toBe("1 month to 1 yr");
  });
  it("never claims more precision than the data under a year", () => {
    expect(formatTrainingTime(0.1, 0.2)).toBe("Under 3 months");
    expect(formatTrainingTime(0, 0.1)).toBe("Under 3 months");
    expect(formatTrainingTime(0.5, 0.75)).toBe("Under 1 yr");
  });
  it("handles one missing bound and returns null when both are missing", () => {
    expect(formatTrainingTime(null, 2)).toBe("2 yrs");
    expect(formatTrainingTime(3, null)).toBe("3 yrs");
    expect(formatTrainingTime(null, null)).toBeNull();
  });
});

describe("titles and articles", () => {
  it("lowercases the first word unless it is an acronym", () => {
    expect(titleInSentence("Registered nurse")).toBe("registered nurse");
    expect(titleInSentence("CNC machinist")).toBe("CNC machinist");
    expect(titleInSentence("Truck driver (CDL)")).toBe("truck driver (CDL)");
  });
  it("picks a or an by sound", () => {
    expect(indefiniteArticle("electrician")).toBe("an");
    expect(indefiniteArticle("account manager")).toBe("an");
    expect(indefiniteArticle("registered nurse")).toBe("a");
    expect(indefiniteArticle("CNC machinist")).toBe("a");
    expect(indefiniteArticle("RN")).toBe("an");
    expect(withArticle("Elementary school teacher")).toBe("an elementary school teacher");
  });
  it("tells a field of work from a person", () => {
    expect(isFieldTitle("Warehouse operations")).toBe(true);
    expect(isFieldTitle("Sales representative")).toBe(false);
    expect(isFieldTitle("Truck driver (CDL)")).toBe(false);
    expect(isFieldTitle("Recruiter")).toBe(false);
    expect(becomePhrase("Warehouse operations")).toBe("work in warehouse operations");
    expect(becomePhrase("Accountant")).toBe("become an accountant");
  });
  it("writes the page title for the target query", () => {
    expect(howToBecomeTitle("Electrician")).toBe("How to become an electrician in Ventura County");
    expect(howToBecomeTitle("CNC machinist")).toBe("How to become a CNC machinist in Ventura County");
    expect(howToBecomeTitle("Warehouse operations")).toBe("How to work in warehouse operations in Ventura County");
  });
});

describe("careerMetaDescription", () => {
  it("adds what the page covers when it fits in 160 characters", () => {
    const d = careerMetaDescription("Electricians install wiring.");
    expect(d).toBe("Electricians install wiring. See local pay, the steps to get there and who hires here.");
    expect(d.length).toBeLessThanOrEqual(160);
  });
  it("keeps a long summary as is", () => {
    const summary = "x".repeat(150);
    expect(careerMetaDescription(summary)).toBe(summary);
  });
});

const ELECTRICIAN = {
  median_pay_annual: 66597,
  entry_pay_annual: 60259,
  openings_annual: 151,
  training_years_min: 5,
  training_years_max: 6,
  pay_source:
    "California EDD LMI, OEWS, Oxnard-Thousand Oaks-Ventura MSA, 2026 1st Quarter wages (May 2025 employment), SOC 47-2111 Electricians; entry pay is the 25th percentile",
  pay_as_of: "2026-03-31",
  openings_source:
    "California EDD LMI, Long-Term Occupational Employment Projections 2023-2033, Ventura County, SOC 47-2111 Electricians",
  openings_as_of: "2023-01-01",
};

describe("careerStats", () => {
  it("formats the four stats and labels entry pay as the 25th percentile", () => {
    expect(careerStats(ELECTRICIAN)).toEqual([
      { label: "Median pay a year", value: "$66,597" },
      { label: "Entry pay a year (25th percentile)", value: "$60,259" },
      { label: "Openings a year", value: "151" },
      { label: "Training time", value: "5 to 6 years" },
    ]);
  });
  it("leaves every missing figure null, never a guess", () => {
    const stats = careerStats({
      median_pay_annual: null,
      entry_pay_annual: null,
      openings_annual: null,
      training_years_min: null,
      training_years_max: null,
    });
    expect(stats.map((s) => s.value)).toEqual([null, null, null, null]);
    expect(NOT_PUBLISHED).toBe("Not published");
  });
});

describe("source lines", () => {
  it("gives each source with its as-of month", () => {
    expect(careerSourceLines(ELECTRICIAN)).toEqual([
      `Pay: ${ELECTRICIAN.pay_source}. As of Mar 2026.`,
      `Openings: ${ELECTRICIAN.openings_source}. As of Jan 2023.`,
    ]);
  });
  it("skips a source that is missing", () => {
    expect(careerSourceLines({ ...ELECTRICIAN, pay_source: null, pay_as_of: null })).toHaveLength(1);
  });
  it("names the publisher for the Callout", () => {
    expect(sourcePublisher(ELECTRICIAN.pay_source)).toBe("California EDD LMI, OEWS");
    expect(sourcePublisher(null)).toBeNull();
  });
  it("explains medians with the source, or says none is published", () => {
    expect(payCalloutBody(ELECTRICIAN)).toBe(
      "Half the people in this job in Ventura County earn more than the median and half earn less. Source: California EDD LMI, OEWS, as of Mar 2026.",
    );
    const none = payCalloutBody({ median_pay_annual: null, pay_source: ELECTRICIAN.pay_source, pay_as_of: null });
    expect(none).toBe("No county median is published for this job yet, so we show none. Source: California EDD LMI, OEWS.");
    expect(payCalloutBody(ELECTRICIAN).length).toBeLessThan(200);
  });
});

describe("small formatters", () => {
  it("labels education levels", () => {
    expect(educationLabel("bachelor")).toBe("Four-year degree");
    expect(educationLabel("high_school")).toBe("High school diploma");
  });
  it("formats public job pay ranges", () => {
    expect(payRangeText(52000, 78000)).toBe("$52,000 to $78,000 a year");
    expect(payRangeText(52000, 52000)).toBe("$52,000 a year");
    expect(payRangeText(52000, null)).toBe("From $52,000 a year");
    expect(payRangeText(null, 78000)).toBe("Up to $78,000 a year");
    expect(payRangeText(null, null)).toBeNull();
  });
  it("writes the OG pay line only with a median", () => {
    expect(ogPayLine(66597)).toBe("$66,597 median pay in Ventura County");
    expect(ogPayLine(null)).toBeNull();
  });
  it("carries the O*NET attribution word for word", () => {
    expect(ONET_ATTRIBUTION).toContain("O*NET 31.0 Database");
    expect(ONET_ATTRIBUTION).toContain("venturacountycareers.com has modified all or some of this information.");
  });
});
