/**
 * Reads the public careers catalog in data/public/ (data/public/README.md): every agency's
 * classes.json and series.json, and starter-series.json, validated against the ingest contracts
 * (ingest/gov/contract.ts, series.ts, starter-series.ts). Used by seed mode (gov-store.ts),
 * scripts/seed-gov.ts and the tests.
 *
 * A file that fails validation is left out and reported in `issues`; an agency without a
 * classes.json is listed as not available. Nothing here fetches anything.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { AGENCIES, type AgencyEntry } from "@/ingest/gov/agencies";
import { ClassesFileSchema } from "@/ingest/gov/contract";
import { SeriesFileSchema } from "@/ingest/gov/series";
import { StarterSeriesFileSchema, type StarterSeriesFile } from "@/ingest/gov/starter-series";
import { buildGovRecords, type AgencyFiles, type GovRecords } from "./gov-model";

export const GOV_DATA_DIR = "public";

export interface GovFiles {
  files: Map<string, AgencyFiles>;
  starter: StarterSeriesFile | null;
  issues: string[];
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

function zodMessage(error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }): string {
  return error.issues
    .slice(0, 3)
    .map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

/** Reads and validates data/public/ under `dataDir` (the repo's data/ folder). */
export function readGovFiles(dataDir: string, registry: readonly AgencyEntry[] = AGENCIES): GovFiles {
  const root = path.join(dataDir, GOV_DATA_DIR);
  const files = new Map<string, AgencyFiles>();
  const issues: string[] = [];

  for (const entry of registry) {
    const classesPath = path.join(root, entry.slug, "classes.json");
    if (!existsSync(classesPath)) continue;
    const parsed = ClassesFileSchema.safeParse(readJson(classesPath));
    if (!parsed.success) {
      issues.push(`data/public/${entry.slug}/classes.json failed validation (agency left out): ${zodMessage(parsed.error)}`);
      continue;
    }
    if (parsed.data.agency.slug !== entry.slug) {
      issues.push(`data/public/${entry.slug}/classes.json is for ${parsed.data.agency.slug} (agency left out)`);
      continue;
    }
    let series: AgencyFiles["series"] = null;
    const seriesPath = path.join(root, entry.slug, "series.json");
    if (existsSync(seriesPath)) {
      const s = SeriesFileSchema.safeParse(readJson(seriesPath));
      if (s.success) series = s.data;
      else issues.push(`data/public/${entry.slug}/series.json failed validation (series left out): ${zodMessage(s.error)}`);
    }
    files.set(entry.slug, { classes: parsed.data, series });
  }

  let starter: StarterSeriesFile | null = null;
  const starterPath = path.join(root, "starter-series.json");
  if (existsSync(starterPath)) {
    const s = StarterSeriesFileSchema.safeParse(readJson(starterPath));
    if (s.success) starter = s.data;
    else issues.push(`data/public/starter-series.json failed validation (left out): ${zodMessage(s.error)}`);
  }

  return { files, starter, issues };
}

/** readGovFiles + buildGovRecords. */
export function loadGovRecords(
  dataDir: string,
  opts: { registry?: readonly AgencyEntry[]; employerIsPublic?: (slug: string) => boolean } = {},
): GovRecords {
  const { files, starter, issues } = readGovFiles(dataDir, opts.registry);
  return buildGovRecords({ registry: opts.registry, files, starter, issues, employerIsPublic: opts.employerIsPublic });
}
