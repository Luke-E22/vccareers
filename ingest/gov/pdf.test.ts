import { describe, expect, it } from "vitest";
import {
  columnsFromAnchors,
  dropDuplicateItems,
  extractPdfItems,
  findLines,
  groupLines,
  joinItems,
  linesToText,
  mergeAdjacentItems,
  segmentLine,
  splitColumns,
  type PdfItem,
} from "./pdf";

/** A synthetic item; width defaults to 0.6 em per character (a rough Helvetica average). */
function item(str: string, x: number, y: number, opts: Partial<PdfItem> = {}): PdfItem {
  const fontSize = opts.fontSize ?? 10;
  return { page: 1, str, x, y, width: opts.width ?? str.length * fontSize * 0.6, fontSize, fontName: "F1", ...opts };
}

/** Items for "text" drawn one glyph at a time, each glyph exactly after the previous one. */
function glyphs(text: string, x: number, y: number, fontSize = 10): PdfItem[] {
  const w = fontSize * 0.6;
  return [...text].map((ch, i) => item(ch, x + i * w, y, { width: w, fontSize }));
}

describe("groupLines", () => {
  it("groups by baseline within the tolerance and sorts by x", () => {
    const items = [item("B", 200, 100.8), item("A", 10, 100), item("next", 10, 112), item("C", 300, 99.5), item("other page", 10, 100, { page: 2 })];
    const lines = groupLines(items);
    expect(lines.map((l) => [l.page, l.text])).toEqual([
      [1, "A B C"],
      [1, "next"],
      [2, "other page"],
    ]);
    expect(lines[0]?.x0).toBe(10);
  });

  it("respects an explicit tolerance", () => {
    const items = [item("A", 10, 100), item("B", 50, 101.2)];
    expect(groupLines(items, { yTolerance: 1 }).map((l) => l.text)).toEqual(["A", "B"]);
    expect(groupLines(items, { yTolerance: 2 }).map((l) => l.text)).toEqual(["A B"]);
  });

  it("merges numbers extracted one glyph at a time", () => {
    const items = [...glyphs("$42,500.00", 100, 50), ...glyphs("Clerk", 10, 50)].reverse();
    const [line] = groupLines(items);
    expect(line?.items.map((i) => i.str)).toEqual(["Clerk", "$42,500.00"]);
    expect(line?.text).toBe("Clerk $42,500.00");
  });

  it("merges a dollar sign drawn after its number but placed before it", () => {
    // County PDF stream order: "7,011.424240" at x 280.08, then "$" at 275.76 (width 4.32).
    const items = [item("09101", 3.6, 121.5, { width: 21.6, fontSize: 7.2 }), item("7,011.424240", 280.08, 121.5, { width: 51.84, fontSize: 7.2 }), item("$", 275.76, 121.5, { width: 4.32, fontSize: 7.2 })];
    const [line] = groupLines(items);
    expect(line?.items.map((i) => i.str)).toEqual(["09101", "$7,011.424240"]);
  });

  it("keeps words apart and can skip merging", () => {
    const items = glyphs("AB", 10, 50);
    expect(groupLines(items, { mergeGap: -Infinity })[0]?.items).toHaveLength(2);
    expect(groupLines(items)[0]?.items).toHaveLength(1);
  });

  it("drops overprinted duplicates (fake bold)", () => {
    const items = [item("TOTAL", 10, 50), item("TOTAL", 10.3, 50.2), item("TOTAL", 300, 50)];
    expect(dropDuplicateItems(items)).toHaveLength(2);
    expect(groupLines(items)[0]?.text).toBe("TOTAL TOTAL");
    // Without dedupe the overlapping copies merge into garbage.
    expect(groupLines(items, { dedupe: false })[0]?.text).toBe("TOTALTOTAL TOTAL");
  });
});

describe("mergeAdjacentItems and joinItems", () => {
  it("merges only touching items", () => {
    const merged = mergeAdjacentItems([item("AP", 10, 0, { width: 12 }), item("CD", 22.5, 0, { width: 12 }), item("Officer", 40, 0)]);
    expect(merged.map((m) => m.str)).toEqual(["APCD", "Officer"]);
    expect(merged[0]?.width).toBeCloseTo(24.5);
  });

  it("inserts a space only for real gaps, and none after a lone dollar sign", () => {
    expect(joinItems([item("Senior", 10, 0, { width: 30 }), item("Accountant", 43, 0)])).toBe("Senior Accountant");
    expect(joinItems([item("Sen", 10, 0, { width: 15 }), item("ior", 25.5, 0)])).toBe("Senior");
    expect(joinItems([item("$", 300, 0, { width: 3 }), item("160,242.64", 325, 0)])).toBe("$160,242.64");
  });
});

describe("segmentLine", () => {
  it("splits on wide gaps and gives each dollar sign its amount", () => {
    // Fillmore: "$" left-aligned in each step cell, amount right-aligned, so each "$" sits near the previous amount.
    const line = {
      items: [
        item("Fire Chief", 20, 99, { width: 26, fontSize: 6 }),
        item("62", 212, 99, { width: 6.67, fontSize: 6 }),
        item("2080", 267, 99, { width: 13.34, fontSize: 6 }),
        item("$", 302, 99, { width: 3.34, fontSize: 6 }),
        item("160,242.64", 325, 99, { width: 30.02, fontSize: 6 }),
        item("$", 360, 99, { width: 3.34, fontSize: 6 }),
        item("168,254.78", 386, 99, { width: 30.02, fontSize: 6 }),
      ],
    };
    expect(segmentLine(line).map((c) => c.text)).toEqual(["Fire Chief", "62", "2080", "$160,242.64", "$168,254.78"]);
    expect(segmentLine(line, { currency: false }).map((c) => c.text)).toEqual(["Fire Chief", "62", "2080", "$", "160,242.64 $", "168,254.78"]);
  });

  it("keeps a multi-word title in one cell", () => {
    const line = { items: [item("Accounting", 10, 0, { width: 50 }), item("Assistant", 63, 0, { width: 45 }), item("UPC", 200, 0)] };
    expect(segmentLine(line).map((c) => c.text)).toEqual(["Accounting Assistant", "UPC"]);
  });
});

describe("columns", () => {
  it("builds ranges between anchors and assigns items by start, centre or end", () => {
    const cols = columnsFromAnchors(
      [
        { key: "max", x: 400 },
        { key: "title", x: 50 },
        { key: "min", x: 300 },
      ],
      { x0: 0, x1: 600 },
    );
    expect(cols).toEqual([
      { key: "title", x0: 0, x1: 175 },
      { key: "min", x0: 175, x1: 350 },
      { key: "max", x0: 350, x1: 600 },
    ]);
    const line = { items: [item("Accounting", 10, 0, { width: 50 }), item("Assistant I", 63, 0, { width: 50 }), item("23.00", 290, 0, { width: 25 }), item("32.20", 340, 0, { width: 25 }), item("note", 700, 0)] };
    expect(splitColumns(line, cols)).toEqual({ title: "Accounting Assistant I", min: "23.00 32.20", max: "", _unassigned: "note" });
    // "32.20" starts at 340 (min column) but ends at 365 (max column): right-aligned numbers want "end".
    expect(splitColumns(line, cols, { anchor: "end" })).toMatchObject({ min: "23.00", max: "32.20" });
  });
});

describe("findLines and linesToText", () => {
  it("search and dump lines", () => {
    const lines = groupLines([item("Effective July 1, 2026", 10, 20), item("Clerk", 10, 40), item("Page 2", 10, 20, { page: 2 })]);
    expect(findLines(lines, /Effective/).map((l) => l.text)).toEqual(["Effective July 1, 2026"]);
    expect(linesToText(lines)).toBe("Effective July 1, 2026\nClerk\n\f\nPage 2\n");
  });
});

// ---------------------------------------------------------------------------
// End to end through pdfjs-dist with a tiny generated PDF
// ---------------------------------------------------------------------------

interface DrawText {
  text: string;
  size: number;
  /** Text matrix e, f (user space) and optional rotation of the text matrix. */
  x: number;
  y: number;
  rotated?: boolean;
}

/** A one-page PDF using the standard Helvetica font (not embedded). */
function makePdf(texts: DrawText[], page: { width: number; height: number; rotate?: number }): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");
  const content = texts
    .map((t) => `BT /F1 ${t.size} Tf ${t.rotated ? "0 1 -1 0" : "1 0 0 1"} ${t.x} ${t.y} Tm (${esc(t.text)}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Rotate ${page.rotate ?? 0} /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

describe("extractPdfItems (pdfjs-dist)", () => {
  it("returns items in top-left page coordinates that group into rows", async () => {
    const pdf = makePdf(
      [
        { text: "Job Title", size: 10, x: 72, y: 700 },
        { text: "Hourly", size: 10, x: 300, y: 700 },
        { text: "Accounting Assistant I", size: 10, x: 72, y: 685 },
        { text: "$23.00", size: 10, x: 300, y: 685 },
      ],
      { width: 612, height: 792 },
    );
    const { pages, items } = await extractPdfItems(pdf);
    expect(pages).toEqual([{ page: 1, width: 612, height: 792, rotation: 0 }]);
    const title = items.find((i) => i.str === "Accounting Assistant I");
    expect(title?.x).toBeCloseTo(72);
    expect(title?.y).toBeCloseTo(792 - 685);
    expect(title?.fontSize).toBeCloseTo(10);
    expect(title?.width).toBeGreaterThan(80);
    const lines = groupLines(items);
    expect(lines.map((l) => segmentLine(l).map((c) => c.text))).toEqual([
      ["Job Title", "Hourly"],
      ["Accounting Assistant I", "$23.00"],
    ]);
  });

  it("converts rotated pages so rows read left to right", async () => {
    // Like Fillmore: MediaBox portrait, /Rotate 90, text matrix [0 6 -6 0 e f].
    const pdf = makePdf(
      [
        { text: "Fire Chief", size: 6, x: 99, y: 20, rotated: true },
        { text: "62", size: 6, x: 99, y: 212, rotated: true },
      ],
      { width: 612, height: 792, rotate: 90 },
    );
    const { pages, items } = await extractPdfItems(pdf);
    expect(pages[0]).toMatchObject({ width: 792, height: 612, rotation: 90 });
    const chief = items.find((i) => i.str === "Fire Chief");
    expect(chief?.x).toBeCloseTo(20);
    expect(chief?.y).toBeCloseTo(99);
    expect(groupLines(items).map((l) => l.text)).toEqual(["Fire Chief 62"]);
  });

  it("rejects pages out of range", async () => {
    const pdf = makePdf([{ text: "x", size: 10, x: 10, y: 10 }], { width: 100, height: 100 });
    await expect(extractPdfItems(pdf, { pages: [2] })).rejects.toThrow(/out of range/);
  });
});
