/**
 * Public careers Phase A: build data/public/<agency>/classes.json from each agency's own pay schedule.
 *
 *   npx tsx ingest/gov/run.ts <agency|all> [--refresh] [--dry-run]
 *   npx tsx ingest/gov/run.ts --list           registry, access method and parser status
 *   npx tsx ingest/gov/run.ts --inbox-readme   rewrite data/public/inbox/README.md from the registry
 *
 * <agency> is a slug or alias from ingest/gov/agencies.ts ("county-of-ventura", "county", "oxnard").
 * --refresh downloads auto-fetch documents again instead of using .cache/gov/.
 * Exit code 1 when a named agency fails, is invalid or has no parser; `all` fails only on failed/invalid.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { AGENCIES, INBOX_DIR, getAgency, renderInboxReadme } from "./agencies";
import { PARSERS } from "./parsers";
import { runAgency, type RunOutcome } from "./runner";

function usage(): string {
  return [
    "usage: npx tsx ingest/gov/run.ts <agency|all> [--refresh] [--dry-run]",
    "       npx tsx ingest/gov/run.ts --list | --inbox-readme",
    `agencies: ${AGENCIES.map((a) => a.slug).join(", ")}`,
  ].join("\n");
}

function printOutcome(o: RunOutcome): void {
  const counts = o.counts ? ` classes=${o.counts.classes} with_pay=${o.counts.with_pay} skipped=${o.counts.skipped} confirm=${o.confirm ?? 0}` : "";
  const where = o.path ? ` -> ${path.relative(process.cwd(), o.path)}` : "";
  console.log(`${o.agency}: ${o.status}${counts}${where}${o.message && o.status !== "written" ? `\n  ${o.message.replace(/\n/g, "\n  ")}` : ""}`);
}

async function main(argv: readonly string[]): Promise<number> {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const args = argv.filter((a) => !a.startsWith("--"));
  const known = new Set(["--refresh", "--dry-run", "--list", "--inbox-readme", "--help"]);
  const unknown = [...flags].filter((f) => !known.has(f));
  if (unknown.length > 0 || flags.has("--help")) {
    console.log(`${unknown.length > 0 ? `unknown flag ${unknown.join(" ")}\n` : ""}${usage()}`);
    return unknown.length > 0 ? 1 : 0;
  }

  if (flags.has("--list")) {
    for (const a of AGENCIES) {
      const parser = PARSERS.find((p) => p.agency === a.slug);
      console.log(`${a.slug.padEnd(24)} ${a.access.padEnd(16)} ${parser ? `${parser.name}@${parser.version}` : "(no parser)"}`);
    }
    return 0;
  }

  if (flags.has("--inbox-readme")) {
    const file = path.join(process.cwd(), INBOX_DIR, "README.md");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, renderInboxReadme());
    console.log(`wrote ${path.relative(process.cwd(), file)}`);
    return 0;
  }

  const target = args[0];
  if (!target || args.length > 1) {
    console.log(usage());
    return 1;
  }
  const entries = target === "all" ? AGENCIES : [getAgency(target)];
  const opts = { refresh: flags.has("--refresh"), dryRun: flags.has("--dry-run"), parsers: PARSERS };
  let failed = false;
  for (const entry of entries) {
    const outcome = await runAgency(entry, opts);
    printOutcome(outcome);
    const bad = outcome.status === "failed" || outcome.status === "invalid";
    const missing = outcome.status === "no_parser" || outcome.status === "missing_input";
    if (bad || (target !== "all" && missing)) failed = true;
  }
  return failed ? 1 : 0;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
