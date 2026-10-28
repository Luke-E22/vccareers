/**
 * npm run import:sweep [-- --dry-run] [-- --allow-errors]
 *
 * Imports data/employers-sweep.csv (SPEC 11) and data/employer-career-types.csv into Supabase:
 * validates every row, derives the slug when blank, email_domain from the website (www.
 * stripped) and region from cities (trigger), sets status basic (member for members.json), and
 * publishes rows with a name, a website and at least one city. Upserts by slug and never
 * downgrades or edits a member, lapsed, hidden or claimed employer. Industries and career types
 * must be in the database already (npm run seed does everything in order).
 *
 * Prints the unpublished and rejected rows as Markdown for PROGRESS.md.
 */
import path from "node:path";
import { loadSeedData, seedErrors } from "@/lib/data/seed-load";
import { flags, loadLocalEnv, serviceClientFromEnv } from "./lib/cli";
import { buildSeedPlan } from "./lib/plan";
import { issuesReport, missingFilesReport, unpublishedReport } from "./lib/report";
import { formatReport, runSweepImport } from "./lib/run";
import { createSupabaseExecutor } from "./lib/supabase-executor";

async function main(): Promise<void> {
  const opts = flags();
  const data = loadSeedData(path.join(process.cwd(), "data"));
  const plan = buildSeedPlan(data);
  const sweepIssues = data.issues.filter((i) => i.file === "employers-sweep.csv" || i.file === "employer-career-types.csv");

  console.log(missingFilesReport(data));
  console.log(issuesReport({ issues: sweepIssues }));
  const published = plan.employers.filter((e) => e.published).length;
  console.log(
    `\nSweep: ${plan.employers.length} valid row(s), ${published} published, ${plan.employers.length - published} unpublished, ${data.rejectedSweepRows.length} rejected; ${plan.employerCareerTypes.length} career type link(s)`,
  );
  console.log(`\n${unpublishedReport(data)}`);

  if (opts.has("--dry-run")) return;
  if (seedErrors({ issues: sweepIssues }).length > 0 && !opts.has("--allow-errors")) {
    throw new Error("Validation errors above. Fix the CSV or pass --allow-errors to import the valid rows only.");
  }
  loadLocalEnv();
  const report = await runSweepImport(plan, createSupabaseExecutor(serviceClientFromEnv()));
  console.log(`\nImported:\n${formatReport(report)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
