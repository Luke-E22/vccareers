import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { GOV_READ_COLUMNS, recordsFromRows, type DbRow, type GovTableRows } from "./gov-rows";
import { indexGovRecords, type GovCatalog } from "./gov-queries";
import { dbError, publicDb } from "./supabase";

/**
 * Supabase mode: the gov_* tables read with the anon client (RLS returns published rows only),
 * turned back into the same records seed mode builds, so lib/data/gov.ts answers with the same
 * pure queries. The catalog is small (about 1,600 classes today, 2,600 at launch), so it is read
 * whole and kept for CACHE_MS per server process; concurrent callers share one load.
 */
const CACHE_MS = 5 * 60_000;
const PAGE = 1000;

let cached: { at: number; promise: Promise<GovCatalog> } | null = null;

/** The anon client without the generated types (the gov tables are typed by gov-rows.ts readers). */
function db(): SupabaseClient {
  return publicDb() as unknown as SupabaseClient;
}

async function selectAll(table: keyof typeof GOV_READ_COLUMNS | "employers_public", columns: string, ids?: readonly string[]): Promise<DbRow[]> {
  const out: DbRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db().from(table).select(columns).order("id").range(from, from + PAGE - 1);
    if (ids) q = q.in("id", [...ids]);
    const { data, error } = await q;
    if (error) throw dbError(`gov ${table}`, error);
    const rows = (data ?? []) as unknown as DbRow[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

async function load(): Promise<GovCatalog> {
  const [agencies, documents, series, classes, variants, links, edges, starter] = await Promise.all([
    selectAll("gov_agencies", GOV_READ_COLUMNS.gov_agencies),
    selectAll("gov_source_documents", GOV_READ_COLUMNS.gov_source_documents),
    selectAll("gov_series", GOV_READ_COLUMNS.gov_series),
    selectAll("gov_job_classes", GOV_READ_COLUMNS.gov_job_classes),
    selectAll("gov_class_pay", GOV_READ_COLUMNS.gov_class_pay),
    selectAll("gov_class_career_types", GOV_READ_COLUMNS.gov_class_career_types),
    selectAll("gov_ladder_edges", GOV_READ_COLUMNS.gov_ladder_edges),
    selectAll("gov_starter_series", GOV_READ_COLUMNS.gov_starter_series),
  ]);
  // Link an agency to our employer profile only when that profile is public.
  const employerIds = [...new Set(agencies.map((a) => a.employer_id).filter((id): id is string => typeof id === "string"))];
  const employers = employerIds.length ? await selectAll("employers_public", "id, slug", employerIds) : [];
  const employerSlugs = new Map(employers.map((e) => [String(e.id), String(e.slug)]));
  const rows: GovTableRows = { agencies, documents, series, classes, variants, links, edges, starter };
  const records = recordsFromRows(rows, employerSlugs);
  return indexGovRecords(records);
}

export function getGovSupabaseCatalog(): Promise<GovCatalog> {
  if (cached && Date.now() - cached.at <= CACHE_MS) return cached.promise;
  const promise = load();
  const entry = { at: Date.now(), promise };
  cached = entry;
  // A failed load is not kept: the next call tries again.
  promise.catch(() => {
    if (cached === entry) cached = null;
  });
  return promise;
}

/** Tests: forget the cached catalog. */
export function resetGovSupabaseCache(): void {
  cached = null;
}
