import "server-only";

import path from "node:path";
import { loadGovRecords } from "./gov-load";
import { indexGovRecords, type GovCatalog } from "./gov-queries";
import { seedEmployer } from "./seed-queries";
import { getSeedStore } from "./seed-store";

/**
 * Seed mode (no Supabase env vars): the City and County catalog in data/public/, loaded and
 * validated once per server process. In `next dev` it reloads every few seconds so a new ingest
 * run shows up without a restart. next.config.ts traces data/** into every serverless function.
 * Files that fail validation are left out and logged; lib/data/gov.test.ts fails on them.
 */
const DEV_RELOAD_MS = 5_000;

let catalog: GovCatalog | null = null;
let loadedAt = 0;
let lastWarning = "";

export function getGovSeedCatalog(): GovCatalog {
  const stale = process.env.NODE_ENV === "development" && Date.now() - loadedAt > DEV_RELOAD_MS;
  if (!catalog || stale) {
    const store = getSeedStore();
    const records = loadGovRecords(path.join(process.cwd(), "data"), {
      employerIsPublic: (slug) => seedEmployer(store, slug) !== null,
    });
    const warning = records.issues.join("\n");
    if (records.issues.length > 0 && warning !== lastWarning) {
      console.warn(`[lib/data/gov] ${records.issues.length} catalog issue(s); those items are left out:\n${warning}`);
    }
    lastWarning = warning;
    catalog = indexGovRecords(records);
    loadedAt = Date.now();
  }
  return catalog;
}
