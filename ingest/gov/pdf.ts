/**
 * PDF text with positions, for pay schedules that must be parsed by layout.
 *
 * extractPdfItems reads every text item with pdfjs-dist and converts its position to page
 * (viewport) coordinates at scale 1: x from the left edge, y of the baseline from the top edge, so
 * rotated pages (Fillmore) read like the printed page. groupLines rebuilds rows by y, sorts them
 * by x and merges items that touch (glyph-at-a-time extraction, or a "$" drawn separately from its
 * number). segmentLine and splitColumns turn a line into cells.
 */
import { readFile } from "node:fs/promises";
import { collapseWhitespace } from "./normalize";

export interface PdfItem {
  /** 1-based page number. */
  page: number;
  str: string;
  /** Left edge of the text, in points from the page's left edge. */
  x: number;
  /** Baseline, in points from the page's top edge (grows downward). */
  y: number;
  /** Advance width along the baseline, in points. */
  width: number;
  fontSize: number;
  fontName: string;
}

export interface PdfPageInfo {
  page: number;
  width: number;
  height: number;
  rotation: number;
}

export interface PdfText {
  pages: PdfPageInfo[];
  items: PdfItem[];
}

export interface ExtractOptions {
  /** Only these 1-based pages. */
  pages?: number[];
  /** Keep whitespace-only items (dropped by default; their widths only span gaps). */
  keepBlank?: boolean;
}

/** Text items with page positions for every page (or `opts.pages`). */
export async function extractPdfItems(data: Uint8Array, opts: ExtractOptions = {}): Promise<PdfText> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // pdfjs may detach the buffer it is given; hand it a copy so callers can reuse theirs.
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  try {
    const pages: PdfPageInfo[] = [];
    const items: PdfItem[] = [];
    const wanted = opts.pages ?? Array.from({ length: doc.numPages }, (_v, i) => i + 1);
    for (const pageNo of wanted) {
      if (pageNo < 1 || pageNo > doc.numPages) throw new RangeError(`page ${pageNo} is out of range 1-${doc.numPages}`);
      const page = await doc.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({ page: pageNo, width: viewport.width, height: viewport.height, rotation: page.rotate });
      const content = await page.getTextContent();
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        if (!opts.keepBlank && raw.str.trim() === "") continue;
        const t = raw.transform as number[];
        const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = t;
        const [x = 0, y = 0] = viewport.convertToViewportPoint(e, f) as number[];
        items.push({
          page: pageNo,
          str: raw.str,
          x,
          y,
          width: raw.width,
          fontSize: Math.hypot(a, b) || Math.hypot(c, d) || raw.height,
          fontName: raw.fontName,
        });
      }
      page.cleanup();
    }
    return { pages, items };
  } finally {
    await task.destroy();
  }
}

/** extractPdfItems on a file. */
export async function extractPdfFile(filePath: string, opts: ExtractOptions = {}): Promise<PdfText> {
  return extractPdfItems(new Uint8Array(await readFile(filePath)), opts);
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

export interface PdfLine {
  page: number;
  /** Baseline of the line's first item. */
  y: number;
  /** Items left to right (merged when mergeGap allows). */
  items: PdfItem[];
  /** Items joined; a space where the gap between items is wider than spaceGap. */
  text: string;
  x0: number;
  x1: number;
}

export interface LineOptions {
  /** Items whose baselines differ by at most this many points share a line. Default: 0.3 x font size, at least 1.5. */
  yTolerance?: number;
  /** Merge items whose gap is at most this fraction of the font size (default 0.15). Set to -Infinity to disable. */
  mergeGap?: number;
  /** In `text`, insert a space when the gap is more than this fraction of the font size (default 0.1). */
  spaceGap?: number;
  /** Drop items drawn twice at the same spot (fake bold). Default true. */
  dedupe?: boolean;
}

const end = (it: PdfItem) => it.x + it.width;

/** Drop repeated items with the same text at (almost) the same position, as in fake-bold overprinting. */
export function dropDuplicateItems(items: readonly PdfItem[], tolerance = 0.75): PdfItem[] {
  const kept: PdfItem[] = [];
  for (const it of items) {
    const dup = kept.some((k) => k.page === it.page && k.str === it.str && Math.abs(k.x - it.x) <= tolerance && Math.abs(k.y - it.y) <= tolerance);
    if (!dup) kept.push(it);
  }
  return kept;
}

/**
 * Merge items on one line (already sorted by x) whose gap is at most `gapFraction` of the font
 * size: "4" "2" "," "5" "0" "0" -> "42,500", and "$" + "7,011.42" -> "$7,011.42". Overlaps count as touching.
 */
export function mergeAdjacentItems(sortedLineItems: readonly PdfItem[], gapFraction = 0.15): PdfItem[] {
  const out: PdfItem[] = [];
  for (const it of sortedLineItems) {
    const prev = out[out.length - 1];
    if (prev && prev.page === it.page) {
      const gap = it.x - end(prev);
      const size = Math.max(prev.fontSize, it.fontSize);
      if (gap <= gapFraction * size && it.x >= prev.x - 0.01) {
        out[out.length - 1] = { ...prev, str: prev.str + it.str, width: Math.max(end(prev), end(it)) - prev.x };
        continue;
      }
    }
    out.push({ ...it });
  }
  return out;
}

/** Join items left to right, with a space where the gap is wider than `spaceFraction` of the font size. */
export function joinItems(sortedItems: readonly PdfItem[], spaceFraction = 0.1): string {
  let s = "";
  let prev: PdfItem | undefined;
  for (const it of sortedItems) {
    if (prev) {
      const gap = it.x - end(prev);
      // A dollar sign drawn apart from its amount ("$      160,242.64") still reads "$160,242.64".
      const currency = prev.str.trim() === "$";
      const needSpace = !currency && gap > spaceFraction * Math.max(prev.fontSize, it.fontSize) && !s.endsWith(" ") && !it.str.startsWith(" ");
      if (needSpace) s += " ";
    }
    s += it.str;
    prev = it;
  }
  return collapseWhitespace(s);
}

/** Rebuild text lines: group by page and baseline, sort by x, merge touching items. Lines are in reading order. */
export function groupLines(items: readonly PdfItem[], opts: LineOptions = {}): PdfLine[] {
  const source = opts.dedupe === false ? [...items] : dropDuplicateItems(items);
  const sorted = source.sort((p, q) => p.page - q.page || p.y - q.y || p.x - q.x);
  const groups: PdfItem[][] = [];
  let current: PdfItem[] = [];
  let anchorY = 0;
  let anchorPage = 0;
  for (const it of sorted) {
    const tol = opts.yTolerance ?? Math.max(1.5, 0.3 * it.fontSize);
    if (current.length > 0 && it.page === anchorPage && Math.abs(it.y - anchorY) <= tol) {
      current.push(it);
      continue;
    }
    if (current.length > 0) groups.push(current);
    current = [it];
    anchorY = it.y;
    anchorPage = it.page;
  }
  if (current.length > 0) groups.push(current);

  return groups.map((g) => {
    const byX = [...g].sort((p, q) => p.x - q.x);
    const merged = opts.mergeGap === -Infinity ? byX : mergeAdjacentItems(byX, opts.mergeGap ?? 0.15);
    const first = merged[0];
    return {
      page: first?.page ?? 0,
      y: g[0]?.y ?? 0,
      items: merged,
      text: joinItems(merged, opts.spaceGap ?? 0.1),
      x0: first?.x ?? 0,
      x1: Math.max(...merged.map(end)),
    };
  });
}

/** The page as plain text, one line per row ("\f" between pages): for eyeballing and regex search. */
export function linesToText(lines: readonly PdfLine[]): string {
  let out = "";
  let page = lines[0]?.page ?? 0;
  for (const line of lines) {
    if (line.page !== page) {
      out += "\f\n";
      page = line.page;
    }
    out += `${line.text}\n`;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cells and columns
// ---------------------------------------------------------------------------

export interface PdfCell {
  x0: number;
  x1: number;
  text: string;
  items: PdfItem[];
}

/**
 * Split a line into cells wherever the gap between items is wider than `gapFraction` of the font
 * size (default 1.2, about two spaces). With `currency` (default true) a "$" always starts a new
 * cell and takes the amount after it, however far away: schedules often left-align the dollar sign
 * and right-align the amount, so the sign sits nearer the previous column than its own number.
 */
export function segmentLine(line: Pick<PdfLine, "items">, opts: { gapFraction?: number; currency?: boolean } = {}): PdfCell[] {
  const gapFraction = opts.gapFraction ?? 1.2;
  const currency = opts.currency ?? true;
  const cells: PdfCell[] = [];
  let group: PdfItem[] = [];
  const flush = () => {
    const first = group[0];
    if (!first) return;
    cells.push({ x0: first.x, x1: Math.max(...group.map(end)), text: joinItems(group), items: group });
    group = [];
  };
  for (const it of line.items) {
    const prev = group[group.length - 1];
    const afterLoneDollar = currency && prev !== undefined && group.length === 1 && prev.str.trim() === "$";
    const startsAmount = currency && it.str.trimStart().startsWith("$");
    if (prev && !afterLoneDollar && (startsAmount || it.x - end(prev) > gapFraction * Math.max(prev.fontSize, it.fontSize))) flush();
    group.push(it);
  }
  flush();
  return cells;
}

export interface ColumnSpec {
  key: string;
  /** Inclusive left bound, points. */
  x0: number;
  /** Exclusive right bound, points. */
  x1: number;
}

/**
 * Column ranges from anchor x positions (for example header label centres): each boundary is the
 * midpoint between neighbouring anchors; the first starts at `x0` and the last ends at `x1`.
 */
export function columnsFromAnchors(anchors: readonly { key: string; x: number }[], bounds: { x0?: number; x1?: number } = {}): ColumnSpec[] {
  const sorted = [...anchors].sort((p, q) => p.x - q.x);
  return sorted.map((a, i) => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    return {
      key: a.key,
      x0: prev ? (prev.x + a.x) / 2 : (bounds.x0 ?? -Infinity),
      x1: next ? (a.x + next.x) / 2 : (bounds.x1 ?? Infinity),
    };
  });
}

/**
 * Assign a line's items to columns by x and join each column's items. `anchor` picks the point of
 * an item that must fall in the range: "start" (left edge, default), "center", or "end" (right edge,
 * good for right-aligned numbers). Items in no column are joined under "_unassigned".
 */
export function splitColumns(
  line: Pick<PdfLine, "items">,
  columns: readonly ColumnSpec[],
  opts: { anchor?: "start" | "center" | "end" } = {},
): Record<string, string> {
  const anchor = opts.anchor ?? "start";
  const buckets = new Map<string, PdfItem[]>(columns.map((c) => [c.key, []]));
  const unassigned: PdfItem[] = [];
  for (const it of line.items) {
    const x = anchor === "start" ? it.x : anchor === "end" ? end(it) : it.x + it.width / 2;
    const col = columns.find((c) => x >= c.x0 && x < c.x1);
    if (col) buckets.get(col.key)?.push(it);
    else unassigned.push(it);
  }
  const out: Record<string, string> = {};
  for (const [key, list] of buckets) out[key] = joinItems(list);
  if (unassigned.length > 0) out._unassigned = joinItems(unassigned);
  return out;
}

/** Lines whose text matches a pattern. */
export function findLines(lines: readonly PdfLine[], pattern: RegExp): PdfLine[] {
  return lines.filter((l) => pattern.test(l.text));
}
