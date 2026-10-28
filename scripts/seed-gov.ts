/**
 * npx tsx scripts/seed-gov.ts [--dry-run] [--allow-errors]
 *
 * Idempotent upsert of the City and County pay catalog (data/public/: every agency's
 * classes.json and series.json, and starter-series.json) into the gov_* tables with the
 * service role key (supabase/migrations/20261028002000_gov.sql). Keys: agency slug, class key
 * per agency, edge from/to. Safe to re-run: unchanged rows are skipped, and admin decisions
 * (published, show_mq_text, review_status on links and edges) are never overwritten.
 *
 *   --dry-run       validate data/public and print the row counts; no env vars or database needed
 *   --allow-errors  seed even when a catalog file failed validation (that file is left out)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (for example in .env.local) unless
 * --dry-run. Run scripts/seed.ts first so employers and career_types exist to link to.
 */
import path from "node:path";
import { createGovSupabaseDb, formatGovSeedReport, govPlanCounts, runGovSeed } from "@/lib/data/gov-import";
import { loadGovRecords } from "@/lib/data/gov-load";
import { flags, loadLocalEnv, serviceClientFromEnv } from "./lib/cli";

async function main(): Promise<void> {
  const opts = flags();
  // Keep every registry employer slug; the import links it when that employers row exists.
  const records = loadGovRecords(path.join(process.cwd(), "data"), { employerIsPublic: () => true });

  console.log(`Catalog: ${records.agencies.filter((a) => a.available).length} of ${records.agencies.length} agencies available`);
  for (const a of records.agencies.filter((x) => !x.available)) console.log(`  not available: ${a.slug} (${a.access})`);
  if (records.issues.length > 0) {
    console.log(`\n${records.issues.length} issue(s):`);
    for (const issue of records.issues) console.log(`  - ${issue}`);
  }
  console.log(`\nPlan (${opts.has("--dry-run") ? "dry run" : "seed"}):`);
  for (const { table, rows, note } of govPlanCounts(records)) console.log(`  ${table.padEnd(24)} ${String(rows).padStart(5)}${note ? `  (${note})` : ""}`);

  if (opts.has("--dry-run")) return;
  if (records.issues.length > 0 && !opts.has("--allow-errors")) {
    throw new Error(`${records.issues.length} catalog issue(s) above. Fix data/public or pass --allow-errors.`);
  }
  loadLocalEnv();
  const report = await runGovSeed(records, createGovSupabaseDb(serviceClientFromEnv()));
  console.log(`\nSeeded:\n${formatGovSeedReport(report)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
