import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { site } from "./site";

/**
 * The site's domain is venturacountycareers.com (Luke, 2026-11-07). The earlier vccareer.com does
 * not serve this site, so it must never reach a page, an email, a share image or a data file again.
 * brand/ (the read-only design-system snapshot) and the already-applied SQL migrations are exempt.
 */
const ROOT = join(__dirname, "..");
const SCAN = ["app", "components", "lib", "data", "ingest", "netlify", "public", "scripts"];
const SKIP = new Set(["node_modules", ".next", ".cache"]);
// Also catches the escaped form used inside regular expressions (vccareer\\.com).
const OLD = /vccareer\\?\.com/i;

function* files(dir: string): Generator<string> {
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP.has(entry) || entry.startsWith(".next")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(tsx?|mts|mjs|js|json|md|svg|txt|csv)$/.test(entry)) yield full;
  }
}

describe("domain", () => {
  it("is venturacountycareers.com", () => {
    expect(site.domain).toBe("venturacountycareers.com");
  });

  it("never mentions the old vccareer.com domain", () => {
    const hits: string[] = [];
    for (const dir of SCAN) {
      for (const file of files(join(ROOT, dir))) {
        if (file === __filename) continue;
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (OLD.test(line)) hits.push(`${relative(ROOT, file)}:${i + 1}`);
          });
      }
    }
    expect(hits).toEqual([]);
  });
});
