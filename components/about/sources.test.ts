import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ONET_ATTRIBUTION } from "@/components/careers/format";
import {
  SOURCES_DIR,
  loadDataSources,
  markdownSectionBullets,
  parseDataSources,
  parseMinOpenings,
  parseTrainingRule,
  plainMarkdown,
  type RawSourceFiles,
} from "./sources";

const DIR = path.join(process.cwd(), "data", "sources");
const json = (file: string) => JSON.parse(readFileSync(path.join(DIR, file), "utf8")) as Record<string, unknown>;

function rawFiles(): RawSourceFiles {
  return {
    oews: json("edd-oews.json"),
    projections: json("edd-projections.json"),
    onet: json("onet.json"),
    readme: readFileSync(path.join(DIR, "README.md"), "utf8"),
  };
}

describe("loadDataSources (the real data/sources files)", () => {
  const sources = loadDataSources();
  const oews = json("edd-oews.json");
  const proj = json("edd-projections.json") as Record<string, unknown> & {
    rules: { all_occupations_pct_change: number; education_level: Record<string, string> };
    rows: Record<string, { numeric_change: number; base_employment_2023: number }>;
  };
  const onet = json("onet.json") as Record<string, unknown> & { license: { attribution_modified: string; license_url: string } };

  it("reads from data/sources by default", () => {
    expect(SOURCES_DIR).toBe(DIR);
  });

  it("copies each dataset's release, dates and links from its extract, not from code", () => {
    expect(sources.oews).toMatchObject({
      dataset: oews.dataset,
      publisher: oews.publisher,
      release: oews.release,
      asOf: oews.as_of,
      accessed: oews.accessed,
      url: oews.url,
      fileUrl: oews.file_url,
      employmentPeriod: oews.employment_period,
    });
    expect(sources.projections).toMatchObject({
      release: proj.release,
      asOf: proj.as_of,
      url: proj.url,
      fileUrl: proj.file_url,
      period: proj.projection_period,
      years: proj.years,
    });
    expect(sources.onet).toMatchObject({ release: onet.release, asOf: onet.as_of, url: onet.url, fileUrl: onet.download_url });
  });

  it("names the releases the site uses today", () => {
    expect(sources.oews.release).toMatch(/^OEWS Employment and Wages, 2026 1st Quarter/);
    expect(sources.projections.release).toMatch(/^2023-2033 Occupational Employment Projections/);
    expect(sources.onet.release).toBe("O*NET 31.0");
    expect([sources.projections.fromYear, sources.projections.toYear]).toEqual([2023, 2033]);
  });

  it("reads the in-demand rule: growth at least the all-jobs rate and at least 50 openings a year", () => {
    expect(sources.projections.inDemandMinOpenings).toBe(50);
    expect(sources.projections.allJobsGrowthPct).toBe(proj.rules.all_occupations_pct_change);
    const total = proj.rows["00-0000"]!;
    expect(sources.projections.allJobsGrowthExact).toBeCloseTo((total.numeric_change / total.base_employment_2023) * 100, 10);
    // The extract's rounded rate agrees with its own total row.
    expect(Math.round(sources.projections.allJobsGrowthExact! * 100) / 100).toBe(sources.projections.allJobsGrowthPct);
  });

  it("reads the paid training categories from the rule text", () => {
    expect(sources.projections.paidTrainingCategories).toEqual([
      "Apprenticeship",
      "Long-term on-the-job training",
      "Moderate-term on-the-job training",
    ]);
    expect(sources.projections.unpaidTrainingCategories).toEqual(["None", "Short-term on-the-job training", "Internship/residency"]);
  });

  it("keeps every education mapping row, in the extract's order", () => {
    expect(sources.projections.educationLevels).toEqual(
      Object.entries(proj.rules.education_level).map(([edd, level]) => ({ edd, level })),
    );
    expect(sources.projections.educationLevels).toHaveLength(8);
  });

  it("carries the O*NET credit line word for word, the same one career pages show", () => {
    expect(sources.onet.attribution).toBe(onet.license.attribution_modified);
    expect(sources.onet.attribution).toBe(ONET_ATTRIBUTION);
    expect(sources.onet.license.url).toBe(onet.license.license_url);
    expect(sources.onet.license.name).toMatch(/CC BY 4\.0/);
  });

  it("lists the README's limits as plain sentences", () => {
    expect(sources.limits.length).toBeGreaterThanOrEqual(5);
    expect(sources.limits[0]).toMatch(/^OEWS counts wage and salary workers only/);
    expect(sources.limits.some((l) => l.includes("O*NET interest profile"))).toBe(true);
    for (const limit of sources.limits) {
      expect(limit).not.toMatch(/\\\*|`|\]\(/); // no markdown left
    }
  });
});

describe("parseDataSources", () => {
  it("throws, naming the file and field, when an extract is malformed", () => {
    const raw = rawFiles();
    const broken = { ...(raw.oews as object), as_of: "March 2026" };
    expect(() => parseDataSources({ ...raw, oews: broken })).toThrow(/data\/sources\/edd-oews\.json: as_of/);
    const noRules = { ...(raw.projections as object), rules: undefined };
    expect(() => parseDataSources({ ...raw, projections: noRules })).toThrow(/edd-projections\.json: rules/);
    const noLicense = { ...(raw.onet as object), license: undefined };
    expect(() => parseDataSources({ ...raw, onet: noLicense })).toThrow(/onet\.json: license/);
  });

  it("follows a refreshed extract with no code change", () => {
    const raw = rawFiles();
    const next = parseDataSources({
      ...raw,
      oews: { ...(raw.oews as object), release: "OEWS Employment and Wages, 2027 1st Quarter", as_of: "2027-03-31" },
    });
    expect(next.oews.release).toBe("OEWS Employment and Wages, 2027 1st Quarter");
    expect(next.oews.asOf).toBe("2027-03-31");
  });

  it("returns null growth without the total row, and null openings when the rule changes shape", () => {
    const raw = rawFiles();
    const proj = raw.projections as { rules: Record<string, unknown>; rows: Record<string, unknown> };
    const rows = { ...proj.rows };
    delete rows["00-0000"];
    const parsed = parseDataSources({
      ...raw,
      projections: { ...proj, rows, rules: { ...proj.rules, in_demand: "growth above the county rate" } },
    });
    expect(parsed.projections.allJobsGrowthExact).toBeNull();
    expect(parsed.projections.inDemandMinOpenings).toBeNull();
    expect(parsed.projections.inDemandRule).toBe("growth above the county rate");
  });

  it("returns no limits when the README section is missing", () => {
    expect(parseDataSources({ ...rawFiles(), readme: "# Data sources\n\nNothing here." }).limits).toEqual([]);
  });
});

describe("rule parsers", () => {
  it("parseMinOpenings", () => {
    expect(parseMinOpenings("x AND annual_openings >= 75; false otherwise")).toBe(75);
    expect(parseMinOpenings("no threshold")).toBeNull();
  });

  it("parseTrainingRule", () => {
    expect(parseTrainingRule("true when typical_ojt is one of: A, B; false for C, D")).toEqual({ paid: ["A", "B"], unpaid: ["C", "D"] });
    expect(parseTrainingRule("something else")).toEqual({ paid: [], unpaid: [] });
  });

  it("plainMarkdown drops links, ticks and escapes", () => {
    expect(plainMarkdown("Every O\\*NET [profile](https://x) in `onet.json`  here")).toBe("Every O*NET profile in onet.json here");
  });

  it("markdownSectionBullets stops at the next heading and joins wrapped lines", () => {
    const md = "## Limits to keep in mind\n\n- One.\n- Two,\n  wrapped.\n\n## Next\n\n- Not this.";
    expect(markdownSectionBullets(md, "Limits to keep in mind")).toEqual(["One.", "Two, wrapped."]);
  });
});
