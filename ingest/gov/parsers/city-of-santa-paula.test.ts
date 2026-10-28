import { beforeAll, describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema, GovClassSchema, type ClassesFile, type GovClass } from "../contract";
import type { FetchedSource } from "../fetch";
import { sourceDocument, type ParserContext } from "../parser";
import { buildClassesFile } from "../runner";
import {
  PRIOR_YEAR_LABEL,
  SANTA_PAULA_DOCS,
  buildSantaPaulaClasses,
  parseSantaPaulaSchedule,
  santaPaulaParser,
  santaPaulaRowPay,
  statusFromHeading,
  type SantaPaulaRow,
} from "./city-of-santa-paula";
import { SANTA_PAULA_FY2526_ITEMS, SANTA_PAULA_FY2627_ITEMS } from "./fixtures/city-of-santa-paula-items";
import { PARSERS } from "./index";
import { findCachedSource } from "./valley-common";

const agency = getAgency("city-of-santa-paula");
const now = new Date("2026-10-28T12:00:00.000Z");
const LABEL = "FY 26/27 (proposed)";

function byKey(classes: readonly GovClass[], key: string): GovClass {
  const c = classes.find((x) => x.key === key);
  if (!c) throw new Error(`no class ${key}`);
  return c;
}

describe("parseSantaPaulaSchedule (fixture rows)", () => {
  const fy2526 = parseSantaPaulaSchedule(SANTA_PAULA_FY2526_ITEMS);
  const fy2627 = parseSantaPaulaSchedule(SANTA_PAULA_FY2627_ITEMS);

  it("reads the heading, the unexplained header row and every row", () => {
    expect(fy2526.heading).toBe("FY 25/26 Salary Schedule");
    expect(fy2627.heading).toBe("Proposed 10.1.25 FY 26/27 Salary Schedule");
    expect(fy2526.preamble[0]).toMatch(/^0 3% Hourly Hourly/);
    // Page 2 repeats the heading and the column header: neither becomes a row or a preamble line twice.
    expect(fy2627.preamble).toHaveLength(1);
    expect(fy2526.rows.map((r) => r.code)).toEqual(["100", "213", "334", "335", "707", "822", "900"]);
    expect(fy2627.rows.map((r) => r.code)).toEqual(["100", "213", "334", "335", "707", "900"]);
    expect(fy2526.unrecognized).toEqual([]);
    expect(fy2627.unrecognized).toEqual([]);
  });

  it("assigns right-aligned values to the right columns, keeping dashes and blanks apart", () => {
    const mw1 = fy2526.rows.find((r) => r.code === "334") as SantaPaulaRow;
    expect(mw1.title).toBe("MAINTENANCE WRK I");
    expect(mw1.hourly.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([22.04, 23.15, 24.31, 25.53, 26.81]);
    expect(mw1.biweekly.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([1763.2, 1852, 1944.8, 2042.4, 2144.8]);
    expect(mw1.annual.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([45843.2, 48152, 50564.8, 53102.4, 55764.8]);
    // City Manager: one hourly rate (Hourly-2..5 blank), BiWeekly-1 and Annual-1, the rest dashes.
    const cm = fy2526.rows.find((r) => r.code === "100") as SantaPaulaRow;
    expect(cm.hourly.map((c) => c.kind)).toEqual(["value", "blank", "blank", "blank", "blank"]);
    expect(cm.biweekly.map((c) => c.kind)).toEqual(["value", "dash", "dash", "dash", "dash"]);
    expect(cm.annual.map((c) => c.kind)).toEqual(["value", "dash", "dash", "dash", "dash"]);
    const hrt = fy2526.rows.find((r) => r.code === "707") as SantaPaulaRow;
    expect(hrt.annual.every((c) => c.kind === "dash" || c.kind === "blank")).toBe(true);
  });

  it("states document status only as the heading says it", () => {
    expect(statusFromHeading(fy2526.heading)).toBe("hr_report");
    expect(statusFromHeading(fy2627.heading)).toBe("proposed");
    expect(statusFromHeading("FY 27/28 Salary Schedule Adopted 6/16/27")).toBe("adopted");
    expect(statusFromHeading(null)).toBe("hr_report");
  });
});

describe("santaPaulaRowPay", () => {
  const rows = parseSantaPaulaSchedule(SANTA_PAULA_FY2526_ITEMS).rows;
  const row = (code: string) => rows.find((r) => r.code === code) as SantaPaulaRow;

  it("uses hourly steps at 2,080 hours with the printed annual figures", () => {
    const r = santaPaulaRowPay(row("334"));
    expect(r.problem).toBeNull();
    expect(r.notes).toEqual([]);
    expect(r.pay).toMatchObject({ min: 22.04, max: 26.81, unit: "hourly", hours_per_year: 2080, annual_min: 45843.2, annual_max: 55764.8, annual_basis: "published" });
    expect(r.pay?.steps).toEqual([22.04, 23.15, 24.31, 25.53, 26.81]);
  });

  it("reads a flat rate and computes annual pay when none is printed", () => {
    expect(santaPaulaRowPay(row("100")).pay).toMatchObject({ min: 110.27, max: 110.27, steps: null, annual_min: 229361.6, annual_basis: "published" });
    expect(santaPaulaRowPay(row("822")).pay).toMatchObject({ min: 16.5, max: 16.5, steps: null, annual_min: 34320, annual_basis: "computed" });
    expect(santaPaulaRowPay(row("707")).pay).toMatchObject({ min: 26.32, max: 32.02, annual_min: 54745.6, annual_max: 66601.6, annual_basis: "computed" });
  });

  it("leaves elected and appointed offices null instead of annualizing a stipend", () => {
    for (const code of ["213", "900"]) {
      const r = santaPaulaRowPay(row(code));
      expect(r.pay).toBeNull();
      expect(r.problem).toMatch(/elected or appointed office/);
    }
  });

  it("refuses a row whose printed annual figure disagrees with hourly x 2,080", () => {
    const base = row("334");
    const annual = [...base.annual];
    annual[0] = { kind: "value", value: 48843.2, text: "48,843.20" };
    const r = santaPaulaRowPay({ ...base, annual });
    expect(r.pay).toBeNull();
    expect(r.problem).toMatch(/does not match hourly/);
  });

  it("refuses unreadable amounts and decreasing steps", () => {
    const base = row("334");
    const hourly = [...base.hourly];
    hourly[2] = { kind: "bad", text: "24.3l" };
    expect(santaPaulaRowPay({ ...base, hourly }).problem).toMatch(/unreadable amount "24.3l"/);
    const down = [...base.hourly];
    down[3] = { kind: "value", value: 20, text: "20.00" };
    expect(santaPaulaRowPay({ ...base, hourly: down }).problem).toMatch(/below step/);
  });
});

describe("buildSantaPaulaClasses (fixture rows)", () => {
  const current = { docId: SANTA_PAULA_DOCS.current, schedule: parseSantaPaulaSchedule(SANTA_PAULA_FY2526_ITEMS) };
  const proposed = { docId: SANTA_PAULA_DOCS.proposed, schedule: parseSantaPaulaSchedule(SANTA_PAULA_FY2627_ITEMS), label: LABEL };
  const built = buildSantaPaulaClasses(agency, current, proposed);

  it("keys classes by code, FY 26/27 (proposed) as pay and FY 25/26 as the prior-year variant", () => {
    expect(built.classes.map((c) => c.key)).toEqual(["100", "213", "334", "335", "707", "822", "900"]);
    for (const c of built.classes) expect(GovClassSchema.safeParse(c).success).toBe(true);
    const mw1 = byKey(built.classes, "334");
    expect(mw1.title).toBe("Maintenance Wrk I");
    expect(mw1.title_normalized).toBe("maintenance worker 1");
    // The pay's source document is the proposed schedule, so a page shows its "proposed" status.
    expect(mw1.source_document_id).toBe("salary-fy26-27");
    expect(mw1.raw_row).toMatch(/^334 MAINTENANCE WRK I 23\.41 /);
    expect(mw1.pay).toMatchObject({ min: 23.41, max: 28.48, annual_min: 48692.8, annual_max: 59238.4, unit: "hourly" });
    expect(mw1.pay_variants).toHaveLength(1);
    expect(mw1.pay_variants[0]).toMatchObject({
      label: PRIOR_YEAR_LABEL,
      source_document_id: "salary-fy25-26",
      min: 22.04,
      max: 26.81,
      annual_min: 45843.2,
      annual_max: 55764.8,
      bargaining_unit: null,
    });
    expect(mw1.pay_variants[0]?.raw_row).toBe("334 MAINTENANCE WRK I 22.04 23.15 24.31 25.53 26.81 1,763.20 1,852.00 1,944.80 2,042.40 2,144.80 45,843.20 48,152.00 50,564.80 53,102.40 55,764.80");
    expect(byKey(built.classes, "100").pay).toMatchObject({ min: 113.58, annual_min: 236246.4 });
    expect(byKey(built.classes, "100").pay_variants[0]).toMatchObject({ min: 110.27, label: PRIOR_YEAR_LABEL });
  });

  it("keeps a code found only in FY 25/26 with that row as its pay, and flags hourly-only rows", () => {
    const c822 = byKey(built.classes, "822");
    expect(c822.source_document_id).toBe("salary-fy25-26");
    expect(c822.pay).toMatchObject({ min: 16.5, max: 16.5, unit: "hourly" });
    expect(c822.pay_variants).toEqual([]);
    expect(c822.caveats).toEqual(["annual_is_full_time_equivalent"]);
    expect(byKey(built.classes, "334").caveats).toEqual([]);
  });

  it("lists every null, missing variant and suspect title under confirm", () => {
    expect(byKey(built.classes, "900").pay).toBeNull();
    expect(byKey(built.classes, "900").pay_variants).toEqual([]);
    expect(built.confirm.some((c) => c.startsWith("[CONFIRM: 213 PLANNING COMMISSIONER (FY 26/27 (proposed))"))).toBe(true);
    expect(built.confirm.some((c) => c.startsWith("[CONFIRM: 900 COUNCILMEMBER (FY 26/27 (proposed))"))).toBe(true);
    expect(built.confirm.some((c) => /^\[CONFIRM: 822 .*not in the FY 26\/27 \(proposed\) schedule, so its pay is the FY 25\/26 row/.test(c))).toBe(true);
    expect(built.confirm.some((c) => /^\[CONFIRM: 335 "MAINTANENCE WRK II": spelled as printed/.test(c))).toBe(true);
    for (const c of built.confirm) expect(c).toMatch(/^\[CONFIRM: .*\]$/s);
    expect(built.skipped).toBe(0);
  });

  it("validates as a classes.json", () => {
    const fake = (id: string): FetchedSource => {
      const url = getDocument(agency, id).url ?? "";
      return { agency: agency.slug, url, final_url: url, path: "/dev/null", retrieved_at: now.toISOString(), sha256: "0".repeat(64), bytes: 1, content_type: "application/pdf", last_modified: null, etag: null, robots: [], previous_sha256: null, from_cache: true };
    };
    const facts = { effective_date: null, adopted_date: null, adoption_ref: null, adoption_url: null, notes: "" };
    const docs = [
      sourceDocument(agency, SANTA_PAULA_DOCS.current, fake(SANTA_PAULA_DOCS.current), { ...facts, status: "hr_report" }),
      sourceDocument(agency, SANTA_PAULA_DOCS.proposed, fake(SANTA_PAULA_DOCS.proposed), { ...facts, status: "proposed" }),
    ];
    const file = buildClassesFile(agency, santaPaulaParser, { source_documents: docs, classes: built.classes, skipped: built.skipped, confirm: built.confirm }, now);
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
    expect(file.counts).toEqual({ classes: 7, with_pay: 5, skipped: 0 });
    // $16.50 is below the state minimum wage ($16.90 from 2026-01-01) on the run date.
    expect(byKey(file.classes, "822").caveats).toEqual(["annual_is_full_time_equivalent", "below_state_minimum_wage"]);
    expect(file.confirm.some((c) => c.includes("below the California minimum wage") && c.includes("822 "))).toBe(true);
  });
});

describe("registry", () => {
  it("is registered for city-of-santa-paula", () => {
    expect(PARSERS.filter((p) => p.agency === "city-of-santa-paula")).toEqual([santaPaulaParser]);
  });
});

// ---------------------------------------------------------------------------
// The real cached files (.cache/gov/city-of-santa-paula/), when present
// ---------------------------------------------------------------------------

const urls = {
  current: getDocument(agency, SANTA_PAULA_DOCS.current).url ?? "",
  proposed: getDocument(agency, SANTA_PAULA_DOCS.proposed).url ?? "",
};
const cached = [findCachedSource(agency.slug, urls.current), findCachedSource(agency.slug, urls.proposed)];
/** Exact totals hold for the copies retrieved 2026-10-28; a refreshed file only has to validate. */
const SURVEYED = ["e814eb37501bc3ad7043125a6acff22b0b738cfec5b2e5e8307057b0291c6102", "e7d46bd6e99a7cde49e7dcea8a48596ef89d61f4b273e4ab345ed49509e16f11"];
const exact = cached.every((c, i) => c?.sha256 === SURVEYED[i]);

describe.skipIf(cached.some((c) => c === null))("the real FY 25/26 and FY 26/27 schedules", () => {
  let file: ClassesFile;
  beforeAll(async () => {
    const sources = new Map(cached.filter((c): c is FetchedSource => c !== null).map((c) => [c.url, c]));
    const ctx: ParserContext = {
      agency,
      now,
      refresh: false,
      fetch: async (url) => {
        const s = sources.get(url);
        if (!s) throw new Error(`not cached: ${url}`);
        return s;
      },
      inbox: async () => [],
      log: () => {},
    };
    file = buildClassesFile(agency, santaPaulaParser, await santaPaulaParser.parse(ctx), now);
  }, 60_000);

  it("validates against the contract", () => {
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
  });

  it.runIf(exact)("has every row of both schedules", () => {
    expect(file.counts).toEqual({ classes: 97, with_pay: 95, skipped: 0 });
    expect(file.classes.filter((c) => c.pay === null).map((c) => c.key)).toEqual(["213", "900"]);
    expect(file.classes.filter((c) => c.pay_variants.length === 1)).toHaveLength(95);
    expect(file.source_documents.map((d) => [d.id, d.status, d.effective_date, d.adopted_date])).toEqual([
      ["salary-fy25-26", "hr_report", null, null],
      ["salary-fy26-27", "proposed", null, null],
    ]);
  });

  it.runIf(exact)("matches the survey's spot checks (pay is FY 26/27, the variant FY 25/26)", () => {
    const annual = (c: GovClass) => [c.pay?.annual_min, c.pay?.annual_max];
    const priorAnnual = (c: GovClass) => [c.pay_variants[0]?.annual_min, c.pay_variants[0]?.annual_max];
    expect(annual(byKey(file.classes, "335"))).toEqual([53664, 65270.4]);
    expect(priorAnnual(byKey(file.classes, "335"))).toEqual([50419.2, 61339.2]);
    expect(annual(byKey(file.classes, "339"))).toEqual([58614.4, 71281.6]);
    expect(priorAnnual(byKey(file.classes, "339"))).toEqual([54724.8, 66580.8]);
    expect(annual(byKey(file.classes, "279"))).toEqual([81286.4, 98862.4]);
    expect(priorAnnual(byKey(file.classes, "279"))).toEqual([74152, 90188.8]);
    expect(annual(byKey(file.classes, "403"))).toEqual([91956.8, 111820.8]);
    expect(annual(byKey(file.classes, "406"))).toEqual([119849.6, 145724.8]);
    expect(annual(byKey(file.classes, "205"))).toEqual([142105.6, 172764.8]);
    for (const c of file.classes) if (c.pay) expect(c.source_document_id).toBe("salary-fy26-27");
  });

  it.runIf(exact)("flags step-1 rates below the state minimum wage and the open questions", () => {
    const low = file.classes.filter((c) => c.caveats.includes("below_state_minimum_wage")).map((c) => c.key);
    expect(low).toEqual(["801", "803", "804", "811", "818", "819", "821", "822"]);
    expect(byKey(file.classes, "100").caveats).toEqual(["single_incumbent"]);
    expect(file.confirm.some((c) => c.includes('"Police Senior"') && c.includes("Senior Police Officer"))).toBe(true);
    expect(byKey(file.classes, "259").title_normalized).toBe("senior engineering technician");
    for (const c of file.confirm) expect(c).toMatch(/^\[CONFIRM: .*\]$/s);
  });

  it("keeps each class's source row", () => {
    for (const c of file.classes) expect(c.raw_row).toMatch(new RegExp(`^${c.class_code ?? ""} `));
  });
});
