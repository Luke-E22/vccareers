import { beforeAll, describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema, GovClassSchema, type ClassesFile, type GovClass } from "../contract";
import type { FetchedSource } from "../fetch";
import { sourceDocument, type ParserContext } from "../parser";
import { buildClassesFile } from "../runner";
import { OJAI_DOC, buildOjaiClasses, ojaiClassPay, ojaiParser, parseOjaiSchedule, type OjaiClassRow } from "./city-of-ojai";
import { OJAI_ITEMS } from "./fixtures/city-of-ojai-items";
import { PARSERS } from "./index";
import { findCachedSource } from "./valley-common";

const agency = getAgency("city-of-ojai");
const now = new Date("2026-10-28T12:00:00.000Z");
const DOC_URL = getDocument(agency, OJAI_DOC).url ?? "";

function byKey(classes: readonly GovClass[], key: string): GovClass {
  const c = classes.find((x) => x.key === key);
  if (!c) throw new Error(`no class ${key}; have ${classes.map((x) => x.key).join(", ")}`);
  return c;
}

describe("parseOjaiSchedule (fixture rows)", () => {
  const s = parseOjaiSchedule(OJAI_ITEMS);

  it("reads the resolution, adoption and effective dates and the FLSA legend", () => {
    expect([s.resolution, s.adopted, s.effective]).toEqual(["2026-26", "2026-06-23", "2026-07-06"]);
    expect(s.flsaLegend).toBe(true);
    expect(s.unrecognized).toEqual([]);
  });

  it("reads class rows with the asterisk, the range column and Steps A-E", () => {
    expect(s.classes.map((r) => [r.title, r.exempt, r.range])).toEqual([
      ["City Manager", true, "Contract"],
      ["Assistant City Manager", true, "ACM"],
      ["Public Works Superintendent", true, "MGMT"],
      ["Account Clerk", false, "27F"],
      ["Maintenance Worker I", false, "31F"],
      ["Recreation Leader I", false, "12R"],
      ["Lifeguard", false, "Flat Rate"],
      ["CalPERS Extra-Help Retired Annuitant", false, "OPEN"],
    ]);
    const mw = s.classes.find((r) => r.title === "Maintenance Worker I") as OjaiClassRow;
    expect(mw.steps.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([28.09, 29.49, 30.96, 32.51, 34.14]);
    expect(mw.group).toBe("REGULAR EMPLOYEES");
    const open = s.classes.find((r) => r.range === "OPEN") as OjaiClassRow;
    expect(open.steps.map((c) => c.kind)).toEqual(["value", "blank", "blank", "blank", "value"]);
  });

  it("reads elected offices and skips specialty pay tables", () => {
    expect(s.elected.map((r) => [r.title, r.monthly.kind === "value" ? r.monthly.value : null])).toEqual([["Mayor & Council Members", 988]]);
    expect(s.specialty).toEqual(["SPECIALTY PAY - STAND BY PAY"]);
    expect(s.classes.some((r) => /Standby/.test(r.title))).toBe(false);
  });

  it("reads the range table's hourly, monthly and annual steps", () => {
    expect([...s.ranges.keys()]).toEqual(["27F", "31F", "MGMT", "ACM", "12R", "OPEN"]);
    const r31 = s.ranges.get("31F");
    expect(r31?.monthly.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([4868.93, 5111.6, 5366.4, 5635.07, 5917.6]);
    expect(r31?.annual.map((c) => (c.kind === "value" ? c.value : c.kind))).toEqual([58427.2, 61339.2, 64396.8, 67620.8, 71011.2]);
    expect(s.ranges.get("12R")?.annual.every((c) => c.kind === "blank")).toBe(true);
    expect(s.ranges.get("OPEN")?.hourly.map((c) => c.kind)).toEqual(["value", "blank", "blank", "blank", "value"]);
  });
});

describe("ojaiClassPay", () => {
  const s = parseOjaiSchedule(OJAI_ITEMS);
  const row = (title: string) => s.classes.find((r) => r.title === title) as OjaiClassRow;

  it("copies annual figures from the range table when its hourly steps match", () => {
    const r = ojaiClassPay(row("Maintenance Worker I"), s.ranges);
    expect(r.problem).toBeNull();
    expect(r.notes).toEqual([]);
    expect(r.pay).toMatchObject({ min: 28.09, max: 34.14, unit: "hourly", hours_per_year: 2080, annual_min: 58427.2, annual_max: 71011.2, annual_basis: "published" });
  });

  it("computes annual pay for hourly-only ranges and flat rates", () => {
    expect(ojaiClassPay(row("Recreation Leader I"), s.ranges).pay).toMatchObject({ annual_min: 36524.8, annual_max: 44408, annual_basis: "computed" });
    expect(ojaiClassPay(row("Lifeguard"), s.ranges).pay).toMatchObject({ min: 25.87, max: 25.87, steps: null, annual_basis: "computed" });
    expect(ojaiClassPay(row("City Manager"), s.ranges).pay).toMatchObject({ min: 129.81, max: 129.81, annual_min: 270004.8 });
  });

  it("leaves the OPEN range null: it spans every class from 17.56 to 129.81", () => {
    const r = ojaiClassPay(row("CalPERS Extra-Help Retired Annuitant"), s.ranges);
    expect(r.pay).toBeNull();
    expect(r.problem).toMatch(/spread 7\.39/);
  });

  it("uses the class row and says so when it disagrees with its range", () => {
    const base = row("Account Clerk");
    const steps = [...base.steps];
    steps[4] = { kind: "value", value: 30.95, text: "30.95" };
    const r = ojaiClassPay({ ...base, steps }, s.ranges);
    expect(r.pay).toMatchObject({ max: 30.95, annual_basis: "computed" });
    expect(r.notes[0]).toMatch(/differ from range 27F/);
  });
});

describe("buildOjaiClasses (fixture rows)", () => {
  const built = buildOjaiClasses(agency, OJAI_DOC, parseOjaiSchedule(OJAI_ITEMS));

  it("builds valid classes with FLSA status from the asterisk", () => {
    expect(built.classes).toHaveLength(9);
    for (const c of built.classes) expect(GovClassSchema.safeParse(c).success, c.key).toBe(true);
    expect(byKey(built.classes, "public-works-superintendent")).toMatchObject({ flsa_status: "exempt", range_code: "MGMT", pay: { annual_min: 121700.8, annual_max: 147950.4 } });
    expect(byKey(built.classes, "account-clerk")).toMatchObject({ flsa_status: "non_exempt", range_code: "27F", pay: { min: 25.44, max: 30.92 } });
    expect(byKey(built.classes, "city-manager")).toMatchObject({ flsa_status: "exempt", range_code: null });
    expect(byKey(built.classes, "lifeguard").range_code).toBeNull();
    expect(byKey(built.classes, "mayor-and-council-members")).toMatchObject({ flsa_status: null, pay: { unit: "monthly", min: 988, annual_min: 11856 } });
  });

  it("keeps the class row and the range row it took annual pay from", () => {
    expect(byKey(built.classes, "maintenance-worker-1").raw_row.split("\n")).toEqual([
      "Maintenance Worker I 31F 28.09 29.49 30.96 32.51 34.14",
      "31F 28.09 29.49 30.96 32.51 34.14 4,868.93 5,111.60 5,366.40 5,635.07 5,917.60 58,427.20 61,339.20 64,396.80 67,620.80 71,011.20",
    ]);
    expect(byKey(built.classes, "recreation-leader-1").raw_row).toBe("Recreation Leader I 12R 17.56 18.44 19.36 20.33 21.35");
  });

  it("lists nulls and the elected-office question under confirm, and validates", () => {
    expect(built.confirm.some((c) => c.startsWith("CalPERS Extra-Help Retired Annuitant (range OPEN)"))).toBe(true);
    expect(built.confirm.some((c) => c.startsWith("Elected offices (Mayor & Council Members)"))).toBe(true);
    const fetched: FetchedSource = { agency: agency.slug, url: DOC_URL, final_url: DOC_URL, path: "/dev/null", retrieved_at: now.toISOString(), sha256: "0".repeat(64), bytes: 1, content_type: "application/pdf", last_modified: null, etag: null, robots: [], previous_sha256: null, from_cache: true };
    const doc = sourceDocument(agency, OJAI_DOC, fetched, { effective_date: "2026-07-06", adopted_date: "2026-06-23", adoption_ref: "Reso 2026-26", adoption_url: null, status: "adopted", notes: "" });
    const file = buildClassesFile(agency, ojaiParser, { source_documents: [doc], ...built }, now);
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
    expect(file.counts).toEqual({ classes: 9, with_pay: 8, skipped: 0 });
  });
});

describe("registry", () => {
  it("is registered for city-of-ojai", () => {
    expect(PARSERS.filter((p) => p.agency === "city-of-ojai")).toEqual([ojaiParser]);
  });
});

// ---------------------------------------------------------------------------
// The real cached file (.cache/gov/city-of-ojai/), when present
// ---------------------------------------------------------------------------

const cached = findCachedSource(agency.slug, DOC_URL);
/** Exact totals hold for the copy retrieved 2026-10-28; a refreshed file only has to validate. */
const exact = cached?.sha256 === "ed3e5d4786d5b8193fb4d53e7b8a949394ef0cf41ce6ff22bc07b75d61cd413c";

describe.skipIf(cached === null)("the real salary schedule", () => {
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
    file = buildClassesFile(agency, ojaiParser, await ojaiParser.parse(ctx), now);
  }, 60_000);

  it("validates against the contract", () => {
    const parsed = ClassesFileSchema.safeParse(file);
    expect(parsed.success, parsed.success ? "" : parsed.error.message).toBe(true);
  });

  it.runIf(exact)("has every classification, elected office and range", () => {
    expect(file.counts).toEqual({ classes: 66, with_pay: 64, skipped: 0 });
    expect(file.classes.filter((c) => c.pay === null).map((c) => c.key)).toEqual(["calpers-extra-help-retired-annuitant", "calpers-interim-retired-annuitant"]);
    expect(file.classes.filter((c) => c.flsa_status === "exempt")).toHaveLength(21);
    expect(file.classes.filter((c) => c.pay?.annual_basis === "published")).toHaveLength(53);
    expect(file.source_documents[0]).toMatchObject({ status: "adopted", adoption_ref: "Reso 2026-26", adopted_date: "2026-06-23", effective_date: "2026-07-06" });
    expect(file.confirm.filter((c) => /differ from range|not in the range table|not read/.test(c))).toEqual([]);
  });

  it.runIf(exact)("matches the survey's spot checks", () => {
    const annual = (key: string) => [byKey(file.classes, key).pay?.annual_min, byKey(file.classes, key).pay?.annual_max];
    expect(annual("maintenance-worker-1")).toEqual([58427.2, 71011.2]);
    expect(annual("maintenance-worker-2")).toEqual([64500.8, 78416]);
    expect(annual("senior-maintenance-worker")).toEqual([71177.6, 86528]);
    expect(annual("public-works-supervisor")).toEqual([100588.8, 122283.2]);
    expect(annual("public-works-superintendent")).toEqual([121700.8, 147950.4]);
    expect(byKey(file.classes, "account-clerk").pay).toMatchObject({ min: 25.44, max: 30.92 });
    expect(byKey(file.classes, "accounting-manager").range_code).toBe("MGMT");
  });
});
