import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAgency, getDocument } from "../agencies";
import { ClassesFileSchema } from "../contract";
import type { FetchedSource } from "../fetch";
import { extractPdfItems, groupLines, type PdfText } from "../pdf";
import { buildClassesFile } from "../runner";
import {
  HOURLY_CSV_HEADER,
  HOURLY_DOCUMENT_ID,
  buildMoorparkResult,
  fixOcrNumeral,
  isoFromMonthName,
  isWholeHourlyAnnual,
  moorparkParser,
  parseExhibitA,
  parseHourlyPlanCsv,
  parseOcrAmount,
  parsePlanText,
  voteAnnual,
} from "./city-of-moorpark";
import { MOORPARK_FIXTURE } from "./fixtures/city-of-moorpark-items";
import { PARSERS } from "./index";

const agency = getAgency("city-of-moorpark");
const DOC_URL = getDocument(agency, "salary-plan-2026-4422").url ?? "";
const HOURLY_URL = getDocument(agency, "hourly-plan-2026-4384").url ?? "";

function fakeFetched(over: Partial<FetchedSource> = {}): FetchedSource {
  return {
    agency: agency.slug,
    url: DOC_URL,
    final_url: DOC_URL,
    path: "/dev/null",
    retrieved_at: "2026-10-28T09:44:16.325Z",
    sha256: "772da9a874c604befe8e50798febe8aeb55916e565609439c20320d76a80c96d",
    bytes: 1439214,
    content_type: "application/pdf",
    last_modified: null,
    etag: null,
    robots: [],
    previous_sha256: null,
    from_cache: true,
    ...over,
  };
}

const hourlyFetched = fakeFetched({ url: HOURLY_URL, final_url: HOURLY_URL, sha256: "a7368851468270096b5492f74fa78e5a6f5dbfedb67dc7d31300f13733983605", bytes: 1384951 });

function validate(pdf: Pick<PdfText, "items">, hourly: Parameters<typeof buildMoorparkResult>[3] = { fetched: hourlyFetched, pages: 4, textItems: 0 }, fetched = fakeFetched()) {
  const result = buildMoorparkResult(agency, pdf, fetched, hourly);
  const file = ClassesFileSchema.parse(buildClassesFile(agency, moorparkParser, result, new Date("2026-10-28T12:00:00.000Z")));
  return { result, file, byKey: new Map(file.classes.map((c) => [c.key, c])) };
}

describe("hourly plan hand transcription (CSV)", () => {
  const csv = [
    "# Typed from the scan of View/20657 (test data, not the real plan)",
    "# adoption_ref: Resolution No. 2026-4384",
    "# adopted_date: 2026-03-18",
    "# effective_date: not-a-date",
    HOURLY_CSV_HEADER.join(","),
    "Test Hourly Position I,1,20.00,20.50,21.01,21.54,22.08,3",
    "Test Flat Position,,25.00,,,,,4",
    "Gap Row,2,20.00,,21.00,,,3",
    "Jump Row,2,20.00,30.00,,,,3",
    "Short Row,2,20.00",
  ].join("\n");

  it("reads rows and facts, and refuses anything it cannot read exactly", () => {
    const parsed = parseHourlyPlanCsv(csv);
    expect(parsed.facts).toEqual({ adoption_ref: "Resolution No. 2026-4384", adopted_date: "2026-03-18" });
    expect(parsed.rows.map((r) => [r.title, r.range, r.steps, r.page])).toEqual([
      ["Test Hourly Position I", "1", [20, 20.5, 21.01, 21.54, 22.08], 3],
      ["Test Flat Position", null, [25], 4],
    ]);
    expect(parsed.problems).toHaveLength(4);
    expect(parsed.problems[0]).toMatch(/effective_date must be YYYY-MM-DD/);
    expect(parseHourlyPlanCsv("title,steps\nX,1").problems[0]).toMatch(/^header must be/);
  });

  it("adds the positions as classes from the hourly plan document", () => {
    const withCsv = buildMoorparkResult(agency, MOORPARK_FIXTURE, fakeFetched(), { fetched: hourlyFetched, pages: 4, textItems: 0 }, {
      file: { agency: agency.slug, name: "hourly-plan-2026-4384.csv", path: "/dev/null", bytes: csv.length, sha256: "1".repeat(64), modified_at: "2026-10-28T00:00:00.000Z" },
      text: csv,
    });
    const file = ClassesFileSchema.parse(buildClassesFile(agency, moorparkParser, withCsv, new Date("2026-10-28T12:00:00.000Z")));
    const doc = file.source_documents.find((d) => d.id === HOURLY_DOCUMENT_ID);
    expect(doc).toMatchObject({ status: "adopted", adoption_ref: "Resolution No. 2026-4384", adopted_date: "2026-03-18", effective_date: null, access_method: "auto" });
    const c = file.classes.find((x) => x.title === "Test Hourly Position I");
    expect(c).toMatchObject({ source_document_id: HOURLY_DOCUMENT_ID, range_code: "1", caveats: ["annual_is_full_time_equivalent"], pay: { unit: "hourly", min: 20, max: 22.08, annual_max: 45926.4 } });
    expect(c?.raw_row).toMatch(/^hourly-plan-2026-4384\.csv line 6 \(scan p\. 3\): /);
    expect(file.counts.skipped).toBe(2 + 4);
    expect(file.confirm.filter((x) => x.includes("hourly-plan-2026-4384.csv"))).toHaveLength(5);
  });
});

describe("OCR helpers", () => {
  it("reads trailing OCR numerals as roman numerals and leaves everything else alone", () => {
    expect(fixOcrNumeral("Office Assistant 111")).toEqual({ title: "Office Assistant III", fixed: true });
    expect(fixOcrNumeral("Office Assistant Ill")).toEqual({ title: "Office Assistant III", fixed: true });
    expect(fixOcrNumeral("Deputy City Clerk 11")).toEqual({ title: "Deputy City Clerk II", fixed: true });
    expect(fixOcrNumeral("Recreation Assistant ll")).toEqual({ title: "Recreation Assistant II", fixed: true });
    expect(fixOcrNumeral("Office Assistant II")).toEqual({ title: "Office Assistant II", fixed: false });
    expect(fixOcrNumeral("Recreation Leader IV")).toEqual({ title: "Recreation Leader IV", fixed: false });
    expect(fixOcrNumeral("Deputy City Clerk")).toEqual({ title: "Deputy City Clerk", fixed: false });
  });

  it("parses scanned amounts only when the reading is unambiguous", () => {
    expect(parseOcrAmount("$85,84")).toBe(85.84);
    expect(parseOcrAmount("228,571,20")).toBe(228571.2);
    expect(parseOcrAmount("183.!.060.80")).toBe(183060.8);
    expect(parseOcrAmount("192~316.80")).toBe(192316.8);
    expect(parseOcrAmount("s 10,788.27")).toBe(10788.27);
    expect(parseOcrAmount("$1,809.60")).toBe(1809.6);
    for (const bad of ["83.7S", "106,~5~~~0", "$10_8,99~.oo", "18?~574.40", "681_140.80", "77l126.4Q", "2A94.40", "$"]) expect(parseOcrAmount(bad)).toBeNull();
  });

  it("accepts a step only when two readings agree", () => {
    // Range 95 step I: the hourly reads $116.45, but biweekly and annual agree on $115.45/hr.
    expect(voteAnnual(116.45, 9236, 20011.33, 240136)).toEqual({ annual: 240136, outvoted: 1 });
    expect(voteAnnual(18.56, null, null, 38604.8)).toEqual({ annual: 38604.8, outvoted: 0 });
    expect(voteAnnual(null, 1484.8, null, null)).toEqual({ annual: null, outvoted: 1 });
    // Monthly x 12 as a tie-breaker.
    expect(voteAnnual(null, null, 3217.07, 38604.8)).toEqual({ annual: 38604.8, outvoted: 0 });
    expect(voteAnnual(18.57, 1484.8, null, 38605.8)).toEqual({ annual: null, outvoted: 3 });
    expect(isWholeHourlyAnnual(38604.8)).toBe(true);
    expect(isWholeHourlyAnnual(38605.8)).toBe(false);
    expect(isoFromMonthName("July 1, 2026")).toBe("2026-07-01");
    expect(isoFromMonthName("Juli 1, 2026")).toBeNull();
  });
});

describe("text listings (fixture of real rows)", () => {
  const text = parsePlanText(groupLines(MOORPARK_FIXTURE.items));

  it("reads the resolution's own facts", () => {
    expect(text.facts).toEqual({
      adoption_ref: "Resolution No. 2026-4422",
      adopted_date: "2026-07-01",
      rescinds: "Resolution No. 2026-4385",
      effective_clause: "the first full pay period commencing on or after July 1, 2026",
      paycheck_date: "2026-07-17",
      paycheck_text: "July 17, 2026",
    });
  });

  it("reads Section 1 and both class tables, with OCR numerals fixed", () => {
    const count = (s: string) => text.rows.filter((r) => r.source === s).length;
    expect([count("section1"), count("by_range"), count("by_title")]).toEqual([8, 8, 8]);
    expect(text.unparsed).toEqual([]);
    expect(text.rows.find((r) => r.source === "section1" && r.printed_title === "Office Assistant Ill")).toMatchObject({ title: "Office Assistant III", range: "41", type: "Competitive" });
    expect(text.rows.find((r) => r.source === "by_range" && r.title === "Public Works Technician I")).toMatchObject({ range: "41", min: 51979.2, max: 69867.2 });
    expect(text.rows.find((r) => r.source === "by_title" && r.title === "Public Works Technician I")).toMatchObject({ range: "46", min: 58739.2, max: 78998.4 });
  });
});

describe("Exhibit A step tables (fixture of real rows)", () => {
  const exhibit = parseExhibitA(MOORPARK_FIXTURE);

  it("reads every range in the fixture, outvoting damaged readings", () => {
    expect([...exhibit.keys()]).toEqual(["51", "50", "49", "46", "45", "41"]);
    expect([...exhibit.values()].every((s) => s.valid)).toBe(true);
    expect(exhibit.get("41")?.annual).toEqual([51979.2, 53227.2, 54558.4, 55931.2, 57304, 58739.2, 60299.2, 61796.8, 63315.2, 64854.4, 66497.6, 68140.8, 69867.2]);
    // Range 50's annual row reads "681_140.80", "73i403.20", "77l126.4Q", "781998.40": hourly and biweekly carry those steps.
    expect(exhibit.get("50")?.unreadable).toBeGreaterThan(0);
    expect(exhibit.get("50")?.annual[2]).toBe(68140.8);
    expect(exhibit.get("50")?.annual[12]).toBe(87235.2);
  });

  it("invalidates a range with a missing row of amounts", () => {
    const annualRow49 = MOORPARK_FIXTURE.items.filter((i) => i.page === 12 && Math.abs(i.y - 162.7) < 1.5 && i.x > 200);
    expect(annualRow49.length).toBeGreaterThanOrEqual(13);
    const broken = parseExhibitA({ items: MOORPARK_FIXTURE.items.filter((i) => !annualRow49.includes(i)) });
    expect(broken.get("49")).toMatchObject({ valid: false });
    expect(broken.get("49")?.problems[0]).toContain("3 rows of amounts");
  });

  it("invalidates neighbouring ranges that disagree", () => {
    // Change range 51's step B hourly, biweekly and annual consistently: the votes accept it, the diagonal check does not.
    const items = MOORPARK_FIXTURE.items.map((i) => {
      if (i.page !== 12 || i.y > 92) return i;
      if (i.str === "32.76" && Math.abs(i.y - 68.4) < 1.5) return { ...i, str: "32.77" };
      if (i.str === "2,620.80" && Math.abs(i.y - 75.6) < 1.5) return { ...i, str: "2,621.60" };
      if (i.str === "68,140.80" && Math.abs(i.y - 90.2) < 1.5) return { ...i, str: "68,161.60" };
      return i;
    });
    const tampered = parseExhibitA({ items });
    expect(tampered.get("51")?.annual[1]).toBe(68161.6);
    expect(tampered.get("51")?.valid).toBe(false);
    expect(tampered.get("50")?.valid).toBe(false);
  });
});

describe("classes (fixture of real rows)", () => {
  it("validates against the contract", () => {
    const { file, result } = validate(MOORPARK_FIXTURE);
    expect(file.classes.map((c) => c.key).sort()).toEqual([
      "account-technician-1",
      "account-technician-2",
      "deputy-city-clerk-1",
      "information-systems-technician-1",
      "office-assistant-3",
      "public-works-technician-1",
      "public-works-technician-2",
      "senior-account-technician",
    ]);
    expect(result.skipped).toBe(2);
    expect(file.source_documents[0]).toMatchObject({
      id: "salary-plan-2026-4422",
      status: "adopted",
      adoption_ref: "Resolution No. 2026-4422",
      adopted_date: "2026-07-01",
      adoption_url: DOC_URL,
      effective_date: null,
    });
    expect(file.source_documents[0]?.notes).toContain("Rescinds Resolution No. 2026-4385");
  });

  it("takes the range two listings agree on and the Exhibit A steps for it", () => {
    const { byKey, result } = validate(MOORPARK_FIXTURE);
    const pw1 = byKey.get("public-works-technician-1");
    expect(pw1?.range_code).toBe("46");
    expect(pw1?.pay).toMatchObject({ unit: "annual", min: 58739.2, max: 78998.4, annual_min: 58739.2, annual_max: 78998.4, effective_from: null });
    expect(pw1?.pay?.steps).toHaveLength(13);
    expect(pw1?.raw_row).toBe(
      "Public Works Technician I 46\nPublic Works Technician I Competitive 41 $51,979.20 $69,867.20\nPublic Works Technician I Competitive 46 $58,739.20 $78,998.40",
    );
    // Exhibit A's own label for the row (step A $4,894.93 a month = range 46) shows the by-range table is the outlier.
    expect(
      result.confirm.some((c) => c.startsWith("[CONFIRM: tell Moorpark HR:") && c.includes('puts "Public Works Technician I" at range 41') && c.includes("$4,894.93 a month") && c.includes("range 46 step A")),
    ).toBe(true);
    expect(byKey.get("public-works-technician-2")?.pay).toMatchObject({ min: 63315.2, max: 85113.6 });
    expect(byKey.get("office-assistant-3")).toMatchObject({ title: "Office Assistant III", range_code: "41", pay: expect.objectContaining({ min: 51979.2, max: 69867.2 }) });
  });

  it("leaves pay null when the range's steps are missing and only one table confirms it", () => {
    const { byKey, result } = validate(MOORPARK_FIXTURE);
    expect(byKey.get("senior-account-technician")?.pay).toBeNull();
    expect(result.confirm.some((c) => c.startsWith('[CONFIRM: pay left null for "Senior Account Technician"'))).toBe(true);
  });

  it("does not make classes of titles found in only one listing", () => {
    const { byKey, result } = validate(MOORPARK_FIXTURE);
    expect(byKey.has("deputy-city-clerk")).toBe(false);
    expect(byKey.has("senior-account-technician-1")).toBe(false);
    expect(byKey.get("deputy-city-clerk-1")?.pay).toMatchObject({ min: 66497.6, max: 89419.2 });
    expect(result.confirm.filter((c) => c.includes("appears only in"))).toHaveLength(1);
    expect(result.confirm.some((c) => c.includes('"Deputy City Clerk 51" has no level numeral. It is read as "Deputy City Clerk I"'))).toBe(true);
  });

  it("falls back to null when Exhibit A cannot confirm a range and the tables disagree", () => {
    const annualRow49 = new Set(MOORPARK_FIXTURE.items.filter((i) => i.page === 12 && Math.abs(i.y - 162.7) < 1.5 && i.x > 200));
    const { byKey, result } = validate({ items: MOORPARK_FIXTURE.items.filter((i) => !annualRow49.has(i)) });
    expect(byKey.get("public-works-technician-2")?.pay).toBeNull();
    expect(result.confirm.some((c) => c.includes("Exhibit A range 49") && c.includes("failed its checks"))).toBe(true);
  });

  it("lists the image-only hourly plan for hand entry", () => {
    const { result } = validate(MOORPARK_FIXTURE);
    expect(result.confirm.some((c) => c.includes("image-only (4 pages, no text layer)") && c.includes(hourlyFetched.sha256))).toBe(true);
    const withText = validate(MOORPARK_FIXTURE, { fetched: hourlyFetched, pages: 4, textItems: 120 }).result;
    expect(withText.confirm.some((c) => c.includes("now has a text layer"))).toBe(true);
    const unfetched = validate(MOORPARK_FIXTURE, null).result;
    expect(unfetched.confirm.some((c) => c.includes("could not be fetched"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The real cached PDFs (.cache/gov/city-of-moorpark/), when present
// ---------------------------------------------------------------------------

const SURVEY_SHA = "772da9a874c604befe8e50798febe8aeb55916e565609439c20320d76a80c96d";

function cachedPdf(url: string): { path: string; meta: FetchedSource } | null {
  const dir = path.join(process.cwd(), ".cache", "gov", agency.slug);
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".meta.json"))) {
    const meta = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as FetchedSource;
    if (meta.url === url && existsSync(meta.path)) return { path: meta.path, meta: { ...meta, from_cache: true } };
  }
  return null;
}

const cached = cachedPdf(DOC_URL);
const cachedHourly = cachedPdf(HOURLY_URL);

describe.skipIf(cached === null)("the real cached View/20897", () => {
  it("cross-checks every class and validates", async () => {
    if (!cached) return;
    const pdf = await extractPdfItems(new Uint8Array(readFileSync(cached.path)));
    const exhibit = parseExhibitA(pdf);
    const { file, byKey } = validate(pdf, { fetched: cachedHourly?.meta ?? hourlyFetched, pages: 4, textItems: 0 }, cached.meta);
    expect(file.source_documents[0]).toMatchObject({ sha256: cached.meta.sha256, bytes: cached.meta.bytes, adoption_ref: "Resolution No. 2026-4422" });
    if (cached.meta.sha256 === SURVEY_SHA) {
      expect(exhibit.size).toBe(73);
      expect([...exhibit.values()].every((s) => s.valid)).toBe(true);
      expect(file.counts).toEqual({ classes: 102, with_pay: 102, skipped: 2 });
      // Survey ladders (official ranges, pay from Resolution 2026-4422).
      const pay = (key: string) => [byKey.get(key)?.range_code, byKey.get(key)?.pay?.min, byKey.get(key)?.pay?.max];
      expect(pay("office-assistant-1")).toEqual(["29", 38604.8, 51979.2]);
      expect(pay("office-assistant-2")).toEqual(["34", 43721.6, 58739.2]);
      expect(pay("office-assistant-3")).toEqual(["41", 51979.2, 69867.2]);
      expect(pay("senior-account-technician")).toEqual(["59", 81016, 108992]);
      expect(pay("finance-accounting-manager")).toEqual(["71", 108992, 146536]);
      expect(byKey.get("city-manager")?.pay).toMatchObject({ min: 252345.6, max: 252345.6, steps: null });
      expect(byKey.get("economic-development-and-planning-manager")?.title).toBe("Economic Development and Planning Manager");
    }
  });
});

describe.skipIf(cachedHourly === null)("the real cached View/20657", () => {
  it("is still image-only", async () => {
    if (!cachedHourly) return;
    const text = await extractPdfItems(new Uint8Array(readFileSync(cachedHourly.path)));
    expect(text.items).toHaveLength(0);
  });
});

describe("registry", () => {
  it("is registered", () => {
    expect(PARSERS).toContain(moorparkParser);
    expect(moorparkParser.agency).toBe(agency.slug);
  });
});
