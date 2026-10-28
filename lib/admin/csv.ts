/**
 * CSV for the admin exports: RFC 4180 quoting, UTF-8 with a byte order mark (so Excel reads the
 * accents in names), CRLF line ends, and spreadsheet formula injection blocked: a cell that starts
 * with =, +, -, @, a tab or a carriage return gets a leading apostrophe, so Excel, Numbers and
 * Google Sheets show it as text instead of running it (OWASP "CSV injection").
 *
 * Each item of a list cell (joined with ";") is neutralized too, and any cell holding a ";" is
 * quoted: Excel set to a semicolon list separator would otherwise split "ventura;=HYPERLINK(...)"
 * into two cells and run the second.
 *
 * Pure, client-safe. The import side (lib/admin/import.ts) strips that apostrophe again, so an
 * exported file round-trips.
 */

export const CSV_BOM = "﻿";
export const CSV_CONTENT_TYPE = "text/csv; charset=utf-8";

const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",;\t\r\n]/;

/**
 * A cell's text: null and undefined as empty, arrays joined with ";" (the sweep's list format) with
 * each item formula-neutralized, dates as ISO.
 */
export function csvCellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((item) => neutralizeFormula(csvCellText(item))).join(";");
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/** Prefixes an apostrophe when the text would start a spreadsheet formula. */
export function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/** Undoes neutralizeFormula: drops the apostrophe in front of a formula character. */
export function restoreFormula(text: string): string {
  return text.length > 1 && text.startsWith("'") && FORMULA_START.test(text.slice(1)) ? text.slice(1) : text;
}

/** One CSV field: formula-neutralized, then quoted when it holds a comma, semicolon, quote, tab or line break. */
export function escapeCsvCell(value: unknown): string {
  const text = neutralizeFormula(csvCellText(value));
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function csvLine(cells: readonly unknown[]): string {
  return cells.map(escapeCsvCell).join(",");
}

/**
 * The whole file: BOM, the header row, one line per row in column order, CRLF between lines and
 * after the last. Keys of a row that are not columns are left out.
 */
export function toCsv(columns: readonly string[], rows: readonly Readonly<Record<string, unknown>>[]): string {
  const lines = [csvLine(columns), ...rows.map((row) => csvLine(columns.map((c) => row[c])))];
  return `${CSV_BOM}${lines.join("\r\n")}\r\n`;
}

/** YYYY-MM-DD in Pacific time (the county's date, so an evening export is not dated tomorrow). */
export function countyDateStamp(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** "vccareer-employers-2026-10-28.csv". The prefix is reduced to a safe slug. */
export function csvFilename(name: string, at: Date): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "export";
  return `vccareer-${slug}-${countyDateStamp(at)}.csv`;
}

/** Content-Disposition for a download (the filename is ASCII by construction). */
export function attachmentHeader(filename: string): string {
  return `attachment; filename="${filename.replace(/["\\\r\n]/g, "")}"`;
}
