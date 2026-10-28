import { describe, expect, it } from "vitest";
import { formatTrainingYears, formatUsd, formatUsdShort, formatMonthYear } from "./format";

describe("format", () => {
  it("keeps null as null", () => {
    expect(formatUsd(null)).toBeNull();
    expect(formatUsdShort(undefined)).toBeNull();
    expect(formatTrainingYears(null, null)).toBeNull();
  });
  it("formats money", () => {
    expect(formatUsd(84300)).toBe("$84,300");
    expect(formatUsdShort(124400)).toBe("$124k");
  });
  it("formats training time", () => {
    expect(formatTrainingYears(2, 2)).toBe("2 yrs");
    expect(formatTrainingYears(1, 2)).toBe("1 to 2 yrs");
    expect(formatTrainingYears(0, 0.5)).toBe("Under 1 yr");
    expect(formatTrainingYears(1, 1)).toBe("1 yr");
  });
  it("formats as-of dates", () => {
    expect(formatMonthYear("2025-03-31")).toBe("Mar 2025");
  });
});
