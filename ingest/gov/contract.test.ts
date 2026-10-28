import { describe, expect, it } from "vitest";
import {
  ClassesFileSchema,
  PaySchema,
  PayVariantSchema,
  annualize,
  buildPay,
  periodsPerYear,
  roundCents,
  type ClassesFile,
  type GovClass,
} from "./contract";

describe("annualization", () => {
  it("multiplies by hours, 26 or 12 and rounds to cents", () => {
    expect(periodsPerYear("hourly")).toBe(2080);
    expect(periodsPerYear("hourly", 2912)).toBe(2912);
    expect(periodsPerYear("biweekly")).toBe(26);
    expect(periodsPerYear("monthly")).toBe(12);
    expect(periodsPerYear("annual")).toBe(1);
    // County: Accounting Assistant I, $23.000000 - $32.199938 hourly -> $47,840.00 - $66,975.87 (survey).
    expect(annualize(23, "hourly")).toBe(47840);
    expect(annualize(32.199938, "hourly")).toBe(66975.87);
    // County: APCD Air Pollution Control Officer, $7,011.424240 biweekly -> $182,297.03 (survey copy).
    expect(annualize(7011.42424, "biweekly")).toBe(182297.03);
    expect(annualize(4344.77, "monthly")).toBe(52137.24);
    // Fillmore fire rows: 2,912 hours.
    expect(annualize(25.5947, "hourly", 2912)).toBe(74531.77);
  });

  it("rounds half away from zero despite float error", () => {
    expect(roundCents(1.005)).toBe(1.01);
    expect(roundCents(2.675)).toBe(2.68);
    expect(roundCents(0.004)).toBe(0);
    expect(roundCents(-1.005)).toBe(-1.01);
    expect(() => roundCents(Number.NaN)).toThrow();
  });
});

describe("PaySchema", () => {
  it("accepts computed pay with steps", () => {
    const pay = buildPay({ min: 24.7413, max: 33.1558, unit: "hourly", steps: [24.7413, 26, 27.5, 29, 30.5, 31.8, 33.1558] });
    expect(pay.annual_min).toBe(51461.9);
    expect(pay.annual_basis).toBe("computed");
    expect(PaySchema.safeParse(pay).success).toBe(true);
  });

  it("accepts published annual figures within rounding of the computed ones", () => {
    // Fillmore Firefighter: $25.5947/h x 2912 = 74,531.77 computed; the schedule prints 74,531.81.
    const pay = buildPay({ min: 25.5947, max: 34.2994, unit: "hourly", hours_per_year: 2912, published_annual: { min: 74531.81, max: 99879.75 } });
    expect(pay.annual_basis).toBe("published");
    expect(PaySchema.safeParse(pay).success).toBe(true);
  });

  it("rejects inconsistent or implausible pay", () => {
    const base = buildPay({ min: 20, max: 30, unit: "hourly" });
    const bad = [
      { ...base, annual_min: 41600.01 },
      { ...base, min: 31 },
      { ...base, max: 90, annual_max: annualize(90, "hourly") }, // 4.5x spread: a typo
      { ...base, min: 0, annual_min: 0 },
      buildPay({ min: 62691.2, max: 842981.6, unit: "annual" }), // Moorpark NEOGOV typo
      { ...base, steps: [20, 25] }, // last step != max
      { ...base, steps: [20, 28, 26, 30] }, // decreasing
      { ...base, annual_basis: "published" as const, annual_min: 50000 },
      { ...base, effective_from: "7/1/2026" },
    ];
    for (const p of bad) expect(PaySchema.safeParse(p).success, JSON.stringify(p)).toBe(false);
  });

  it("requires provenance on pay variants", () => {
    const pay = buildPay({ min: 20, max: 30, unit: "hourly", effective_from: "2027-01-02" });
    expect(PayVariantSchema.safeParse({ ...pay, bargaining_unit: "Management", label: "From 1/2/2027", source_document_id: "doc", raw_row: "row" }).success).toBe(true);
    expect(PayVariantSchema.safeParse({ ...pay, bargaining_unit: null, label: "x" }).success).toBe(false);
  });
});

function sampleClass(overrides: Partial<GovClass> = {}): GovClass {
  return {
    key: "00403",
    title: "Accounting Assistant I",
    title_normalized: "accounting assistant 1",
    confidential: false,
    class_code: "00403",
    range_code: null,
    bargaining_unit: null,
    union_code: "UPC",
    flsa_status: "non_exempt",
    at_will: false,
    employment_type: "full_time",
    pay: buildPay({ min: 23, max: 32.199938, unit: "hourly" }),
    pay_variants: [],
    source_document_id: "classsalary",
    raw_row: "00403 Accounting Assistant I UPC N $23.000000 $32.199938 $3,986.67 $5,581.32 $47,840.00 $66,975.87",
    class_spec_url: "https://www.governmentjobs.com/careers/ventura/classspecs?keywords=Accounting%20Assistant%20I",
    openings_url: "https://www.governmentjobs.com/careers/ventura?keywords=Accounting%20Assistant%20I",
    caveats: [],
    ...overrides,
  };
}

function sampleFile(classes: GovClass[] = [sampleClass()]): ClassesFile {
  return {
    agency: {
      slug: "county-of-ventura",
      name: "County of Ventura",
      kind: "county",
      employer_slug: "county-of-ventura",
      hr_url: "https://hr.venturacounty.gov/",
      jobs_url: "https://www.governmentjobs.com/careers/ventura",
      platform: "neogov",
      neogov_slug: "ventura",
      class_specs_url: "https://www.governmentjobs.com/careers/ventura/classspecs",
      pay_schedule_page_url: "https://hr.venturacounty.gov/classification-compensation",
      access: "auto",
      reuse_status: "own_docs_ok",
    },
    source_documents: [
      {
        id: "classsalary",
        kind: "pay_schedule",
        url: "http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf",
        access_method: "auto",
        retrieved_at: "2026-10-27T20:00:00.000Z",
        sha256: "a".repeat(64),
        bytes: 416402,
        effective_date: "2026-09-13",
        adopted_date: null,
        adoption_ref: null,
        adoption_url: null,
        status: "hr_report",
        notes: "Pay Period 2026-20",
      },
    ],
    classes,
    generated_at: "2026-10-27T20:00:00.000Z",
    parser: { name: "test", version: "0.1.0" },
    counts: { classes: classes.length, with_pay: classes.filter((c) => c.pay).length, skipped: 0 },
    confirm: [],
  };
}

describe("ClassesFileSchema", () => {
  it("accepts a valid file", () => {
    const result = ClassesFileSchema.safeParse(sampleFile([sampleClass(), sampleClass({ key: "00404", class_code: "00404", pay: null })]));
    expect(result.error?.issues).toBeUndefined();
  });

  it("rejects duplicate keys, unknown documents and wrong counts", () => {
    const dupKeys = sampleFile([sampleClass(), sampleClass()]);
    expect(ClassesFileSchema.safeParse(dupKeys).success).toBe(false);

    const unknownDoc = sampleFile([sampleClass({ source_document_id: "other" })]);
    expect(ClassesFileSchema.safeParse(unknownDoc).success).toBe(false);

    const wrongCounts = { ...sampleFile(), counts: { classes: 1, with_pay: 0, skipped: 0 } };
    expect(ClassesFileSchema.safeParse(wrongCounts).success).toBe(false);

    const badVariantDoc = sampleFile([
      sampleClass({
        pay_variants: [{ ...buildPay({ min: 22, max: 31, unit: "hourly" }), bargaining_unit: null, label: "FY 25/26", source_document_id: "nope", raw_row: "r" }],
      }),
    ]);
    expect(ClassesFileSchema.safeParse(badVariantDoc).success).toBe(false);
  });

  it("rejects malformed fields", () => {
    const cases: Partial<GovClass>[] = [
      { key: "Accounting Assistant" },
      { raw_row: "" },
      { class_spec_url: "ftp://example.com/spec" },
      { employment_type: "contract" as never },
      { caveats: ["made_up" as never] },
      { caveats: ["single_incumbent", "court_position"] }, // not sorted
      { caveats: ["court_position", "court_position"] }, // not unique
    ];
    for (const c of cases) expect(ClassesFileSchema.safeParse(sampleFile([sampleClass(c)])).success, JSON.stringify(c)).toBe(false);
    expect(ClassesFileSchema.safeParse({ ...sampleFile(), parser: { name: "x", version: "1" } }).success).toBe(false);
    expect(ClassesFileSchema.safeParse({ ...sampleFile(), source_documents: [] }).success).toBe(false);
  });

  it("strips fields that are not in the contract", () => {
    const withExtra = { ...sampleFile(), employee_names: ["x"] };
    const parsed = ClassesFileSchema.parse(withExtra);
    expect("employee_names" in parsed).toBe(false);
  });
});
