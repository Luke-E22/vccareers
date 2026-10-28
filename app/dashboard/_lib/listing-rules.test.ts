import { describe, expect, it } from "vitest";
import { checkLogo, diffCareerTypes, LOGO_MAX_BYTES, parseListingForm, type ListingRaw } from "./listing-rules";

const options = {
  industrySlugs: new Set(["transportation-logistics", "healthcare"]),
  careerTypeSlugs: new Set(Array.from({ length: 14 }, (_, i) => `type-${i + 1}`)),
  currentCareerTypeSlugs: ["type-1", "type-2"],
};

function raw(overrides: Partial<ListingRaw> = {}): ListingRaw {
  return {
    summary: "Same-day delivery for suppliers and the trades.",
    description: "We deliver materials to job sites.\n\n- Drivers\n- Dispatch",
    website: "example.com",
    careers_url: "https://example.com/careers",
    industry: "transportation-logistics",
    size: "250-999",
    hq_city: "Ventura",
    cities: ["Ventura", "Oxnard"],
    career_types: ["type-1", "type-3"],
    ...overrides,
  };
}

describe("parseListingForm", () => {
  it("accepts the onboarding fields and normalizes URLs", () => {
    const r = parseListingForm(raw(), options);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      website: "https://example.com/",
      careersUrl: "https://example.com/careers",
      industrySlug: "transportation-logistics",
      size: "250-999",
      hqCity: "Ventura",
      cities: ["Ventura", "Oxnard"],
      careerTypeSlugs: ["type-1", "type-3"],
    });
  });

  it("requires a summary under 160 characters", () => {
    const blank = parseListingForm(raw({ summary: " " }), options);
    expect(!blank.ok && blank.fieldErrors.summary).toMatch(/one-sentence summary/);
    const long = parseListingForm(raw({ summary: "a".repeat(160) }), options);
    expect(!long.ok && long.fieldErrors.summary).toMatch(/under 160/);
  });

  it("checks pickers against their lists", () => {
    const r = parseListingForm(raw({ industry: "nope", size: "huge", cities: ["Los Angeles"], career_types: ["made-up"] }), options);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["career_types", "cities", "industry", "size"]);
  });

  it("needs at least one county site and accepts unincorporated communities", () => {
    expect(parseListingForm(raw({ cities: [] }), options).ok).toBe(false);
    expect(parseListingForm(raw({ cities: ["Newbury Park"] }), options).ok).toBe(true);
  });

  it("caps career types at 10, but a larger set made by admin may shrink", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `type-${i + 1}`);
    const grow = parseListingForm(raw({ career_types: eleven }), options);
    expect(!grow.ok && grow.fieldErrors.career_types).toMatch(/up to 10/);
    const adminSet = { ...options, currentCareerTypeSlugs: Array.from({ length: 14 }, (_, i) => `type-${i + 1}`) };
    expect(parseListingForm(raw({ career_types: eleven }), adminSet).ok).toBe(true);
  });

  it("applies the post markdown rules to the description", () => {
    const r = parseListingForm(raw({ description: "<script>alert(1)</script>" }), options);
    expect(!r.ok && r.fieldErrors.description).toMatch(/HTML/);
  });
});

describe("diffCareerTypes", () => {
  it("lists the rows to add and remove", () => {
    expect(diffCareerTypes(["a", "b"], ["b", "c"])).toEqual({ add: ["c"], remove: ["a"] });
    expect(diffCareerTypes(["a"], ["a"])).toEqual({ add: [], remove: [] });
  });
});

describe("checkLogo (shared with onboarding, components/join/listing-schema.ts)", () => {
  /** A PNG signature and IHDR chunk for a width by height image. */
  const pngOf = (width: number, height: number) => {
    const bytes = new Uint8Array(33);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    const view = new DataView(bytes.buffer);
    view.setUint32(16, width);
    view.setUint32(20, height);
    return bytes;
  };
  const png = pngOf(512, 512);
  const svg = (s: string) => new TextEncoder().encode(s);

  it("accepts a PNG of at least 512px and plain SVG by their content, not the file name", () => {
    expect(checkLogo(png)).toEqual({ ok: true, contentType: "image/png", extension: "png" });
    expect(checkLogo(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>')).ok).toBe(true);
    expect(
      checkLogo(
        svg(
          '<?xml version="1.0"?>\n<svg xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use xlink:href="#g"/></svg>',
        ),
      ).ok,
    ).toBe(true);
  });

  it("applies the 512px rule in the dashboard editor too", () => {
    expect(checkLogo(pngOf(256, 256))).toMatchObject({ ok: false, error: expect.stringMatching(/at least 512 by 512/) });
  });

  it("refuses SVG that can run script or load other files", () => {
    const unsafe = [
      "<svg><script>alert(1)</script></svg>",
      '<svg onload="alert(1)"></svg>',
      '<svg><a href="javascript:alert(1)"><rect/></a></svg>',
      '<svg><image href="https://evil.example/x.png"/></svg>',
      "<svg><foreignObject><div/></foreignObject></svg>",
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg>&x;</svg>',
      "<svg><style>@import url(https://evil.example/a.css);</style></svg>",
    ];
    for (const s of unsafe) {
      const r = checkLogo(svg(s));
      expect(r.ok, s).toBe(false);
    }
  });

  it("refuses other files, empty files and files over 1 MB", () => {
    expect(checkLogo(svg("GIF89a"))).toMatchObject({ ok: false, error: expect.stringMatching(/PNG or SVG/) });
    expect(checkLogo(new Uint8Array())).toMatchObject({ ok: false });
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(png);
    expect(checkLogo(big)).toMatchObject({ ok: false, error: expect.stringMatching(/over 1 MB/) });
  });
});
