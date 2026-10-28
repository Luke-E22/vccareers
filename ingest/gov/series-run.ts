/**
 * Build series, inferred ladders and career type links for every agency with a classes.json:
 *
 *   npx tsx ingest/gov/series-run.ts [--dry-run]
 *
 * Reads data/public/<agency>/classes.json (validated by ClassesFileSchema), writes
 * data/public/<agency>/series.json and data/public/starter-series.json (each validated before
 * writing). A file is rewritten only when its content changed. The output is deterministic: it
 * carries the classes file's generated_at, not a run time.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { matchCareerTypes } from "./career-type-map";
import { ClassesFileSchema } from "./contract";
import { SeriesFileSchema, buildAgencySeries } from "./series";
import { StarterSeriesFileSchema, buildStarterSeries, type AgencyInput } from "./starter-series";

const ROOT = path.join(process.cwd(), "data", "public");

async function writeIfChanged(file: string, body: string, dryRun: boolean): Promise<"written" | "unchanged" | "dry_run"> {
  const old = await readFile(file, "utf8").catch(() => null);
  if (old === body) return "unchanged";
  if (dryRun) return "dry_run";
  await writeFile(file, body);
  return "written";
}

/** Agencies that have data/public/<agency>/classes.json. */
export async function agenciesWithClasses(root: string = ROOT): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const out: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name === "inbox") continue;
    const ok = await readFile(path.join(root, e.name, "classes.json"), "utf8").then(
      () => true,
      () => false,
    );
    if (ok) out.push(e.name);
  }
  return out.sort();
}

async function main(argv: readonly string[]): Promise<number> {
  const dryRun = argv.includes("--dry-run");
  const inputs: AgencyInput[] = [];
  for (const agency of await agenciesWithClasses()) {
    const classesPath = path.join(ROOT, agency, "classes.json");
    const classes = ClassesFileSchema.parse(JSON.parse(await readFile(classesPath, "utf8")));
    const series = SeriesFileSchema.parse(
      buildAgencySeries(classes, { classesFile: path.relative(process.cwd(), classesPath), matchCareerTypes }),
    );
    inputs.push({ classes, series });
    const status = await writeIfChanged(path.join(ROOT, agency, "series.json"), `${JSON.stringify(series, null, 2)}\n`, dryRun);
    const c = series.counts;
    console.log(
      `${agency}: ${status} series=${c.series} classes_in_series=${c.classes_in_series}/${c.classes} edges=${c.edges} career_type_links=${c.class_career_types} ` +
        `conflicts=${series.review.level_order_conflicts.length} ambiguous_supervisory=${series.review.ambiguous_supervisory.length}`,
    );
  }
  const starter = StarterSeriesFileSchema.parse(buildStarterSeries(inputs));
  const status = await writeIfChanged(path.join(ROOT, "starter-series.json"), `${JSON.stringify(starter, null, 2)}\n`, dryRun);
  console.log(`starter-series: ${status} selected=${starter.starter_series.length} not_selected=${starter.not_selected.length}`);
  for (const s of starter.starter_series) console.log(`  ${s.slug}: ${s.agency_count} agencies (${s.ladder_agency_count} with a ladder)`);
  for (const s of starter.not_selected) console.log(`  - ${s.slug}: ${s.reason}`);
  return 0;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? (error.stack ?? error.message) : error);
    process.exitCode = 1;
  });
