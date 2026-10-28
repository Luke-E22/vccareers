import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema, roundCents } from "../contract";
import type { FetchedSource } from "../fetch";
import { extractPdfItems, groupLines, type PdfItem, type PdfText } from "../pdf";
import { buildClassesFile } from "../runner";
import {
  ADOPTION_URL,
  bargainingUnitFor,
  buildCountyResult,
  checkUnit,
  countyOfVenturaParser,
  parseClassSalary,
  parseDdMonYyyy,
  parseMmDdYyyy,
  parseReportRow,
  payProblem,
  reportLayout,
  splitWords,
  type ClassSalaryParse,
  type CountyRow,
} from "./county-of-ventura";
import { COUNTY_FIXTURE } from "./fixtures/county-of-ventura-items";
import { PARSERS } from "./index";

const agency = getAgency("county-of-ventura");
const DOC_URL = getDocument(agency, "classsalary").url ?? "";
const now = new Date("2026-10-28T12:00:00.000Z");

function fakeFetched(over: Partial<FetchedSource> = {}): FetchedSource {
  return {
    agency: agency.slug,
    url: DOC_URL,
    final_url: DOC_URL,
    path: "/dev/null",
    retrieved_at: "2026-10-28T05:58:55.684Z",
    sha256: "619a3d587706393ca1cc6fbbd49811d31b2e4885353cdfc1c04f69de65088515",
    bytes: 416402,
    content_type: "application/pdf",
    last_modified: null,
    etag: null,
    robots: [],
    previous_sha256: null,
    from_cache: true,
    ...over,
  };
}

function rowByCode(p: ClassSalaryParse, code: string): CountyRow {
  const r = p.rows.find((x) => x.job_code === code);
  if (!r) throw new Error(`no row ${code}`);
  return r;
}

/** The whole file through the contract, as run.ts would write it. */
function validate(p: ClassSalaryParse, fetched: FetchedSource = fakeFetched()) {
  const result = buildCountyResult(agency, p, fetched);
  const file = buildClassesFile(agency, countyOfVenturaParser, result, now);
  return { result, file, parsed: ClassesFileSchema.safeParse(file) };
}

/** An independent read of a row from its text: every column by regex, no positions. */
const ROW_TEXT_RE = /^([0-9A-Z]{5}) (.+?) (?:(Y) )?([0-9A-Z]{3}) ([NP]) \$([\d,.]+) \$([\d,.]+) \$([\d,.]+) \$([\d,.]+) \$([\d,.]+) \$([\d,.]+)$/;

describe("dates", () => {
  it("reads the report's date formats", () => {
    expect(parseDdMonYyyy("13-SEP-2026")).toBe("2026-09-13");
    expect(parseDdMonYyyy("02-oct-2026")).toBe("2026-10-02");
    expect(parseDdMonYyyy("13-SEPT-2026")).toBeNull();
    expect(parseDdMonYyyy("13-XYZ-2026")).toBeNull();
    expect(parseMmDdYyyy("09/22/2026")).toBe("2026-09-22");
    expect(parseMmDdYyyy("9/22/2026")).toBeNull();
  });
});

describe("splitWords", () => {
  it("splits a merged monospace item into words at their character positions", () => {
    const item: PdfItem = { page: 5, x: 206.64, y: 74, width: 43.2, fontSize: 7.2, fontName: "f", str: "UNION FLSA" };
    const words = splitWords([item]);
    expect(words.map((w) => w.str)).toEqual(["UNION", "FLSA"]);
    expect(words[0]?.x).toBeCloseTo(206.64, 2);
    expect(words[1]?.x).toBeCloseTo(206.64 + 6 * 4.32, 2);
    expect(words[1]?.width).toBeCloseTo(4 * 4.32, 2);
  });
});

describe("fixture: real items from the Pay Period 2026-20 PDF", () => {
  let p: ClassSalaryParse;
  beforeAll(() => {
    p = parseClassSalary(COUNTY_FIXTURE);
  });

  it("recognises each page by its content", () => {
    expect(p.page_kinds.get(2)).toBe("legend");
    expect(p.page_kinds.get(3)).toBe("premium_pay");
    for (const page of [4, 5, 10, 11, 12, 13, 24, 27, 30]) expect(p.page_kinds.get(page)).toBe("report");
  });

  it("reads the pay period header; the beginning date is the effective date", () => {
    expect(p.header).toMatchObject({
      pay_period: "2026-20",
      beginning_date: "2026-09-13",
      ending_date: "2026-09-26",
      issue_date: "2026-10-02",
      run_date: "2026-09-22",
      run_time: "07:55:43",
    });
    // Page 5 chunks the header differently ("26-SEP-2026 Issue Date" is one item); the text is the same.
    expect(p.header_mismatches).toEqual([]);
    expect(p.end_of_report).toBe(true);
  });

  it("finds the columns on a page whose header labels pdfjs merged ('UNION FLSA')", () => {
    const lines = groupLines(COUNTY_FIXTURE.items.filter((i) => i.page === 5)).map((l) => ({ ...l, items: splitWords(l.items) }));
    expect(lines.some((l) => l.items.some((i) => i.str === "UNION FLSA"))).toBe(false);
    const layout = reportLayout(lines);
    expect(layout).not.toBeNull();
    expect(layout?.union_x).toBeCloseTo(204.64, 1);
    expect(layout?.flsa_x).toBeCloseTo(230.56, 1);
    expect(layout?.amounts.map((c) => c.key)).toEqual(["min", "max", "monthly_min", "monthly_max", "annual_min", "annual_max"]);
  });

  it("parses the union legend into a union code -> bargaining unit lookup", () => {
    expect(p.legend_problems).toEqual([]);
    expect(p.legend.size).toBe(44);
    expect(p.legend.get("UPC")).toEqual({ union_code: "UPC", barg_unit: "PC", union: "SEIU", description: "SEIU Administrative Support" });
    expect(p.legend.get("UPK")).toEqual({ union_code: "UPK", barg_unit: "PJ", union: "SEIU", description: "SEIU Supervisory-Clin Coord" });
    expect(p.legend.get("UST")).toEqual({ union_code: "UST", barg_unit: null, union: "SEIU", description: "SEIU Student Workers" });
    expect(p.legend.get("MV1")).toEqual({ union_code: "MV1", barg_unit: null, union: "MGMT", description: "MGMT VCERA Agency Head-GR" });
    expect(p.legend.get("QNU")).toEqual({ union_code: "QNU", barg_unit: null, union: null, description: "No Union Assigned" });
    // Fire Protection District and Sheriff units.
    expect(p.legend.get("FFF")?.description).toBe("VCPFA Safety Retirement");
    expect(p.legend.get("FGF")?.description).toBe("VCPFA General Retirement");
    expect(p.legend.get("FCW")?.description).toBe("VCPFA Fire Control Workers (SR)");
    expect(p.legend.get("MT2")?.description).toBe("MGMT Fire Safety Mgmt");
    expect(p.legend.get("DSS")?.description).toBe("VCDSA Sheriff's Non-sprvsry-SR");
    expect(p.legend.get("DGS")).toMatchObject({ barg_unit: "SS", union: "VCDSA" });
    expect(p.legend.get("MS3")?.description).toBe("MGMT Sheriff Safety Mgmt");
    expect(p.legend.get("VPE")).toMatchObject({ barg_unit: "PE", union: "VEA", description: "VEA Professional Engineers" });
    expect(p.legend.get("CST")).toMatchObject({ union: "VCSCOA", description: "VC Sher Correct Ofrs Assoc-ST" });
    expect(bargainingUnitFor(p.legend, "QNU")).toBeNull();
    expect(bargainingUnitFor(p.legend, "XBJ")).toBeNull();
    expect(bargainingUnitFor(p.legend, "MB2")).toBe("MGMT Asst Agency/Dept Heads");
  });

  it("reads the FLSA key and the premium pay codes", () => {
    expect(p.flsa_key).toEqual({ N: "Nonexempt (hourly rates)", P: "Professional/Exempt (biweekly rates)" });
    expect(p.premium_pay.map((x) => x.code)).toEqual(["01245", "01451"]);
  });

  it("rebuilds rows by position", () => {
    expect(p.problems).toEqual([]);
    expect(p.rows.map((r) => r.job_code)).toEqual(["09101", "09170", "00911", "00403", "09999", "00655", "00550", "N0945", "01570", "00770", "RETIR", "01845"]);
    expect(rowByCode(p, "09101")).toEqual({
      page: 4,
      job_code: "09101",
      description: "APCD AP Control Off/Exec Off",
      at_will: true,
      union_code: "MB2",
      flsa: "P",
      amounts: { min: 7011.42424, max: 10351.55088, monthly_min: 15191.42, monthly_max: 22428.36, annual_min: 182297.03, annual_max: 269140.32 },
      raw_row: "09101 APCD AP Control Off/Exec Off Y MB2 P $7,011.424240 $10,351.550880 $15,191.42 $22,428.36 $182,297.03 $269,140.32",
    });
    expect(rowByCode(p, "00403")).toMatchObject({
      page: 5,
      description: "Accounting Assistant I",
      at_will: false,
      union_code: "UPC",
      flsa: "N",
      amounts: { min: 23, max: 32.199938, monthly_min: 3986.67, monthly_max: 5581.32, annual_min: 47840, annual_max: 66975.87 },
    });
    expect(rowByCode(p, "N0945")).toMatchObject({ description: "Environmental Hlth Spec III-NE", union_code: "UPH", flsa: "N" });
  });

  it("matches an independent regex read of each row's text", () => {
    for (const r of p.rows) {
      const m = ROW_TEXT_RE.exec(r.raw_row);
      expect(m, r.raw_row).not.toBeNull();
      if (!m) continue;
      const n = (i: number) => Number((m[i] ?? "").replace(/,/g, ""));
      expect([m[1], m[2], m[3] === "Y", m[4], m[5]]).toEqual([r.job_code, r.description, r.at_will, r.union_code, r.flsa]);
      expect([n(6), n(7), n(8), n(9), n(10), n(11)]).toEqual([
        r.amounts.min, r.amounts.max, r.amounts.monthly_min, r.amounts.monthly_max, r.amounts.annual_min, r.amounts.annual_max,
      ]);
    }
  });

  it("takes the unit from the printed annual: N hourly, P biweekly, fire N rows biweekly", () => {
    expect(checkUnit(rowByCode(p, "00403"))).toMatchObject({ unit: "hourly", flsa_unit: "hourly", monthly_ok: true });
    expect(checkUnit(rowByCode(p, "09101"))).toMatchObject({ unit: "biweekly", flsa_unit: "biweekly", monthly_ok: true });
    expect(checkUnit(rowByCode(p, "00770"))).toMatchObject({ unit: "biweekly", flsa_unit: "hourly", monthly_ok: true });
    // 38.821209 x 2080 = 80,748.11; the report prints 80,748.12 (its rate has more decimals than it shows).
    const fi = checkUnit(rowByCode(p, "01570"));
    expect(fi.unit).toBe("hourly");
    expect(fi.annual_diff.hourly).toBe(0.01);
  });

  it("flags pay that is not a usable range", () => {
    expect(payProblem(rowByCode(p, "09999"))).toMatch(/nominal rate/);
    expect(payProblem(rowByCode(p, "00655"))).toMatch(/7\.39x/);
    expect(payProblem(rowByCode(p, "RETIR"))).toBe("pay is $0");
    expect(payProblem(rowByCode(p, "00550"))).toBeNull();
  });

  it("builds classes that pass the contract", () => {
    const { result, file, parsed } = validate(p);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 5))).toBe(true);
    expect(result.skipped).toBe(1); // RETIR
    expect(file.counts).toEqual({ classes: 11, with_pay: 9, skipped: 1 });

    const doc = file.source_documents[0];
    expect(doc).toMatchObject({
      id: "classsalary",
      kind: "pay_schedule",
      url: "http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf",
      access_method: "auto",
      effective_date: "2026-09-13",
      adopted_date: null,
      adoption_url: ADOPTION_URL,
      status: "hr_report",
      sha256: "619a3d587706393ca1cc6fbbd49811d31b2e4885353cdfc1c04f69de65088515",
      bytes: 416402,
    });
    expect(doc?.notes).toContain("Pay Period 2026-20");

    const byKey = new Map(file.classes.map((c) => [c.key, c]));
    expect(byKey.get("00403")).toMatchObject({
      title: "Accounting Assistant I",
      class_code: "00403",
      union_code: "UPC",
      bargaining_unit: "SEIU Administrative Support",
      flsa_status: "non_exempt",
      at_will: false,
      source_document_id: "classsalary",
      pay: { min: 23, max: 32.199938, unit: "hourly", hours_per_year: 2080, annual_min: 47840, annual_max: 66975.87, annual_basis: "published", effective_from: "2026-09-13" },
    });
    expect(byKey.get("00770")).toMatchObject({
      title: "Firefighter",
      bargaining_unit: "VCPFA Safety Retirement",
      pay: { min: 3617.64256, max: 4815.39112, unit: "biweekly", annual_min: 94058.71, annual_max: 125200.17 },
    });
    expect(byKey.get("00550")).toMatchObject({ title: "Deputy Sheriff", bargaining_unit: "VCDSA Sheriff's Non-sprvsry-SR", pay: { unit: "hourly" } });
    expect(byKey.get("09101")).toMatchObject({ at_will: true, flsa_status: "exempt", pay: { unit: "biweekly", annual_max: 269140.32 } });
    expect(byKey.get("01570")?.pay?.annual_min).toBe(80748.12);
    expect(byKey.get("n0945")?.class_code).toBe("N0945");
    expect(byKey.get("01845")).toMatchObject({ union_code: "XBJ", bargaining_unit: null });
    expect(byKey.get("09999")?.pay).toBeNull();
    expect(byKey.get("00655")?.pay).toBeNull();
    expect(byKey.has("retir")).toBe(false);
    for (const c of file.classes) expect(c.raw_row).toMatch(/^[0-9A-Z]{5} /);
  });

  it("lists every skipped row, null pay, unit mismatch and unmapped union code under confirm", () => {
    const { file } = validate(p);
    const has = (re: RegExp) => file.confirm.some((c) => re.test(c));
    expect(has(/hr_report/)).toBe(true);
    expect(has(/skipped RETIR Retired Employee/)).toBe(true);
    expect(has(/pay left null for 09999/)).toBe(true);
    expect(has(/pay left null for 00655/)).toBe(true);
    expect(has(/FLSA N .* biweekly rates.*00770 Firefighter/)).toBe(true);
    expect(has(/01570 Fire Inspector II \(\$0\.01\)/)).toBe(true);
    expect(has(/union code XBJ is not in the union legend.*01845 Superior Court Judge/)).toBe(true);
    expect(has(/Market Based Premium Pay.*01245, 01451/)).toBe(true);
    expect(file.confirm.every((c) => c.startsWith("[CONFIRM: ") && c.endsWith("]"))).toBe(true);
  });

  it("reports a malformed row instead of guessing", () => {
    // Drop the annual max amount from 00403's row.
    const y00403 = COUNTY_FIXTURE.items.find((i) => i.page === 5 && i.str === "00403")?.y;
    const broken: PdfText = {
      pages: COUNTY_FIXTURE.pages,
      items: COUNTY_FIXTURE.items.filter((i) => !(i.page === 5 && i.y === y00403 && /66,975\.87/.test(i.str))),
    };
    const bp = parseClassSalary(broken);
    expect(bp.rows.some((r) => r.job_code === "00403")).toBe(false);
    expect(bp.problems).toHaveLength(1);
    expect(bp.problems[0]).toMatchObject({ job_code: "00403", description: "Accounting Assistant I" });
    expect(bp.problems[0]?.reason).toMatch(/annual_max/);
    const { result, parsed } = validate(bp);
    expect(parsed.success).toBe(true);
    expect(result.skipped).toBe(2);
    expect(result.confirm.some((c) => /row not read, 00403 Accounting Assistant I/.test(c))).toBe(true);
  });

  it("rejects text outside the columns", () => {
    const lines = groupLines(COUNTY_FIXTURE.items.filter((i) => i.page === 4)).map((l) => ({ ...l, items: splitWords(l.items) }));
    const layout = reportLayout(lines);
    const line = lines.find((l) => l.text.startsWith("09170"));
    if (!layout || !line) throw new Error("fixture page 4 missing");
    const extra: PdfItem = { page: 4, x: 260, y: line.y, width: 8.64, fontSize: 7.2, fontName: "f", str: "XX" };
    const r = parseReportRow({ ...line, items: [...line.items, extra].sort((a, b) => a.x - b.x) }, layout);
    expect("problem" in r && r.problem.reason).toMatch(/outside the columns/);
  });
});

describe("registration", () => {
  it("is registered once for county-of-ventura", () => {
    expect(PARSERS.filter((x) => x.agency === "county-of-ventura")).toEqual([countyOfVenturaParser]);
    expect(countyOfVenturaParser.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

// ---------------------------------------------------------------------------
// The real cached PDF (.cache/gov/county-of-ventura/), when present
// ---------------------------------------------------------------------------

/** The survey copy: Pay Period 2026-20, retrieved 2026-10-28. Exact totals are pinned only for it. */
const SURVEY_SHA = "619a3d587706393ca1cc6fbbd49811d31b2e4885353cdfc1c04f69de65088515";

function cachedPdf(): { path: string; meta: FetchedSource } | null {
  const dir = path.join(process.cwd(), ".cache", "gov", "county-of-ventura");
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".meta.json"))) {
    const meta = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as FetchedSource;
    const pdf = path.join(dir, path.basename(meta.path));
    if (meta.url === DOC_URL && existsSync(pdf)) return { path: pdf, meta: { ...meta, path: pdf, from_cache: true } };
  }
  return null;
}

const cached = cachedPdf();

describe.skipIf(cached === null)("the real cached classsalary.pdf", () => {
  let p: ClassSalaryParse;
  beforeAll(async () => {
    if (!cached) return;
    const pdf = await extractPdfItems(new Uint8Array(readFileSync(cached.path)));
    p = parseClassSalary(pdf);
  }, 60_000);

  it("reads every line of every report page", () => {
    expect(p.header).not.toBeNull();
    expect(p.header_mismatches).toEqual([]);
    expect(p.end_of_report).toBe(true);
    expect(p.problems).toEqual([]);
    expect(p.rows.length).toBeGreaterThan(1000);
    expect(new Set(p.rows.map((r) => r.job_code)).size).toBe(p.rows.length);
    expect(p.legend.size).toBeGreaterThanOrEqual(40);
    expect(p.flsa_key.N).toMatch(/hourly/);
    expect(p.flsa_key.P).toMatch(/biweekly/);
  });

  it("agrees with an independent regex read of every row's text", () => {
    const misses = p.rows.filter((r) => {
      const m = ROW_TEXT_RE.exec(r.raw_row);
      if (!m) return true;
      const n = (i: number) => Number((m[i] ?? "").replace(/,/g, ""));
      return (
        m[1] !== r.job_code || m[2] !== r.description || (m[3] === "Y") !== r.at_will || m[4] !== r.union_code || m[5] !== r.flsa ||
        n(6) !== r.amounts.min || n(7) !== r.amounts.max || n(8) !== r.amounts.monthly_min || n(9) !== r.amounts.monthly_max ||
        n(10) !== r.amounts.annual_min || n(11) !== r.amounts.annual_max
      );
    });
    expect(misses.map((r) => r.raw_row)).toEqual([]);
  });

  it("prints annual = min/max x 2080 (hourly) or x 26 (biweekly) within a cent on every row, and monthly = annual / 12", () => {
    const noUnit = p.rows.filter((r) => checkUnit(r).unit === null);
    expect(noUnit.map((r) => r.raw_row)).toEqual([]);
    for (const r of p.rows) {
      const c = checkUnit(r);
      const k = c.unit === "biweekly" ? 26 : 2080;
      expect(Math.abs(roundCents(r.amounts.min * k) - r.amounts.annual_min), r.raw_row).toBeLessThanOrEqual(0.011);
      expect(Math.abs(roundCents(r.amounts.max * k) - r.amounts.annual_max), r.raw_row).toBeLessThanOrEqual(0.011);
      expect(c.monthly_ok, r.raw_row).toBe(true);
    }
  });

  it("lists the exceptions: FLSA N rows printing biweekly rates (fire suppression only), one-cent roundings", () => {
    const unitMismatch = p.rows.filter((r) => {
      const c = checkUnit(r);
      return c.unit !== null && c.unit !== c.flsa_unit;
    });
    // Only N -> biweekly happens, and only in the VCPFA safety unit.
    for (const r of unitMismatch) expect([r.flsa, checkUnit(r).unit, r.union_code]).toEqual(["N", "biweekly", "FFF"]);
    const centOff = p.rows.filter((r) => {
      const c = checkUnit(r);
      return c.unit !== null && c.annual_diff[c.unit] > 0;
    });
    if (cached?.meta.sha256 === SURVEY_SHA) {
      expect(unitMismatch.map((r) => `${r.job_code} ${r.description}`)).toEqual([
        "00750 Fire Captain",
        "00760 Fire Engineer",
        "01048 Fire Investigator Specialist",
        "00770 Firefighter",
        "00779 Firefighter Trainee",
      ]);
      expect(centOff.map((r) => `${r.job_code} ${r.description} ${checkUnit(r).annual_diff.hourly}`)).toEqual(["01570 Fire Inspector II 0.01"]);
      expect(p.rows.filter((r) => payProblem(r) !== null).map((r) => r.job_code)).toEqual(["09999", "00655", "RETIR", "TERMI"]);
    }
  });

  it("builds a classes.json that passes the contract, with the Fire District and the Sheriff kept", () => {
    if (!cached) return;
    const { result, file, parsed } = validate(p, cached.meta);
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 5))).toBe(true);
    expect(file.source_documents[0]).toMatchObject({ sha256: cached.meta.sha256, bytes: cached.meta.bytes, status: "hr_report" });
    expect(file.counts.classes + result.skipped).toBe(p.rows.length);
    const byKey = new Map(file.classes.map((c) => [c.key, c]));
    for (const code of ["00770", "00750", "00926"]) expect(byKey.get(code)?.bargaining_unit ?? "", code).toMatch(/^(VCPFA|MGMT Fire)/);
    for (const code of ["00550", "01780", "01995"]) expect(byKey.get(code)?.bargaining_unit ?? "", code).toMatch(/^(VCDSA|MGMT Sheriff)/);
    // Every class with a mapped union code has a bargaining unit name.
    for (const c of file.classes) {
      if (c.union_code && p.legend.get(c.union_code)?.union) expect(c.bargaining_unit, c.key).not.toBeNull();
    }

    if (cached.meta.sha256 === SURVEY_SHA) {
      expect(p.header).toMatchObject({ pay_period: "2026-20", beginning_date: "2026-09-13", ending_date: "2026-09-26", run_date: "2026-09-22" });
      expect(p.rows).toHaveLength(1136);
      expect(p.rows.filter((r) => /^\d{5}$/.test(r.job_code))).toHaveLength(1131);
      expect(p.rows.filter((r) => r.flsa === "N")).toHaveLength(705);
      expect(p.rows.filter((r) => r.flsa === "P")).toHaveLength(431);
      expect(p.rows.filter((r) => r.at_will)).toHaveLength(p.rows.filter((r) => r.raw_row.includes(" Y ")).length);
      expect(p.legend.size).toBe(44);
      expect(p.premium_pay).toHaveLength(10);
      expect(file.counts).toEqual({ classes: 1134, with_pay: 1132, skipped: 2 });
      expect(file.classes.filter((c) => c.pay?.unit === "hourly")).toHaveLength(696);
      expect(file.classes.filter((c) => c.pay?.unit === "biweekly")).toHaveLength(436);
      expect(file.classes.filter((c) => c.bargaining_unit === null).map((c) => c.union_code).sort()).toEqual(
        ["KDP", "KDP", "KDR", "QNU", "QNU", "XBJ", "XBJ", "XBR"],
      );
      expect(file.classes.filter((c) => c.union_code === "FFF")).toHaveLength(8);
      expect(file.classes.filter((c) => c.union_code === "DSS")).toHaveLength(5);
    }
  });
});
