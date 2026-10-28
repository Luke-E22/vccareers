/**
 * npm run seed [-- --dry-run] [-- --confirms] [-- --allow-errors]
 *
 * Idempotent seed of Supabase from data/ (SPEC 5 and 7, data/README.md) with the service role
 * key: industries, institutions, career types, pathway steps, employers (the sweep importer),
 * employer_career_types, member profiles, memberships, featured placements. Safe to re-run: it
 * never downgrades a member, lapsed or hidden employer and never overwrites member edits.
 *
 *   --dry-run       validate data/ and print what would be written; no database needed
 *   --confirms      also print every [CONFIRM] in data/ as Markdown (for PROGRESS.md)
 *   --allow-errors  seed even when some items fail validation (they are left out)
 */
import path from "node:path";
import { loadSeedData, seedErrors } from "@/lib/data/seed-load";
import { flags, loadLocalEnv, serviceClientFromEnv } from "./lib/cli";
import { buildSeedPlan, planCounts } from "./lib/plan";
import { confirmsReport, issuesReport, missingFilesReport, unpublishedReport } from "./lib/report";
import { formatReport, runSeed } from "./lib/run";
import { createSupabaseExecutor } from "./lib/supabase-executor";

async function main(): Promise<void> {
  const opts = flags();
  const data = loadSeedData(path.join(process.cwd(), "data"));
  const plan = buildSeedPlan(data);

  console.log(missingFilesReport(data));
  console.log(issuesReport(data));
  console.log(`\nPlan (${opts.has("--dry-run") ? "dry run" : "seed"}):`);
  for (const { step, rows } of planCounts(plan)) console.log(`  ${step.padEnd(22)} ${rows}`);
  console.log(`\n${data.confirms.length} [CONFIRM] item(s) in data/${opts.has("--confirms") ? "" : " (print them with --confirms)"}`);
  if (opts.has("--confirms")) console.log(`\n${confirmsReport(data)}`);
  console.log(`\n${unpublishedReport(data)}`);

  if (opts.has("--dry-run")) return;
  const errors = seedErrors(data);
  if (errors.length > 0 && !opts.has("--allow-errors")) {
    throw new Error(`${errors.length} validation error(s) above. Fix data/ or pass --allow-errors to seed without those items.`);
  }
  loadLocalEnv();
  const report = await runSeed(plan, createSupabaseExecutor(serviceClientFromEnv()));
  console.log(`\nSeeded:\n${formatReport(report)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
