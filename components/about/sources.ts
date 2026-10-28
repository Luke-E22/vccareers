import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * The provenance /about/data shows, read from data/sources/ when the page renders (never typed into
 * the page): each extract's dataset, publisher, release, as-of date and links, the rules the career
 * type numbers follow (data/sources/edd-projections.json `rules`), the O*NET license and credit line
 * (data/sources/onet.json `license`), and the "Limits to keep in mind" list in data/sources/README.md.
 * A refresh of the extracts (data/sources/README.md "Refreshing the data") changes the page with no
 * code change. A missing or malformed file throws, so a broken extract fails the build instead of
 * publishing a wrong source line.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const url = z.string().url();

const datasetBase = {
  dataset: z.string().min(1),
  publisher: z.string().min(1),
  url,
  release: z.string().min(1),
  as_of: isoDate,
  accessed: isoDate,
};

const oewsSchema = z.object({
  ...datasetBase,
  file_url: url,
  tool_url: url.optional(),
  employment_period: z.string().min(1),
});

const projectionsSchema = z.object({
  ...datasetBase,
  file_url: url,
  projection_period: z.string().regex(/^\d{4}-\d{4}$/),
  years: z.number().int().positive(),
  rules: z.object({
    all_occupations_pct_change: z.number(),
    in_demand: z.string().min(1),
    paid_training: z.string().min(1),
    education_level: z.record(z.string(), z.string()),
  }),
  rows: z.record(
    z.string(),
    z.object({
      base_employment_2023: z.number().nullable().optional(),
      numeric_change: z.number().nullable().optional(),
    }),
  ),
});

const onetSchema = z.object({
  ...datasetBase,
  download_url: url,
  license: z.object({
    name: z.string().min(1),
    license_url: url,
    terms_url: url,
    attribution_modified: z.string().min(1),
  }),
});

export interface DatasetSource {
  /** The dataset's name as the extract records it. */
  dataset: string;
  publisher: string;
  /** The release name, as published. */
  release: string;
  /** The extract's as-of date (ISO). */
  asOf: string;
  /** The day the source file was downloaded (ISO). */
  accessed: string;
  /** The publisher's page for the dataset. */
  url: string;
  /** The file the extract was built from. */
  fileUrl: string;
}

export interface EducationMapping {
  /** EDD's typical entry-level education category, as printed. */
  edd: string;
  /** Our education_level value. */
  level: string;
}

export interface DataSources {
  oews: DatasetSource & {
    /** The survey period the employment counts come from ("May 2025"). */
    employmentPeriod: string;
    toolUrl: string | null;
  };
  projections: DatasetSource & {
    /** "2023-2033". */
    period: string;
    /** First and last year of the projection. */
    fromYear: number;
    toYear: number;
    years: number;
    /** Growth rate for all occupations in the county, percent as the extract rounds it (5.96). */
    allJobsGrowthPct: number;
    /** All-occupations growth computed from the extract's total row, unrounded; null without that row. */
    allJobsGrowthExact: number | null;
    /** The "at least N openings a year" part of the in-demand rule; null when the rule text changes shape. */
    inDemandMinOpenings: number | null;
    /** The in-demand rule as the extract states it. */
    inDemandRule: string;
    /** EDD training categories that count as paid training. Empty when the rule text changes shape. */
    paidTrainingCategories: string[];
    /** EDD training categories that do not. */
    unpaidTrainingCategories: string[];
    paidTrainingRule: string;
    educationLevels: EducationMapping[];
  };
  onet: DatasetSource & {
    license: { name: string; url: string; termsUrl: string };
    /** The CC BY 4.0 credit line for modified O*NET data, word for word. */
    attribution: string;
  };
  /** data/sources/README.md "Limits to keep in mind", as plain sentences. */
  limits: string[];
}

export interface RawSourceFiles {
  oews: unknown;
  projections: unknown;
  onet: unknown;
  readme: string;
}

/** "annual_openings >= 50" inside the in-demand rule. */
export function parseMinOpenings(rule: string): number | null {
  const match = /annual_openings\s*>=\s*(\d+)/.exec(rule);
  return match ? Number(match[1]) : null;
}

/** "true when typical_ojt is one of: A, B, C; false for D, E, F" into the two lists. */
export function parseTrainingRule(rule: string): { paid: string[]; unpaid: string[] } {
  const list = (text: string | undefined) =>
    (text ?? "")
      .split(",")
      .map((s) => s.trim().replace(/[.;]$/, ""))
      .filter(Boolean);
  const paid = /one of:\s*([^;]+);/.exec(rule)?.[1];
  const unpaid = /false for\s*(.+)$/.exec(rule)?.[1];
  return { paid: list(paid), unpaid: list(unpaid) };
}

/** Markdown inline syntax to plain text: links keep their text, escapes and code ticks go. */
export function plainMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\\([*_[\]()#`])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** The bullets under a "## <heading>" in a markdown file, as plain text; [] when the section is missing. */
export function markdownSectionBullets(markdown: string, heading: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (start === -1) return [];
  const bullets: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) bullets.push(plainMarkdown(bullet[1]!));
    else if (bullets.length > 0 && /^\s{2,}\S/.test(line)) bullets[bullets.length - 1] += ` ${plainMarkdown(line)}`;
  }
  return bullets.filter(Boolean);
}

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`data/sources/${file}: ${issue ? `${issue.path.join(".") || "(root)"}: ${issue.message}` : "invalid"}`);
  }
  return parsed.data;
}

/** Builds the page's view of the sources from the raw file contents. Pure; throws on a malformed extract. */
export function parseDataSources(raw: RawSourceFiles): DataSources {
  const oews = parseOrThrow(oewsSchema, raw.oews, "edd-oews.json");
  const proj = parseOrThrow(projectionsSchema, raw.projections, "edd-projections.json");
  const onet = parseOrThrow(onetSchema, raw.onet, "onet.json");

  const [fromYear, toYear] = proj.projection_period.split("-").map(Number) as [number, number];
  const total = proj.rows["00-0000"];
  const allJobsGrowthExact =
    total && typeof total.numeric_change === "number" && typeof total.base_employment_2023 === "number" && total.base_employment_2023 > 0
      ? (total.numeric_change / total.base_employment_2023) * 100
      : null;
  const training = parseTrainingRule(proj.rules.paid_training);

  return {
    oews: {
      dataset: oews.dataset,
      publisher: oews.publisher,
      release: oews.release,
      asOf: oews.as_of,
      accessed: oews.accessed,
      url: oews.url,
      fileUrl: oews.file_url,
      toolUrl: oews.tool_url ?? null,
      employmentPeriod: oews.employment_period,
    },
    projections: {
      dataset: proj.dataset,
      publisher: proj.publisher,
      release: proj.release,
      asOf: proj.as_of,
      accessed: proj.accessed,
      url: proj.url,
      fileUrl: proj.file_url,
      period: proj.projection_period,
      fromYear,
      toYear,
      years: proj.years,
      allJobsGrowthPct: proj.rules.all_occupations_pct_change,
      allJobsGrowthExact,
      inDemandMinOpenings: parseMinOpenings(proj.rules.in_demand),
      inDemandRule: proj.rules.in_demand,
      paidTrainingCategories: training.paid,
      unpaidTrainingCategories: training.unpaid,
      paidTrainingRule: proj.rules.paid_training,
      educationLevels: Object.entries(proj.rules.education_level).map(([edd, level]) => ({ edd, level })),
    },
    onet: {
      dataset: onet.dataset,
      publisher: onet.publisher,
      release: onet.release,
      asOf: onet.as_of,
      accessed: onet.accessed,
      url: onet.url,
      fileUrl: onet.download_url,
      license: { name: onet.license.name, url: onet.license.license_url, termsUrl: onet.license.terms_url },
      attribution: onet.license.attribution_modified,
    },
    limits: markdownSectionBullets(raw.readme, "Limits to keep in mind"),
  };
}

/** The default folder: data/sources at the project root. */
export const SOURCES_DIR = path.join(process.cwd(), "data", "sources");

function readJson(dir: string, file: string): unknown {
  return JSON.parse(readFileSync(path.join(dir, file), "utf8"));
}

/** Reads data/sources/*.json and README.md and returns the page's view of them. */
export function loadDataSources(dir: string = SOURCES_DIR): DataSources {
  return parseDataSources({
    oews: readJson(dir, "edd-oews.json"),
    projections: readJson(dir, "edd-projections.json"),
    onet: readJson(dir, "onet.json"),
    readme: readFileSync(path.join(dir, "README.md"), "utf8"),
  });
}
