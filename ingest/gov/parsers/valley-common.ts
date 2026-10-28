/**
 * Small helpers shared by the Santa Paula, Fillmore and Ojai pay schedule parsers (the survey's
 * "Valley cities"). Nothing here guesses: a cell that is not a clean amount, dash or blank is "bad".
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { MAX_ANNUAL, MAX_RANGE_RATIO, annualize, type PayUnit } from "../contract";
import type { FetchedSource } from "../fetch";
import { collapseWhitespace, parseMoney } from "../normalize";
import type { ColumnSpec, PdfItem } from "../pdf";

/** One table cell: an amount, an explicit dash, nothing at all, or text that is not an amount. */
export type Cell =
  | { kind: "value"; value: number; text: string }
  | { kind: "dash"; text: string }
  | { kind: "blank" }
  | { kind: "bad"; text: string };

/** Classify a cell's text. "-" (or an en dash) is an explicit dash; any other non-amount is "bad". */
export function cell(raw: string | undefined): Cell {
  const text = collapseWhitespace(raw ?? "");
  if (text === "") return { kind: "blank" };
  if (/^[-–—]+$/.test(text)) return { kind: "dash", text };
  const value = parseMoney(text);
  return value === null ? { kind: "bad", text } : { kind: "value", value, text };
}

/** The value of a cell, or null. */
export function cellValue(c: Cell | undefined): number | null {
  return c?.kind === "value" ? c.value : null;
}

/** True for a cell that holds nothing (blank or an explicit dash). */
export function isEmptyCell(c: Cell | undefined): boolean {
  return c === undefined || c.kind === "blank" || c.kind === "dash";
}

export function cellText(c: Cell): string {
  return c.kind === "blank" ? "" : c.text;
}

/**
 * Steps from a row of cells: every cell an amount (a full step row), or only the first an amount and
 * the rest empty (a flat rate). Anything else is reported, never filled in.
 */
export function stepsFromCells(cells: readonly Cell[]): { min: number; max: number; steps: number[] | null } | { problem: string } {
  const bad = cells.filter((c) => c.kind === "bad");
  if (bad.length > 0) return { problem: `unreadable amount ${bad.map((c) => `"${cellText(c)}"`).join(", ")}` };
  const values = cells.map(cellValue);
  if (values.every((v) => v !== null)) {
    const steps = values as number[];
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1];
      const cur = steps[i];
      if (prev !== undefined && cur !== undefined && cur < prev) return { problem: `step ${i + 1} (${cur}) is below step ${i} (${prev})` };
    }
    const first = steps[0];
    const last = steps[steps.length - 1];
    if (first === undefined || last === undefined) return { problem: "no steps" };
    return { min: first, max: last, steps };
  }
  const first = values[0];
  if (first !== null && first !== undefined && cells.slice(1).every(isEmptyCell)) {
    return { min: first, max: first, steps: null };
  }
  const printed = cells.map((c) => cellText(c) || "(blank)").join(" | ");
  return { problem: `unexpected step pattern: ${printed}` };
}

/** Mirrors the contract's tolerance for a published annual figure: within $1 or 0.5%. */
export function publishedClose(published: number, computed: number): boolean {
  return Math.abs(published - computed) <= Math.max(1, computed * 0.005);
}

/** The contract's sanity limits on a range, checked before building pay so a bad row becomes a confirm item. */
export function rangeProblem(min: number, max: number, unit: PayUnit, hoursPerYear: number): string | null {
  if (min > max) return `min ${min} is above max ${max}`;
  if (max / min > MAX_RANGE_RATIO) return `max/min spread ${(max / min).toFixed(2)} is above ${MAX_RANGE_RATIO}`;
  const annualMax = annualize(max, unit, hoursPerYear);
  if (annualMax > MAX_ANNUAL) return `annualized max ${annualMax} is above ${MAX_ANNUAL}`;
  return null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function iso(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** "July 1, 2026" -> "2026-07-01"; null for anything else. */
export function parseLongDate(raw: string): string | null {
  const m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(collapseWhitespace(raw));
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  if (month === 0) return null;
  return iso(Number(m[3]), month, Number(m[2]));
}

/** "06/23/26" or "06/23/2026" -> "2026-06-23"; null for anything else (including "01/01/026"). */
export function parseSlashDate(raw: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(raw.trim());
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return iso(year, Number(m[1]), Number(m[2]));
}

/**
 * Column ranges from header labels' left edges: each column runs from its label's left edge minus
 * `pad` to the next label's left edge minus `pad`; the last is open-ended.
 */
export function columnsFromStarts(labels: readonly { key: string; x: number }[], pad = 3): ColumnSpec[] {
  const sorted = [...labels].sort((p, q) => p.x - q.x);
  return sorted.map((l, i) => {
    const next = sorted[i + 1];
    return { key: l.key, x0: l.x - pad, x1: next ? next.x - pad : Infinity };
  });
}

/** Centre of an item along the baseline. */
export function centerX(it: Pick<PdfItem, "x" | "width">): number {
  return it.x + it.width / 2;
}

/**
 * The cached copy of an auto-fetch document (from its .meta.json sidecar in .cache/gov/<agency>/),
 * or null when it has not been downloaded. Synchronous so tests can decide at collection time to
 * check totals against the real file, without touching the network.
 */
export function findCachedSource(agencySlug: string, url: string, cacheRoot = path.join(process.cwd(), ".cache", "gov")): FetchedSource | null {
  const dir = path.join(cacheRoot, agencySlug);
  if (!existsSync(dir)) return null;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".meta.json"))) {
    try {
      const meta = JSON.parse(readFileSync(path.join(dir, name), "utf8")) as Omit<FetchedSource, "from_cache">;
      if (meta.url === url && existsSync(meta.path)) return { ...meta, from_cache: true };
    } catch {
      continue;
    }
  }
  return null;
}
