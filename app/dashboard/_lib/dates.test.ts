import { describe, expect, it } from "vitest";
import { formatDay, formatOpensOn, isoDay, parsePacificLocal, periodLabel, toPacificLocalInput } from "./dates";

describe("Pacific wall-clock conversion", () => {
  it("reads datetime-local values in Pacific time across DST", () => {
    expect(parsePacificLocal("2026-10-28T09:30")?.toISOString()).toBe("2026-10-28T16:30:00.000Z"); // PDT
    expect(parsePacificLocal("2026-11-14T18:00")?.toISOString()).toBe("2026-11-15T02:00:00.000Z"); // PST
    expect(parsePacificLocal("2026-11-01T00:30")?.toISOString()).toBe("2026-11-01T07:30:00.000Z"); // before the fall-back hour
    expect(parsePacificLocal("2027-03-14T12:00")?.toISOString()).toBe("2027-03-14T19:00:00.000Z"); // DST start day, PDT
  });

  it("rejects values that are not real dates", () => {
    for (const bad of ["", "2026-02-30T10:00", "2026-13-01T10:00", "2026-10-28", "tomorrow", "2026-10-28T24:00"]) {
      expect(parsePacificLocal(bad), bad).toBeNull();
    }
  });

  it("round-trips a saved instant back into the input", () => {
    expect(toPacificLocalInput("2026-11-15T02:00:00.000Z")).toBe("2026-11-14T18:00");
    expect(toPacificLocalInput(null)).toBe("");
  });
});

describe("labels", () => {
  it("formats days and the next period in Pacific time", () => {
    expect(formatDay("2026-11-01T03:00:00Z")).toBe("Oct 31, 2026");
    expect(isoDay("2026-11-01T03:00:00Z")).toBe("2026-10-31");
    const now = new Date("2026-10-28T18:00:00Z");
    expect(formatOpensOn(new Date("2026-11-01T07:00:00Z"), now)).toBe("Sunday, November 1");
    expect(formatOpensOn(new Date("2027-01-01T08:00:00Z"), now)).toBe("Friday, January 1, 2027");
  });

  it("puts period keys in words", () => {
    expect(periodLabel("2026-W44")).toBe("Week 44, 2026");
    expect(periodLabel("2026-10")).toBe("October 2026");
    expect(periodLabel("2026-Q4")).toBe("Q4 2026");
    expect(periodLabel("2026")).toBe("2026");
    expect(periodLabel(null)).toBeNull();
  });
});
