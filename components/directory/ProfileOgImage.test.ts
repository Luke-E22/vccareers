import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { brandFonts, resetBrandFontsForTest, type OgFont } from "./ProfileOgImage";

const font = (name: string, weight: 600 | 800): OgFont => ({ name, data: new ArrayBuffer(8), weight, style: "normal" });
const BOTH = [font("Bricolage Grotesque", 800), font("Figtree", 600)];

beforeEach(() => resetBrandFontsForTest());

describe("brandFonts", () => {
  it("fetches the two faces once per process, however many images are drawn", async () => {
    const load = vi.fn(async () => BOTH);
    const results = await Promise.all([brandFonts(load), brandFonts(load), brandFonts(load)]);
    expect(await brandFonts(load)).toBe(BOTH);
    expect(load).toHaveBeenCalledTimes(1);
    for (const r of results) expect(r).toBe(BOTH);
  });

  it("uses a partial or failed result once and tries again for the next image", async () => {
    const load = vi.fn<() => Promise<OgFont[]>>().mockResolvedValueOnce([]).mockResolvedValueOnce([BOTH[1]!]).mockResolvedValue(BOTH);
    expect(await brandFonts(load)).toEqual([]);
    expect(await brandFonts(load)).toEqual([BOTH[1]]);
    expect(await brandFonts(load)).toBe(BOTH);
    expect(await brandFonts(load)).toBe(BOTH);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
