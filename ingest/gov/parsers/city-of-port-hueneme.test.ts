import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema } from "../contract";
import type { FetchedSource } from "../fetch";
import { extractPdfItems, type PdfText } from "../pdf";
import { buildClassesFile } from "../runner";
import {
  blockPay,
  buildPortHuenemeResult,
  footnoteDate,
  headingEffectiveDate,
  isoFromParts,
  joinFragments,
  pacificDate,
  parseSalaryTable,
  portHuenemeParser,
  usDate,
} from "./city-of-port-hueneme";
import { PORT_HUENEME_FIXTURE } from "./fixtures/city-of-port-hueneme-items";
import { PARSERS } from "./index";

const agency = getAgency("city-of-port-hueneme");
const DOC_URL = getDocument(agency, "salary-table-fy27").url ?? "";
const TODAY = "2026-10-28";

function fakeFetched(over: Partial<FetchedSource> = {}): FetchedSource {
  return {
    agency: agency.slug,
    url: DOC_URL,
    final_url: `${DOC_URL}/All-Combined-for-FY-27-Salary-Table-10-19-26?bidId=`,
    path: "/dev/null",
    retrieved_at: "2026-10-28T09:44:15.067Z",
    sha256: "739f49f2deabce0c1850fab2c6fbe305773fa2b6590088ee49acbee392fdc42d",
    bytes: 2814964,
    content_type: "application/pdf",
    last_modified: null,
    etag: null,
    robots: [],
    previous_sha256: null,
    from_cache: true,
    ...over,
  };
}

function validate(pdf: Pick<PdfText, "items">, today: string, fetched: FetchedSource = fakeFetched()) {
  const result = buildPortHuenemeResult(agency, pdf, fetched, today);
  const file = ClassesFileSchema.parse(buildClassesFile(agency, portHuenemeParser, result, new Date(`${today}T12:00:00.000Z`)));
  const byKey = new Map(file.classes.map((c) => [c.key, c]));
  return { result, file, byKey };
}

describe("dates", () => {
  it("reads the (eff ...) date of each schedule heading", () => {
    expect(headingEffectiveDate("Executive Management and Management Salary Schedule (eff 1/2/2027 - 2% COLA)")).toBe("2027-01-02");
    expect(headingEffectiveDate("FY27 Police Officer's Association Salary Schedule (eff 7/6/26 - 2% COLA)")).toBe("2026-07-06");
    expect(headingEffectiveDate("SEIU Salary Schedule (eff 10/12/2026) 2.5% increase")).toBe("2026-10-12");
    expect(headingEffectiveDate("FY25 Seasonal Unrep Salary Schedule (eff 07/01/2024)")).toBe("2024-07-01");
    expect(headingEffectiveDate("Salary Schedule")).toBeNull();
  });

  it("reads footnote dates with slashes or dots, and rejects impossible dates", () => {
    expect(footnoteDate("*Effective 06/23/2025")).toBe("2025-06-23");
    expect(footnoteDate("* Effective upon Council approval 03.17.2025")).toBe("2025-03-17");
    expect(footnoteDate("* Effective upon Council approval")).toBeNull();
    expect(isoFromParts("2", "30", "2026")).toBeNull();
    expect(isoFromParts("13", "1", "2026")).toBeNull();
    expect(usDate("2027-01-02")).toBe("1/2/2027");
  });

  it("uses the California calendar date for 'today'", () => {
    expect(pacificDate(new Date("2026-10-28T05:00:00.000Z"))).toBe("2026-10-27");
    expect(pacificDate(new Date("2026-10-28T12:00:00.000Z"))).toBe("2026-10-28");
  });
});

describe("layout (fixture of real rows)", () => {
  const parsed = parseSalaryTable(PORT_HUENEME_FIXTURE);

  it("finds every schedule with its effective date, and reuses page 1's columns on page 2", () => {
    expect(parsed.sections.map((s) => [s.effective, s.pages, s.employment])).toEqual([
      ["2027-01-02", [1, 2], "unknown"],
      ["2026-07-06", [5], "unknown"],
      ["2026-10-12", [6, 7], "unknown"],
      ["2024-07-01", [10], "part_time"],
      ["2024-07-01", [11], "seasonal"],
    ]);
    expect(parsed.sections[1]?.columns?.amounts.map((a) => a.key)).toEqual(["hourly", "monthly", "annual"]);
    expect(parsed.sections[3]?.footnotes).toEqual([{ page: 10, text: "*Effective 06/23/2025", date: "2025-06-23" }]);
    expect(parsed.leftovers).toEqual([]);
  });

  it("rebuilds blocks with wrapped titles and two-line groups", () => {
    const titles = parsed.blocks.map((b) => [b.title, b.group, b.kind, b.rows.length]);
    expect(titles).toContainEqual(["City Clerk", "Executive Management", "range", 3]);
    expect(titles).toContainEqual(["Deputy Public Works Director/City Engineer", "Management", "range", 3]);
    expect(titles).toContainEqual(["Police Officer Trainee", "Unrep", "flat", 1]);
    expect(titles).toContainEqual(["Code Compliance Officer Senior*", "SEIU", "range", 3]);
    expect(titles).toContainEqual(["Lifeguard - Assistant Jr Coordinator and - Assistant Lead", "Seasonal / Part Time", "steps", 10]);
    expect(parsed.blocks).toHaveLength(11);
    const clerk = parsed.blocks.find((b) => b.title === "City Clerk");
    expect(clerk?.raw).toBe("Base $62.16 $129,295.39\nExecutive\nCity Clerk Mid $71.50 $148,710.48\nManagement\nTop $80.83 $168,125.56");
  });

  it("joins title fragments, running a trailing slash into the next line", () => {
    const item = (str: string, y: number) => ({ page: 1, x: 50, y, width: 10, fontSize: 9, fontName: "", str });
    expect(joinFragments([item("City Engineer", 20), item("Deputy Public Works Director/", 10)])).toBe("Deputy Public Works Director/City Engineer");
    expect(joinFragments([item("Lifeguard - Jr Program Coordinator and", 10), item("- Senior Lead", 20)])).toBe("Lifeguard - Jr Program Coordinator and - Senior Lead");
  });
});

describe("classes (fixture of real rows)", () => {
  it("validates against the contract and joins classes on the title", () => {
    const { file, byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    expect(file.classes).toHaveLength(9);
    expect(result.skipped).toBe(0);
    expect(file.source_documents[0]).toMatchObject({ id: "salary-table-fy27", status: "hr_report", effective_date: null, adoption_ref: null });
    expect(file.source_documents[0]?.notes).toContain('"All Combined for FY 27 Salary Table 10 19 26"');
    expect(byKey.get("parking-enforcement-officer")?.raw_row).toBe("Base $26.24 $54,583.27\nParking Enforcement Officer SEIU Mid $30.18 $62,770.76\nTop $34.11 $70,958.24");
  });

  it("keeps a future-dated row as a variant and leaves pay null until its date", () => {
    const { byKey } = validate(PORT_HUENEME_FIXTURE, TODAY);
    const clerk = byKey.get("city-clerk");
    expect(clerk?.pay).toBeNull();
    expect(clerk?.bargaining_unit).toBe("Executive Management");
    expect(clerk?.pay_variants).toEqual([
      expect.objectContaining({
        label: "Executive Management, from 1/2/2027",
        min: 62.16,
        max: 80.83,
        unit: "hourly",
        annual_min: 129295.39,
        annual_max: 168125.56,
        annual_basis: "published",
        effective_from: "2027-01-02",
      }),
    ]);
  });

  it("makes the future row current once its date arrives", () => {
    const { byKey } = validate(PORT_HUENEME_FIXTURE, "2027-01-02");
    expect(byKey.get("city-clerk")?.pay).toMatchObject({ min: 62.16, max: 80.83, effective_from: "2027-01-02" });
    expect(byKey.get("city-clerk")?.pay_variants).toEqual([]);
  });

  it("uses the most recently effective schedule when a class is in two, the other as a variant", () => {
    const { byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    const peo = byKey.get("parking-enforcement-officer");
    expect(peo?.bargaining_unit).toBe("SEIU");
    expect(peo?.pay).toMatchObject({ min: 26.24, max: 34.11, unit: "hourly", annual_min: 54583.27, annual_max: 70958.24, effective_from: "2026-10-12" });
    expect(peo?.pay_variants).toEqual([
      expect.objectContaining({ bargaining_unit: "PHPOA", label: "PHPOA, from 7/6/2026", unit: "monthly", min: 4707.47, max: 6119.72, annual_min: 56489.68, annual_max: 73436.58 }),
    ]);
    expect(result.confirm.some((c) => c.includes('"Parking Enforcement Officer" is in 2 schedules'))).toBe(true);
  });

  it("stores PHPOA rows as monthly, and flags sworn rows whose annual implies 2,184 hours", () => {
    const { byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    expect(byKey.get("police-officer")?.pay).toMatchObject({ unit: "monthly", min: 8617.58, max: 11204.27, annual_min: 103410.96, annual_max: 134451.27 });
    expect(result.confirm.some((c) => c.includes("hourly x 2184") && c.includes("Police Officer"))).toBe(true);
  });

  it("reads the single-rate trainee row as hourly, with a confirm", () => {
    const { byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    expect(byKey.get("police-officer-trainee")?.pay).toMatchObject({ min: 34.38, max: 34.38, unit: "hourly", annual_min: 71510.4, effective_from: "2026-07-06" });
    expect(byKey.get("police-officer-trainee")?.bargaining_unit).toBe("Unrep");
    expect(result.confirm.filter((c) => c.includes("Police Officer Trainee"))).toHaveLength(2);
  });

  it("leaves pay null for a title listed twice in one schedule", () => {
    const { byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    const pt = byKey.get("parking-enforcement-officer-p-t");
    expect(pt?.pay).toBeNull();
    expect(pt?.employment_type).toBe("part_time");
    expect(pt?.pay_variants.map((v) => [v.label, v.min, v.max])).toEqual([
      ["Part Time Unrep, from 7/1/2024 (row 1 of 2)", 25.6, 33.71],
      ["Part Time Unrep, from 7/1/2024 (row 2 of 2)", 25.85, 34.04],
    ]);
    expect(result.confirm.some((c) => c.includes('"Parking Enforcement Officer P/T" is listed 2 times'))).toBe(true);
  });

  it("applies a dated footnote to an asterisked title and flags an asterisk without one", () => {
    const { byKey, result } = validate(PORT_HUENEME_FIXTURE, TODAY);
    expect(byKey.get("recreation-assistant-p-t")?.title).toBe("Recreation Assistant P/T");
    expect(byKey.get("recreation-assistant-p-t")?.pay).toMatchObject({ min: 23.1, max: 30.02, annual_basis: "computed", annual_min: 48048, effective_from: "2025-06-23" });
    expect(byKey.get("senior-code-compliance-officer")?.pay?.effective_from).toBe("2026-10-12");
    expect(result.confirm.some((c) => c.includes("asterisk") && c.includes("Code Compliance Officer Senior"))).toBe(true);
  });

  it("keeps all ten seasonal steps", () => {
    const { byKey } = validate(PORT_HUENEME_FIXTURE, TODAY);
    const lg = byKey.get("lifeguard-assistant-junior-coordinator-and-assistant-lead");
    expect(lg?.employment_type).toBe("seasonal");
    expect(lg?.pay?.steps).toEqual([21, 21.69, 22.34, 23.01, 23.7, 24.41, 25.15, 25.9, 26.68, 27.4]);
    expect(lg?.pay).toMatchObject({ min: 21, max: 27.4, annual_min: 43680, annual_max: 56992 });
  });
});

describe("blockPay refuses rows it cannot check", () => {
  const parsed = parseSalaryTable(PORT_HUENEME_FIXTURE);
  const seiu = parsed.sections[2]?.columns ?? null;
  const block = parsed.blocks.find((b) => b.title === "Code Compliance Officer Senior*");

  it("rejects an annual that is not hourly x 2,080", () => {
    if (!block) throw new Error("fixture block missing");
    const broken = structuredClone(block);
    const top = broken.rows[2];
    if (top) top.amounts.annual = 120000;
    expect(blockPay(broken, seiu)).toMatchObject({ pay: null });
    expect(blockPay(broken, seiu).reason).toContain("not hourly x 2080");
  });

  it("rejects amounts out of order and a missing amount", () => {
    if (!block) throw new Error("fixture block missing");
    const swapped = structuredClone(block);
    const [base, , top] = swapped.rows;
    if (base && top) [base.amounts, top.amounts] = [top.amounts, base.amounts];
    expect(blockPay(swapped, seiu).reason).toContain("not in order");
    const missing = structuredClone(block);
    if (missing.rows[1]) missing.rows[1].amounts.hourly = null;
    expect(blockPay(missing, seiu).reason).toContain("missing or did not parse");
  });
});

// ---------------------------------------------------------------------------
// The real cached PDF (.cache/gov/city-of-port-hueneme/), when present
// ---------------------------------------------------------------------------

const SURVEY_SHA = "739f49f2deabce0c1850fab2c6fbe305773fa2b6590088ee49acbee392fdc42d";

function cachedPdf(): { path: string; meta: FetchedSource } | null {
  const dir = path.join(process.cwd(), ".cache", "gov", agency.slug);
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".meta.json"))) {
    const meta = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as FetchedSource;
    if (meta.url === DOC_URL && existsSync(meta.path)) return { path: meta.path, meta: { ...meta, from_cache: true } };
  }
  return null;
}

const cached = cachedPdf();

describe.skipIf(cached === null)("the real cached View/10402", () => {
  it("parses every block into a valid classes.json", async () => {
    if (!cached) return;
    const pdf = await extractPdfItems(new Uint8Array(readFileSync(cached.path)));
    const parsed = parseSalaryTable(pdf);
    const { file, byKey } = validate(pdf, TODAY, cached.meta);
    expect(parsed.leftovers).toEqual([]);
    expect(parsed.sections.every((s) => s.effective !== null && s.columns !== null)).toBe(true);
    expect(file.source_documents[0]).toMatchObject({ sha256: cached.meta.sha256, bytes: cached.meta.bytes, status: "hr_report" });
    // Every class has pay or a variant: nothing is silently dropped.
    expect(file.classes.every((c) => c.pay !== null || c.pay_variants.length > 0)).toBe(true);
    if (cached.meta.sha256 === SURVEY_SHA) {
      expect(parsed.sections).toHaveLength(5);
      expect(parsed.blocks).toHaveLength(117);
      expect(file.counts).toEqual({ classes: 114, with_pay: 75, skipped: 0 });
      expect(file.classes.filter((c) => c.pay === null && c.bargaining_unit !== null && /Management/.test(c.bargaining_unit))).toHaveLength(38);
      // Survey spot check: Streets Maintenance Worker I is $44,270.96 in the PDF ($44,262.40 on NEOGOV).
      expect(byKey.get("streets-maintenance-worker-1")?.pay).toMatchObject({ min: 21.28, max: 27.68, annual_min: 44270.96, annual_max: 57581.03 });
      expect(byKey.get("streets-maintenance-worker-lead")?.pay).toMatchObject({ annual_min: 79520.24, annual_max: 103370.87 });
      expect(byKey.get("water-safety-swim-instructor-aide-p-t")?.pay).toMatchObject({ effective_from: "2025-03-17", steps: expect.any(Array) });
    }
  });
});

describe("registry", () => {
  it("is registered", () => {
    expect(PARSERS).toContain(portHuenemeParser);
    expect(portHuenemeParser.agency).toBe(agency.slug);
  });
});
