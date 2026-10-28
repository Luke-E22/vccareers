import { beforeAll, describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema, GovClassSchema, type ClassesFile, type GovClass } from "../contract";
import type { FetchedSource } from "../fetch";
import { sourceDocument, type ParserContext } from "../parser";
import { buildClassesFile } from "../runner";
import { FILLMORE_DOC, buildFillmoreClasses, fillmoreParser, fillmoreTitle, groupLabel, parseFillmoreSchedule } from "./city-of-fillmore";
import { FILLMORE_ITEMS } from "./fixtures/city-of-fillmore-items";
import { PARSERS } from "./index";
import { findCachedSource } from "./valley-common";

const agency = getAgency("city-of-fillmore");
const now = new Date("2026-10-28T12:00:00.000Z");
const DOC_URL = getDocument(agency, FILLMORE_DOC).url ?? "";

function byKey(classes: readonly GovClass[], key: string): GovClass {
  const c = classes.find((x) => x.key === key);
  if (!c) throw new Error(`no class ${key}; have ${classes.map((x) => x.key).join(", ")}`);
  return c;
}

describe("fillmoreTitle", () => {
  it("splits the trailing asterisk and the alternative schedule marker off the title", () => {
    expect(fillmoreTitle("Executive Assistant*")).toEqual({ title: "Executive Assistant", asterisk: true, schedule: null });
    expect(fillmoreTitle("Community Services Specialist (Active Adult Center)*")).toEqual({
      title: "Community Services Specialist (Active Adult Center)",
      asterisk: true,
      schedule: null,
    });
    expect(fillmoreTitle("Fire Captain *Temporary Alternative Schedule*")).toEqual({ title: "Fire Captain", asterisk: false, schedule: "Temporary Alternative Schedule" });
    expect(fillmoreTitle("Fire Chief")).toEqual({ title: "Fire Chief", asterisk: false, schedule: null });
  });

  it("labels groups in title case only when printed in capitals", () => {
    expect(groupLabel("MID-MANAGEMENT/MANAGEMENT AND UNREPRESENTED EMPLOYEES")).toBe("Mid-Management/Management and Unrepresented Employees");
    expect(groupLabel("IUOE, Local 501")).toBe("IUOE, Local 501");
  });
});

describe("parseFillmoreSchedule (fixture rows)", () => {
  const s = parseFillmoreSchedule(FILLMORE_ITEMS);

  it("reads the effective date, the footer and the groups", () => {
    expect(s.effective).toBe("2026-07-01");
    expect(s.effectiveText).toBe("Effective July 1, 2026");
    expect(s.footer).toMatch(/^Adopted 03\/13\/18, Revised\/Updated .* 01\/01\/026$/);
    expect(s.sections).toEqual([
      "MID-MANAGEMENT/MANAGEMENT AND UNREPRESENTED EMPLOYEES",
      "CONFIDENTIAL UNREPRESENTED EMPLOYEES",
      "IUOE, Local 501",
      "FPFA IAFF Local 5382",
      "PART-TIME UNREPRESENTED EMPLOYEES",
      "PAID FIRE VOLUNTEER PERSONNEL",
      "CalPERS reportable special compensation",
    ]);
    // Page 3 (special compensation) is not read as rows.
    expect(s.unrecognized).toEqual([]);
  });

  it("reads all seven steps, the range and the stated annual hours", () => {
    const chief = s.rows.find((r) => r.rawTitle === "Fire Chief");
    expect(chief?.kind).toBe("steps");
    if (chief?.kind !== "steps") return;
    expect([chief.range, chief.hours]).toEqual(["62", "2080"]);
    expect(chief.steps.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([160242.64, 168254.78, 176667.51, 185500.89, 194775.93, 204514.73, 214740.47]);
    // The confidential table has no "Range" header label; the range column is still read.
    const clerk = s.rows.find((r) => r.rawTitle === "Deputy City Clerk");
    expect(clerk?.kind === "steps" ? [clerk.range, clerk.hours] : null).toEqual(["24", "1885"]);
  });

  it("joins a wrapped volunteer cell to its row", () => {
    const relief = s.rows.find((r) => r.rawTitle === "Vacation/Relief Fire Captain");
    expect(relief?.kind).toBe("volunteer");
    expect(relief?.text).toBe("$25/hr. or$600\nVacation/Relief Fire Captain Shift $25/hr. or$600 Shift");
  });
});

describe("buildFillmoreClasses (fixture rows)", () => {
  const built = buildFillmoreClasses(agency, FILLMORE_DOC, parseFillmoreSchedule(FILLMORE_ITEMS));

  it("builds one class per title, every one valid", () => {
    expect(built.classes.map((c) => c.key).sort()).toEqual([
      "active-adult-center-cook",
      "active-adult-coordinator",
      "cert-program-instructor",
      "city-manager-contract-employee",
      "deputy-city-clerk",
      "executive-assistant",
      "fire-chief",
      "firefighter",
      "maintenance-worker-1",
      "vacation-relief-fire-captain",
      "volunteer-ff-emt",
      "volunteer-fire-engineer-part-time",
    ]);
    for (const c of built.classes) expect(GovClassSchema.safeParse(c).success, c.key).toBe(true);
    expect(built.skipped).toBe(0);
  });

  it("keeps annual tables annual and the flat City Manager rate flat", () => {
    expect(byKey(built.classes, "fire-chief").pay).toMatchObject({ unit: "annual", min: 160242.64, max: 214740.47, hours_per_year: 2080, annual_basis: "computed" });
    expect(byKey(built.classes, "fire-chief").range_code).toBe("62");
    expect(byKey(built.classes, "city-manager-contract-employee")).toMatchObject({ range_code: null, pay: { unit: "annual", min: 253800, max: 253800, steps: null } });
    const clerk = byKey(built.classes, "deputy-city-clerk");
    expect(clerk).toMatchObject({ confidential: true, bargaining_unit: "Confidential Unrepresented Employees", pay: { unit: "annual", hours_per_year: 1885, min: 62701.19, max: 84025.59 } });
  });

  it("annualizes hourly rows with the hours each row states", () => {
    expect(byKey(built.classes, "executive-assistant").pay).toMatchObject({ unit: "hourly", hours_per_year: 1885, min: 29.3999, max: 39.3987, annual_min: 55418.81, annual_max: 74266.55 });
    expect(byKey(built.classes, "maintenance-worker-1").pay).toMatchObject({ unit: "hourly", hours_per_year: 2080, min: 24.7413, max: 33.1558, annual_min: 51461.9, annual_max: 68964.06 });
    expect(byKey(built.classes, "maintenance-worker-1").pay?.steps).toHaveLength(7);
  });

  it("merges the fire annual and hourly rows at 2,912 hours and folds the alternative schedule into a variant", () => {
    const ff = byKey(built.classes, "firefighter");
    expect(ff.pay).toMatchObject({ unit: "hourly", hours_per_year: 2912, min: 25.5947, max: 34.2994, annual_min: 74531.81, annual_max: 99879.75, annual_basis: "published" });
    expect(ff.raw_row.split("\n")).toEqual([
      "Firefighter 31 2912 $74,531.81 $78,258.40 $82,171.32 $86,279.88 $90,593.88 $95,123.57 $99,879.75",
      "Firefighter 31 2912 $25.5947 $26.8744 $28.2182 $29.6291 $31.1105 $32.6661 $34.2994",
    ]);
    expect(ff.pay_variants).toHaveLength(1);
    expect(ff.pay_variants[0]).toMatchObject({
      label: "Temporary Alternative Schedule (2,080 annual hours)",
      bargaining_unit: "FPFA IAFF Local 5382",
      hours_per_year: 2080,
      min: 35.8326,
      max: 48.0191,
      annual_min: 74531.81,
      annual_basis: "published",
    });
  });

  it("reads part-time and volunteer rates, and leaves daily or per-shift amounts null", () => {
    expect(byKey(built.classes, "active-adult-coordinator")).toMatchObject({ employment_type: "part_time", pay: { min: 18.5, max: 18.5, unit: "hourly" } });
    expect(byKey(built.classes, "active-adult-center-cook").pay).toMatchObject({ min: 17, max: 18 });
    expect(byKey(built.classes, "cert-program-instructor").pay).toMatchObject({ min: 45.75, max: 45.75, unit: "hourly" });
    for (const key of ["volunteer-ff-emt", "vacation-relief-fire-captain", "volunteer-fire-engineer-part-time"]) {
      expect(byKey(built.classes, key).pay).toBeNull();
      const title = byKey(built.classes, key).title;
      expect(built.confirm.some((c) => c.startsWith(`${title}: printed under the "HOURLY" / "DAILY PER SHIFT"`))).toBe(true);
    }
    // The section heading (PAID FIRE VOLUNTEER PERSONNEL) decides, not "(Part-Time)" in the title.
    expect(byKey(built.classes, "volunteer-fire-engineer-part-time").employment_type).toBe("volunteer");
    expect(byKey(built.classes, "cert-program-instructor").employment_type).toBe("volunteer");
  });

  it("dates every pay row with the schedule's effective date", () => {
    for (const c of built.classes) {
      if (c.pay) expect(c.pay.effective_from, c.key).toBe("2026-07-01");
      for (const v of c.pay_variants) expect(v.effective_from, c.key).toBe("2026-07-01");
    }
  });

  it("asks what the unexplained asterisk means", () => {
    expect(built.confirm.some((c) => /^An asterisk follows Executive Assistant and the schedule does not explain it \(every one states 1,885 annual hours\)/.test(c))).toBe(true);
  });

  it("validates as a classes.json", () => {
    const fetched: FetchedSource = { agency: agency.slug, url: DOC_URL, final_url: DOC_URL, path: "/dev/null", retrieved_at: now.toISOString(), sha256: "0".repeat(64), bytes: 1, content_type: "application/pdf", last_modified: null, etag: null, robots: [], previous_sha256: null, from_cache: true };
    const doc = sourceDocument(agency, FILLMORE_DOC, fetched, { effective_date: "2026-07-01", adopted_date: null, adoption_ref: null, adoption_url: null, status: "adopted", notes: "" });
    const file = buildClassesFile(agency, fillmoreParser, { source_documents: [doc], ...built }, now);
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
    expect(file.counts).toEqual({ classes: 12, with_pay: 9, skipped: 0 });
  });
});

describe("registry", () => {
  it("is registered for city-of-fillmore", () => {
    expect(PARSERS.filter((p) => p.agency === "city-of-fillmore")).toEqual([fillmoreParser]);
  });
});

// ---------------------------------------------------------------------------
// The real cached file (.cache/gov/city-of-fillmore/), when present
// ---------------------------------------------------------------------------

const cached = findCachedSource(agency.slug, DOC_URL);
/** Exact totals hold for the copy retrieved 2026-10-28; a refreshed file only has to validate. */
const exact = cached?.sha256 === "2a5db7d248cd1755e628cdf24c2df6fa0e420e08730d77a9431f20d65ded7d78";

describe.skipIf(cached === null)("the real pay schedule", () => {
  let file: ClassesFile;
  beforeAll(async () => {
    const ctx: ParserContext = {
      agency,
      now,
      refresh: false,
      fetch: async (url) => {
        if (!cached || url !== cached.url) throw new Error(`not cached: ${url}`);
        return cached;
      },
      inbox: async () => [],
      log: () => {},
    };
    file = buildClassesFile(agency, fillmoreParser, await fillmoreParser.parse(ctx), now);
  }, 60_000);

  it("validates against the contract", () => {
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
  });

  it.runIf(exact)("has every row", () => {
    expect(file.counts).toEqual({ classes: 66, with_pay: 60, skipped: 0 });
    const groups = new Map<string, number>();
    for (const c of file.classes) groups.set(c.bargaining_unit ?? "", (groups.get(c.bargaining_unit ?? "") ?? 0) + 1);
    expect(Object.fromEntries(groups)).toEqual({
      "Mid-Management/Management and Unrepresented Employees": 17,
      "Confidential Unrepresented Employees": 1,
      "IUOE, Local 501": 13,
      "FPFA IAFF Local 5382": 3,
      "Part-Time Unrepresented Employees": 24,
      "Paid Fire Volunteer Personnel": 8,
    });
    expect(file.classes.filter((c) => c.pay_variants.length > 0).map((c) => c.key)).toEqual(["fire-captain", "fire-engineer", "firefighter"]);
    expect(file.source_documents[0]).toMatchObject({ id: FILLMORE_DOC, status: "adopted", effective_date: "2026-07-01", adopted_date: null });
  });

  it.runIf(exact)("matches the survey's spot checks", () => {
    expect(byKey(file.classes, "maintenance-worker-1").pay).toMatchObject({ min: 24.7413, max: 33.1558, hours_per_year: 2080 });
    expect(byKey(file.classes, "maintenance-worker-2").pay).toMatchObject({ min: 25.3599, max: 33.9846 });
    expect(byKey(file.classes, "maintenance-worker-3").pay).toMatchObject({ min: 27.9925, max: 37.5126 });
    expect(byKey(file.classes, "lead-maintenance-worker").pay).toMatchObject({ min: 30.8984, max: 41.4068 });
    expect(byKey(file.classes, "public-works-supervisor").pay).toMatchObject({ unit: "annual", min: 122128.35, max: 163663.67 });
    expect(byKey(file.classes, "public-works-director").pay).toMatchObject({ unit: "annual", min: 160242.64, max: 214740.47 });
    expect(byKey(file.classes, "firefighter").pay).toMatchObject({ hours_per_year: 2912, annual_min: 74531.81, annual_max: 99879.75 });
    expect(byKey(file.classes, "fire-engineer").pay).toMatchObject({ hours_per_year: 2912, annual_min: 78303.84, annual_max: 104934.64 });
    expect(byKey(file.classes, "fire-captain").pay).toMatchObject({ hours_per_year: 2912, annual_min: 95405.63, annual_max: 127852.67 });
  });

  it("annualizes every hourly step row with its own stated hours", () => {
    const iuoe = file.classes.filter((c) => c.bargaining_unit === "IUOE, Local 501");
    expect(new Set(iuoe.map((c) => c.pay?.hours_per_year))).toEqual(new Set([1885, 2080]));
    for (const c of iuoe) expect(c.raw_row).toContain(` ${c.pay?.hours_per_year ?? "?"} $`);
  });
});
