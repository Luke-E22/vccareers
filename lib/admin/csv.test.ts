import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { SWEEP_COLUMNS } from "@/lib/data/sweep";
import {
  CSV_BOM,
  attachmentHeader,
  countyDateStamp,
  csvCellText,
  csvFilename,
  escapeCsvCell,
  neutralizeFormula,
  restoreFormula,
  toCsv,
} from "./csv";
import { EMPLOYER_EXPORT_COLUMNS, employerExportRow, employersCsv, employersCsvFilename } from "./employer-csv";
import type { AdminEmployer } from "./types";

describe("formula injection", () => {
  it.each(["=SUM(A1:A2)", "+1 805 555 0100", "-2", "@cmd", "\tTabbed", "\rCarriage"])("neutralizes %j with a leading apostrophe", (text) => {
    expect(neutralizeFormula(text)).toBe(`'${text}`);
    expect(restoreFormula(neutralizeFormula(text))).toBe(text);
  });

  it.each(["Haas Automation", "805-555-0100", "a=b", "", "'quoted already", "1+1"])("leaves %j alone", (text) => {
    expect(neutralizeFormula(text)).toBe(text);
    expect(restoreFormula(text)).toBe(text);
  });

  it("neutralizes every item of a list and quotes cells with a semicolon, for semicolon-separator spreadsheets", () => {
    expect(csvCellText(["ventura", '=HYPERLINK("http://evil.example")'])).toBe(`ventura;'=HYPERLINK("http://evil.example")`);
    expect(escapeCsvCell(["ventura", "=1+1"])).toBe(`"ventura;'=1+1"`);
    expect(escapeCsvCell("x;=1+1")).toBe(`"x;=1+1"`);
    expect(escapeCsvCell("Oxnard;Ventura")).toBe(`"Oxnard;Ventura"`);
  });

  it("neutralizes before quoting, so a quoted formula is still text", () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil.example","x")')).toBe(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(escapeCsvCell("=1,2")).toBe(`"'=1,2"`);
  });
});

describe("cells", () => {
  it("quotes commas, quotes and line breaks (RFC 4180)", () => {
    expect(escapeCsvCell("Oxnard, CA")).toBe('"Oxnard, CA"');
    expect(escapeCsvCell('Say "hi"')).toBe('"Say ""hi"""');
    expect(escapeCsvCell("line one\nline two")).toBe('"line one\nline two"');
    expect(escapeCsvCell("plain")).toBe("plain");
  });

  it("writes null as empty, lists with semicolons, booleans and numbers as text, dates as ISO", () => {
    expect(csvCellText(null)).toBe("");
    expect(csvCellText(undefined)).toBe("");
    expect(csvCellText(["Oxnard", "Ventura"])).toBe("Oxnard;Ventura");
    expect(csvCellText(true)).toBe("true");
    expect(csvCellText(3)).toBe("3");
    expect(csvCellText(new Date("2026-10-28T17:00:00Z"))).toBe("2026-10-28T17:00:00.000Z");
  });
});

describe("toCsv", () => {
  it("starts with a UTF-8 BOM, uses CRLF, ends with a line break, and parses back", () => {
    const csv = toCsv(["a", "b"], [{ a: "Ñame, Inc.", b: "=x" }, { a: null, b: ["p", "q"], extra: "ignored" }]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe(`${CSV_BOM}a,b\r\n"Ñame, Inc.",'=x\r\n,"p;q"\r\n`);
    expect(parse(csv, { bom: true })).toEqual([["a", "b"], ["Ñame, Inc.", "'=x"], ["", "p;q"]]);
  });
});

describe("file names", () => {
  it("dates the file in Pacific time", () => {
    // 2026-10-29 03:00 UTC is still the evening of October 28 in Ventura County.
    expect(countyDateStamp(new Date("2026-10-29T03:00:00Z"))).toBe("2026-10-28");
    expect(csvFilename("Employers", new Date("2026-10-29T03:00:00Z"))).toBe("vccareer-employers-2026-10-28.csv");
    expect(employersCsvFilename(new Date("2026-01-02T20:00:00Z"))).toBe("vccareer-employers-2026-01-02.csv");
    expect(attachmentHeader('a"b.csv')).toBe('attachment; filename="ab.csv"');
  });
});

const EMPLOYER: AdminEmployer = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "example-co",
  name: "Example Co",
  website: "https://example.com",
  careers_url: null,
  industry_slug: "manufacturing",
  industry_name: "Manufacturing",
  sector: "private",
  size: "50-249",
  hq_city: "Oxnard",
  cities: ["Oxnard", "Camarillo"],
  region: ["west", "east"],
  summary: "Makes test parts in Oxnard.",
  description: null,
  logo_url: null,
  status: "basic",
  published: true,
  claimed_at: null,
  claim_pending: false,
  claim_requested_email: null,
  email_domain: "example.com",
  source: "Fixture",
  source_url: "https://example.com/source",
  outreach_status: "contacted",
  contact_name: "Pat Example",
  contact_title: "HR lead",
  contact_email: "pat@example.com",
  contact_phone: "+1 805 555 0100",
  last_contacted_at: "2026-10-20T07:00:00.000Z",
  next_followup_at: null,
  outreach_notes: "@mention, then follow up",
  priority: 2,
  career_type_slugs: ["cnc-machinist", "welder"],
  career_type_titles: ["CNC machinist", "Welder"],
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-20T00:00:00Z",
};

describe("employers export", () => {
  it("starts with the sweep columns in the sweep's order, then status, outreach and the rest", () => {
    expect(EMPLOYER_EXPORT_COLUMNS.slice(0, SWEEP_COLUMNS.length)).toEqual([...SWEEP_COLUMNS]);
    for (const c of ["status", "published", "outreach_status", "last_contacted_at", "next_followup_at", "career_types", "claim_pending", "id"]) {
      expect(EMPLOYER_EXPORT_COLUMNS).toContain(c);
    }
    expect(new Set(EMPLOYER_EXPORT_COLUMNS).size).toBe(EMPLOYER_EXPORT_COLUMNS.length);
  });

  it("writes one row per employer in the sweep's formats, formulas neutralized", () => {
    const csv = employersCsv([EMPLOYER]);
    const [header, row] = parse(csv, { bom: true }) as string[][];
    expect(header).toEqual([...EMPLOYER_EXPORT_COLUMNS]);
    const cell = (c: string) => row![header!.indexOf(c)];
    expect(cell("industry")).toBe("manufacturing");
    expect(cell("cities")).toBe("Oxnard;Camarillo");
    expect(cell("career_types")).toBe("cnc-machinist;welder");
    expect(cell("contact_phone")).toBe("'+1 805 555 0100");
    expect(cell("outreach_notes")).toBe("'@mention, then follow up");
    expect(cell("published")).toBe("true");
    expect(cell("priority")).toBe("2");
    expect(cell("next_followup_at")).toBe("");
    expect(Object.keys(employerExportRow(EMPLOYER))).toEqual([...EMPLOYER_EXPORT_COLUMNS]);
  });

  it("writes only the header for an empty view", () => {
    expect(employersCsv([])).toBe(`${CSV_BOM}${EMPLOYER_EXPORT_COLUMNS.join(",")}\r\n`);
  });
});
