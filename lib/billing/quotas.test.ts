import { describe, expect, it } from "vitest";
import { isoWeek, nextPeriodStart, periodKey, quotaState, remainingLine } from "./quotas";

const at = (iso: string) => new Date(iso);

describe("period keys (Pacific time)", () => {
  it("formats each cadence", () => {
    const d = at("2026-10-28T19:00:00Z"); // Wed Oct 28 2026, noon Pacific
    expect(periodKey("annual", d)).toBe("2026");
    expect(periodKey("quarterly", d)).toBe("2026-Q4");
    expect(periodKey("monthly", d)).toBe("2026-10");
    expect(periodKey("weekly", d)).toBe("2026-W44");
  });

  it("uses Pacific, not UTC, at month boundaries", () => {
    // 2026-11-01 03:00 UTC is still Oct 31 in Pacific time.
    expect(periodKey("monthly", at("2026-11-01T03:00:00Z"))).toBe("2026-10");
    expect(periodKey("monthly", at("2026-11-01T08:00:00Z"))).toBe("2026-11");
  });

  it("computes ISO weeks across year ends", () => {
    expect(isoWeek({ year: 2026, month: 12, day: 31 })).toEqual({ year: 2026, week: 53 });
    expect(isoWeek({ year: 2027, month: 1, day: 4 })).toEqual({ year: 2027, week: 1 });
    expect(isoWeek({ year: 2024, month: 12, day: 30 })).toEqual({ year: 2025, week: 1 });
  });
});

describe("next period start", () => {
  it("is the first instant of the next period in Pacific time", () => {
    const d = at("2026-10-28T19:00:00Z");
    expect(nextPeriodStart("month", d).toISOString()).toBe("2026-11-01T07:00:00.000Z"); // PDT
    expect(nextPeriodStart("quarter", d).toISOString()).toBe("2027-01-01T08:00:00.000Z"); // PST
    expect(nextPeriodStart("year", d).toISOString()).toBe("2027-01-01T08:00:00.000Z");
    expect(nextPeriodStart("week", d).toISOString()).toBe("2026-11-02T08:00:00.000Z"); // Monday, after DST ends Nov 1
  });

  it("handles the day DST starts", () => {
    // DST starts Sunday 2027-03-14; April 1 is PDT and March 1 is PST.
    expect(nextPeriodStart("month", at("2027-03-20T19:00:00Z")).toISOString()).toBe("2027-04-01T07:00:00.000Z");
    expect(nextPeriodStart("month", at("2027-02-20T19:00:00Z")).toISOString()).toBe("2027-03-01T08:00:00.000Z");
  });
});

describe("quota (frozen time)", () => {
  const active = { tier: "monthly" as const, status: "active" as const, graceUntil: null };

  it("blocks a second Monthly post in the same month and reopens next month", () => {
    const first = quotaState({ ...active, now: at("2026-10-05T18:00:00Z"), publishedPeriodKeys: [] });
    expect(first.canPublish).toBe(true);
    expect(first.periodKey).toBe("2026-10");

    const second = quotaState({ ...active, now: at("2026-10-20T18:00:00Z"), publishedPeriodKeys: ["2026-10"] });
    expect(second.canPublish).toBe(false);
    expect(second.remaining).toBe(0);
    expect(second.reason).toBe("You've used this month's post.");
    expect(second.nextOpensAt.toISOString()).toBe("2026-11-01T07:00:00.000Z");

    const nextMonth = quotaState({ ...active, now: at("2026-11-01T08:00:00Z"), publishedPeriodKeys: ["2026-10"] });
    expect(nextMonth.canPublish).toBe(true);
  });

  it("does not roll unused posts over", () => {
    const s = quotaState({ ...active, now: at("2026-12-10T18:00:00Z"), publishedPeriodKeys: ["2026-12"] });
    expect(s.remaining).toBe(0);
  });

  it("allows past_due within grace only", () => {
    const grace = at("2026-10-30T00:00:00Z");
    expect(quotaState({ tier: "weekly", status: "past_due", graceUntil: grace, now: at("2026-10-29T00:00:00Z"), publishedPeriodKeys: [] }).canPublish).toBe(true);
    expect(quotaState({ tier: "weekly", status: "past_due", graceUntil: grace, now: at("2026-10-31T00:00:00Z"), publishedPeriodKeys: [] }).canPublish).toBe(false);
    expect(quotaState({ tier: "weekly", status: "lapsed", graceUntil: null, now: at("2026-10-29T00:00:00Z"), publishedPeriodKeys: [] }).canPublish).toBe(false);
  });

  it("writes the composer line", () => {
    const s = quotaState({ ...active, now: at("2026-10-05T18:00:00Z"), publishedPeriodKeys: [] });
    expect(remainingLine(s, "month")).toBe("1 of 1 post left this month");
  });
});
