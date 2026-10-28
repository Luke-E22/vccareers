import { describe, expect, it } from "vitest";
import { applyCaveats, californiaDate, classCaveats, isFlatRate, stateMinimumWage } from "./caveats";
import { buildPay, type GovClass } from "./contract";

function cls(over: Partial<GovClass>): GovClass {
  return {
    key: "x",
    title: "X",
    title_normalized: "x",
    confidential: false,
    class_code: null,
    range_code: null,
    bargaining_unit: null,
    union_code: null,
    flsa_status: null,
    at_will: null,
    employment_type: "unknown",
    pay: buildPay({ min: 20, max: 25, unit: "hourly" }),
    pay_variants: [],
    source_document_id: "doc",
    raw_row: "X",
    class_spec_url: null,
    openings_url: null,
    caveats: [],
    ...over,
  };
}

describe("stateMinimumWage", () => {
  it("picks the rate in effect on the date", () => {
    expect(stateMinimumWage("2025-12-31")?.hourly).toBe(16.5);
    expect(stateMinimumWage("2026-01-01")?.hourly).toBe(16.9);
    expect(stateMinimumWage("2023-06-01")).toBeNull();
  });
  it("uses the California calendar date", () => {
    expect(californiaDate(new Date("2026-01-01T07:00:00.000Z"))).toBe("2025-12-31");
    expect(californiaDate(new Date("2026-01-01T09:00:00.000Z"))).toBe("2026-01-01");
  });
});

describe("classCaveats", () => {
  it("flags a step 1 below the minimum wage, never changing the pay", () => {
    const low = cls({ pay: buildPay({ min: 16.5, max: 18, unit: "hourly" }) });
    expect(classCaveats(low, "2026-10-28")).toEqual(["below_state_minimum_wage"]);
    expect(classCaveats(low, "2025-10-28")).toEqual([]);
    expect(classCaveats(cls({ pay: buildPay({ min: 16.9, max: 18, unit: "hourly" }) }), "2026-10-28")).toEqual([]);
    // Salaried rows are compared on annual_min / hours_per_year.
    expect(classCaveats(cls({ pay: buildPay({ min: 34000, max: 40000, unit: "annual" }) }), "2026-10-28")).toEqual(["below_state_minimum_wage"]);
  });

  it("marks annual figures of non-full-time hourly classes as full-time equivalents", () => {
    for (const t of ["part_time", "seasonal", "temporary", "per_diem", "volunteer"] as const) {
      expect(classCaveats(cls({ employment_type: t }), "2026-10-28")).toEqual(["annual_is_full_time_equivalent"]);
    }
    expect(classCaveats(cls({ employment_type: "unknown" }), "2026-10-28")).toEqual([]);
    expect(classCaveats(cls({ employment_type: "part_time", pay: buildPay({ min: 50000, max: 60000, unit: "annual" }) }), "2026-10-28")).toEqual([]);
  });

  it("flags elected and head-of-agency classes at one flat rate, and court positions", () => {
    const flat = buildPay({ min: 10266.67, max: 10266.67, unit: "biweekly" });
    expect(classCaveats(cls({ title_normalized: "assessor", pay: flat }), "2026-10-28")).toEqual(["single_incumbent"]);
    expect(classCaveats(cls({ title_normalized: "city manager", pay: buildPay({ min: 100, max: 130, unit: "hourly" }) }), "2026-10-28")).toEqual([]);
    expect(classCaveats(cls({ title_normalized: "assistant sheriff", pay: flat }), "2026-10-28")).toEqual([]);
    // A monthly stipend is not compared with the minimum wage.
    expect(classCaveats(cls({ title_normalized: "mayor and council members", pay: buildPay({ min: 988, max: 988, unit: "monthly" }) }), "2026-10-28")).toEqual(["single_incumbent"]);
    expect(classCaveats(cls({ title_normalized: "superior court judge", pay: flat }), "2026-10-28")).toEqual(["court_position"]);
  });

  it("keeps parser caveats", () => {
    expect(classCaveats(cls({ caveats: ["annual_is_full_time_equivalent"] }), "2026-10-28")).toEqual(["annual_is_full_time_equivalent"]);
  });

  it("treats a class with no pay rows as not flat", () => {
    expect(isFlatRate(cls({ pay: null }))).toBe(false);
  });
});

describe("applyCaveats", () => {
  it("adds one [CONFIRM] line per kind", () => {
    const out = applyCaveats(
      [
        cls({ key: "a", title: "Intern", pay: buildPay({ min: 16.64, max: 16.64, unit: "hourly" }) }),
        cls({ key: "b", title: "Sheriff", title_normalized: "sheriff", class_code: "01760", pay: buildPay({ min: 14240.3, max: 14240.3, unit: "biweekly" }) }),
      ],
      new Date("2026-10-28T12:00:00.000Z"),
    );
    expect(out.classes.map((c) => c.caveats)).toEqual([["below_state_minimum_wage"], ["single_incumbent"]]);
    expect(out.confirm).toHaveLength(2);
    expect(out.confirm[0]).toMatch(/^\[CONFIRM: step 1 is below the California minimum wage \(\$16\.90 an hour from 2026-01-01.*Intern \(\$16\.64\/hr\)/);
    expect(out.confirm[1]).toMatch(/01760 Sheriff/);
  });
});
