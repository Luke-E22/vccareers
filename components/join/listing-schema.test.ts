import { describe, expect, it } from "vitest";
import { checkLogo, parseListing, pngSize, publishProblems, readListingValues, type ListingValues } from "./listing-schema";

function png(width: number, height: number, extra = 0): Uint8Array {
  const bytes = new Uint8Array(33 + extra);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

const svg = (body: string) => new TextEncoder().encode(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`);

const valid: ListingValues = {
  summary: "Machine tool builder in Oxnard.",
  description: "We build CNC machines.\n\n- Paid training",
  careerTypes: ["cnc-machinist"],
  cities: ["Oxnard"],
  website: "https://www.haascnc.com",
  careersUrl: "",
};

describe("checkLogo", () => {
  it("reads PNG dimensions from IHDR", () => {
    expect(pngSize(png(640, 512))).toEqual({ width: 640, height: 512 });
    expect(pngSize(new TextEncoder().encode("not a png at all, really"))).toBeNull();
  });

  it("accepts a PNG at least 512 by 512 and refuses a smaller one", () => {
    expect(checkLogo(png(512, 512))).toEqual({ ok: true, contentType: "image/png", extension: "png" });
    const small = checkLogo(png(400, 512));
    expect(small.ok).toBe(false);
    if (!small.ok) expect(small.error).toContain("400 by 512");
  });

  it("refuses files over 1 MB and empty files", () => {
    expect(checkLogo(png(1024, 1024, 1_048_576)).ok).toBe(false);
    expect(checkLogo(new Uint8Array()).ok).toBe(false);
  });

  it("accepts a plain SVG, gradients included", () => {
    expect(checkLogo(svg('<defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="10" height="10"/>')).ok).toBe(true);
    expect(checkLogo(svg('<use href="#a"/>')).ok).toBe(true);
  });

  it("refuses SVG with script, handlers, foreign content, entities or outside links", () => {
    for (const body of [
      "<script>alert(1)</script>",
      '<rect onload="alert(1)"/>',
      '<a href="javascript:alert(1)"><rect/></a>',
      "<foreignObject><div/></foreignObject>",
      '<image href="https://example.com/x.png"/>',
      '<image xlink:href="data:image/png;base64,AAAA"/>',
      '<rect style="fill:url(https://example.com/a)"/>',
      "<style>@import url(x.css);</style>",
    ]) {
      expect(checkLogo(svg(body)).ok, body).toBe(false);
    }
    expect(checkLogo(new TextEncoder().encode('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>')).ok).toBe(false);
  });

  it("refuses other formats", () => {
    expect(checkLogo(new TextEncoder().encode("GIF89a........................")).ok).toBe(false);
    expect(checkLogo(new TextEncoder().encode("<html><svg></svg></html>")).ok).toBe(false);
  });
});

describe("parseListing", () => {
  it("accepts a complete listing and collapses the summary to one line", () => {
    const result = parseListing({ ...valid, summary: "  Machine tool builder\n in Oxnard.  " });
    expect(result).toEqual({ ok: true, data: { ...valid, summary: "Machine tool builder in Oxnard." } });
  });

  it("keeps the summary under 160 characters", () => {
    expect(parseListing({ ...valid, summary: "x".repeat(159) }).ok).toBe(true);
    const long = parseListing({ ...valid, summary: "x".repeat(160) });
    expect(long.ok ? null : long.fieldErrors.summary).toBe("Keep the summary under 160 characters.");
  });

  it("allows at most 10 career types", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `career-${i}`);
    expect(parseListing({ ...valid, careerTypes: ten }).ok).toBe(true);
    const eleven = parseListing({ ...valid, careerTypes: [...ten, "career-10"] });
    expect(eleven.ok ? null : eleven.fieldErrors.careerTypes).toBe("Choose up to 10 career types. You chose 11.");
  });

  it("lets a set admin made over 10 shrink but not grow", () => {
    const fourteen = Array.from({ length: 14 }, (_, i) => `career-${i}`);
    expect(parseListing({ ...valid, careerTypes: fourteen.slice(0, 12) }, { currentCareerTypes: fourteen }).ok).toBe(true);
    const grown = parseListing({ ...valid, careerTypes: [...fourteen.slice(0, 12), "career-new"] }, { currentCareerTypes: fourteen });
    expect(grown.ok).toBe(false);
  });

  it("takes only the ten county cities", () => {
    const bad = parseListing({ ...valid, cities: ["Oxnard", "Los Angeles"] });
    expect(bad.ok ? null : bad.fieldErrors.cities).toBe("Choose cities from the list.");
  });

  it("wants web addresses and no HTML", () => {
    const url = parseListing({ ...valid, website: "javascript:alert(1)", careersUrl: "haascnc" });
    expect(url.ok ? [] : Object.keys(url.fieldErrors).sort()).toEqual(["careersUrl", "website"]);
    const html = parseListing({ ...valid, description: "Hi <script>x</script>", summary: "<b>Bold</b>" });
    expect(html.ok ? [] : Object.keys(html.fieldErrors).sort()).toEqual(["description", "summary"]);
    expect(parseListing({ ...valid, description: "See <https://example.com>." }).ok).toBe(true);
  });

  it("needs a summary, a city and a website to publish", () => {
    expect(publishProblems(valid)).toEqual({});
    expect(Object.keys(publishProblems({ summary: "", cities: [], website: "" })).sort()).toEqual(["cities", "summary", "website"]);
  });
});

describe("readListingValues", () => {
  it("reads repeated checkboxes once each and ignores files", () => {
    const form = new FormData();
    form.set("summary", "Hi");
    form.append("careerTypes", "cnc-machinist");
    form.append("careerTypes", "cnc-machinist");
    form.append("cities", "Oxnard");
    form.set("logo", new Blob(["x"]), "logo.png");
    expect(readListingValues(form)).toEqual({
      summary: "Hi",
      description: "",
      careerTypes: ["cnc-machinist"],
      cities: ["Oxnard"],
      website: "",
      careersUrl: "",
    });
  });
});
