import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadSeedData } from "@/lib/data/seed-load";
import { DIRECTORY_INTRO_EXAMPLES, directoryIntro, showHiringNowChip, visibleIndustryChips } from "./directory-intro";

const data = loadSeedData(fileURLToPath(new URL("../../data", import.meta.url)));

describe("directoryIntro (audit D7)", () => {
  it("leads with the live count and says more are coming, never 'every employer'", () => {
    expect(directoryIntro(20)).toBe(
      "20 Ventura County employers to start, public and private, from Amgen and Haas Automation to the County and the Port of Hueneme. More are on the way.",
    );
    expect(directoryIntro(1437)).toMatch(/^1,437 Ventura County employers to start,/);
    expect(directoryIntro(1)).toMatch(/^1 Ventura County employer to start,/);
    expect(directoryIntro(20)).not.toMatch(/every employer/i);
  });

  it("drops the number, not the line, when no count is available", () => {
    for (const n of [null, 0, Number.NaN]) {
      expect(directoryIntro(n)).toBe(
        "Ventura County employers, public and private, from Amgen and Haas Automation to the County and the Port of Hueneme. More are on the way.",
      );
    }
  });

  it("names only employers that are published listings in the data", () => {
    const published = new Map(data.employers.filter((e) => e.published).map((e) => [e.slug, e.name]));
    for (const example of DIRECTORY_INTRO_EXAMPLES) {
      expect(published.has(example.slug), example.slug).toBe(true);
    }
    // The short names stand for the listings' full names.
    expect(published.get("county-of-ventura")).toBe("County of Ventura");
    expect(published.get("port-of-hueneme")).toBe("Port of Hueneme");
  });
});

describe("filter chips (audit D10)", () => {
  const industries = [
    { slug: "healthcare", name: "Healthcare" },
    { slug: "aerospace-defense", name: "Aerospace and defense" },
    { slug: "education", name: "Education" },
  ];
  const counts = new Map([
    ["healthcare", 3],
    ["aerospace-defense", 0],
  ]);

  it("leave out an industry with no employers, unless the URL already names it", () => {
    expect(visibleIndustryChips(industries, counts, null).map((i) => i.slug)).toEqual(["healthcare"]);
    expect(visibleIndustryChips(industries, counts, "aerospace-defense").map((i) => i.slug)).toEqual([
      "healthcare",
      "aerospace-defense",
    ]);
  });

  it("show Hiring now once an employer has a current opening, or while the URL has it on", () => {
    expect(showHiringNowChip(0, false)).toBe(false);
    expect(showHiringNowChip(0, true)).toBe(true);
    expect(showHiringNowChip(2, false)).toBe(true);
  });
});
