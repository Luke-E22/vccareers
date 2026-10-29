import "server-only";

import path from "node:path";
import { loadSeedData } from "./seed-load";
import { buildSeedStore, type SeedStore } from "./seed-model";
import { formatIssue } from "./seed-schema";

/**
 * The seed files in data/, loaded and validated once per server process (seed mode: no Supabase
 * env vars). In `next dev` they reload every couple of seconds so edits to data/ show up without
 * a restart. next.config.ts traces data/** into every server function so this works on Netlify too.
 * Items that fail validation are left out and logged; lib/data/seed-data.test.ts fails on them.
 */
const DEV_RELOAD_MS = 2_000;

let store: SeedStore | null = null;
let loadedAt = 0;
let lastWarning = "";

export function getSeedStore(): SeedStore {
  const stale = process.env.NODE_ENV === "development" && Date.now() - loadedAt > DEV_RELOAD_MS;
  if (!store || stale) {
    const data = loadSeedData(path.join(process.cwd(), "data"));
    const errors = data.issues.filter((i) => i.level === "error").map(formatIssue);
    const warning = errors.join("\n");
    if (errors.length > 0 && warning !== lastWarning) {
      console.warn(`[lib/data] ${errors.length} seed data error(s); the items are left out:\n${warning}`);
    }
    lastWarning = warning;
    store = buildSeedStore(data);
    loadedAt = Date.now();
  }
  return store;
}
