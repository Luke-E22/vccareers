/**
 * Runs one agency's parser and writes data/public/<agency>/classes.json after zod validation.
 * The CLI is run.ts; this module holds the logic so tests can drive it with fake parsers.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { agencyRecord, type AgencyEntry } from "./agencies";
import { applyCaveats } from "./caveats";
import { ClassesFileSchema, countWithPay, type ClassesFile } from "./contract";
import { fetchSource, readInbox, type FetchOptions } from "./fetch";
import { MissingInputError, type GovParser, type ParseResult, type ParserContext } from "./parser";

export interface RunOptions {
  refresh?: boolean;
  /** Validate and report, but write nothing. */
  dryRun?: boolean;
  /** Defaults to <cwd>/data/public. */
  outRoot?: string;
  /** Defaults to <cwd>/data/public/inbox. */
  inboxRoot?: string;
  parsers: readonly GovParser[];
  now?: Date;
  log?: (message: string) => void;
  fetchOptions?: Omit<FetchOptions, "refresh" | "log">;
}

export type RunStatus = "written" | "unchanged" | "dry_run" | "no_parser" | "missing_input" | "invalid" | "failed";

export interface RunOutcome {
  agency: string;
  status: RunStatus;
  message: string;
  path?: string;
  counts?: ClassesFile["counts"];
  confirm?: number;
}

/**
 * The classes.json object for a parse result (not yet validated). Classes sorted by key, generic
 * caveats added (caveats.ts, as of `now`), confirm de-duplicated.
 */
export function buildClassesFile(entry: AgencyEntry, parser: GovParser, result: ParseResult, now: Date): ClassesFile {
  const withCaveats = applyCaveats(result.classes, now);
  const classes = withCaveats.classes.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return {
    agency: agencyRecord(entry),
    source_documents: result.source_documents,
    classes,
    generated_at: now.toISOString(),
    parser: { name: parser.name, version: parser.version },
    counts: { classes: classes.length, with_pay: countWithPay(classes), skipped: result.skipped },
    confirm: [...new Set([...result.confirm, ...withCaveats.confirm].map(asConfirm))],
  };
}

/** Every confirm line in the "[CONFIRM: ...]" form (CLAUDE.md); lines a parser wrote bare are wrapped. */
export function asConfirm(line: string): string {
  const t = line.trim();
  return /^\[CONFIRM:.*\]$/s.test(t) ? t : `[CONFIRM: ${t}]`;
}

export function classesFilePath(agencySlug: string, outRoot: string = path.join(process.cwd(), "data", "public")): string {
  return path.join(outRoot, agencySlug, "classes.json");
}

/** Stable JSON for classes.json. */
export function serializeClassesFile(file: ClassesFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

function sameIgnoringGeneratedAt(a: string, b: ClassesFile): boolean {
  try {
    const old = JSON.parse(a) as ClassesFile;
    return JSON.stringify({ ...old, generated_at: "" }) === JSON.stringify({ ...b, generated_at: "" });
  } catch {
    return false;
  }
}

/** Run the registered parser for one agency. Never throws for expected outcomes; see RunOutcome.status. */
export async function runAgency(entry: AgencyEntry, opts: RunOptions): Promise<RunOutcome> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const parser = opts.parsers.find((p) => p.agency === entry.slug);
  if (!parser) {
    const how =
      entry.access === "auto"
        ? "auto-fetch agency"
        : entry.access === "manual_download"
          ? `manual download into data/public/inbox/${entry.slug}/`
          : "records request";
    return { agency: entry.slug, status: "no_parser", message: `no parser registered (${how})` };
  }

  const now = opts.now ?? new Date();
  const ctx: ParserContext = {
    agency: entry,
    now,
    refresh: opts.refresh ?? false,
    fetch: (url) => fetchSource(url, entry.slug, { ...opts.fetchOptions, refresh: opts.refresh, log }),
    inbox: () => readInbox(entry.slug, { inboxRoot: opts.inboxRoot }),
    log: (m) => log(`[${entry.slug}] ${m}`),
  };

  let result: ParseResult;
  try {
    result = await parser.parse(ctx);
  } catch (err) {
    if (err instanceof MissingInputError) return { agency: entry.slug, status: "missing_input", message: err.message };
    return { agency: entry.slug, status: "failed", message: err instanceof Error ? (err.stack ?? err.message) : String(err) };
  }

  const file = buildClassesFile(entry, parser, result, now);
  const parsed = ClassesFileSchema.safeParse(file);
  if (!parsed.success) {
    const pretty = z.prettifyError(parsed.error).split("\n").slice(0, 60).join("\n");
    return { agency: entry.slug, status: "invalid", message: `classes.json failed validation; nothing written:\n${pretty}` };
  }
  if (parsed.data.agency.slug !== entry.slug) {
    return { agency: entry.slug, status: "invalid", message: `parser returned agency ${parsed.data.agency.slug}` };
  }

  const outPath = classesFilePath(entry.slug, opts.outRoot);
  const summary = { counts: parsed.data.counts, confirm: parsed.data.confirm.length, path: outPath };
  if (opts.dryRun) return { agency: entry.slug, status: "dry_run", message: "valid (dry run, not written)", ...summary };

  let existing: string | null = null;
  try {
    existing = await readFile(outPath, "utf8");
  } catch {
    existing = null;
  }
  if (existing !== null && sameIgnoringGeneratedAt(existing, parsed.data)) {
    return { agency: entry.slug, status: "unchanged", message: "no change since the last run", ...summary };
  }
  await mkdir(path.dirname(outPath), { recursive: true });
  const tmp = `${outPath}.part`;
  await writeFile(tmp, serializeClassesFile(parsed.data));
  await rename(tmp, outPath);
  return { agency: entry.slug, status: "written", message: "written", ...summary };
}
