/**
 * Read-only compliance check for any link cache: lists entries whose URL (or final URL after
 * redirects) is on BLOCKED_SOURCES (fetch.ts), with the cached body file, so whoever owns the cache
 * can delete them. It never fetches and never deletes anything.
 *
 *   npx tsx ingest/gov/blocked-report.ts [path/to/links.json]     (default .cache/audit/links.json)
 *
 * Accepts { results: { [url]: { effective?, file? } } } (the audit link checker's format), a plain
 * { [url]: ... } map, or an array of URL strings. Exit code 1 when anything blocked is found.
 *
 * A link checker should call blockedReason(url) before it requests a URL, skip blocked hosts
 * (record them as link-only), and send USER_AGENT; never a browser User-Agent.
 */
import { readFile } from "node:fs/promises";
import { blockedReason } from "./fetch";

export interface BlockedEntry {
  url: string;
  /** The final URL after redirects, when the cache recorded one. */
  effective: string | null;
  /** The cached body file, when the cache recorded one. */
  file: string | null;
  reason: string;
}

function reasonFor(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return blockedReason(url);
  } catch {
    return null;
  }
}

/** Blocked entries in a parsed link cache (see the module comment for the accepted shapes). */
export function findBlocked(cache: unknown): BlockedEntry[] {
  const entries: { url: string; effective: string | null; file: string | null }[] = [];
  const fromMap = (map: Record<string, unknown>) => {
    for (const [url, v] of Object.entries(map)) {
      const rec = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
      entries.push({
        url,
        effective: typeof rec.effective === "string" && rec.effective !== "" ? rec.effective : null,
        file: typeof rec.file === "string" && rec.file !== "" ? rec.file : null,
      });
    }
  };
  if (Array.isArray(cache)) {
    for (const u of cache) if (typeof u === "string") entries.push({ url: u, effective: null, file: null });
  } else if (cache && typeof cache === "object") {
    const obj = cache as Record<string, unknown>;
    if (obj.results && typeof obj.results === "object") fromMap(obj.results as Record<string, unknown>);
    else fromMap(obj);
  }
  const out: BlockedEntry[] = [];
  for (const e of entries) {
    const reason = reasonFor(e.url) ?? reasonFor(e.effective);
    if (reason) out.push({ ...e, reason });
  }
  return out.sort((a, b) => (a.url < b.url ? -1 : 1));
}

async function main(argv: readonly string[]): Promise<number> {
  const file = argv[0] ?? ".cache/audit/links.json";
  let cache: unknown;
  try {
    cache = JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    console.error(`cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const blocked = findBlocked(cache);
  for (const b of blocked) {
    console.log(`${b.url}${b.effective && b.effective !== b.url ? ` -> ${b.effective}` : ""}\n  file: ${b.file ?? "(none)"}\n  rule: ${b.reason}`);
  }
  console.log(`${blocked.length} blocked ${blocked.length === 1 ? "entry" : "entries"} in ${file}`);
  return blocked.length > 0 ? 1 : 0;
}

if (process.argv[1] && /blocked-report\.ts$/.test(process.argv[1])) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    });
}
