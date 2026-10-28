/**
 * SeedExecutor over supabase-js with the service role key (bypasses RLS). Batches requests so
 * PostgREST URLs and bodies stay small, and pages through selects (PostgREST returns at most
 * 1,000 rows per request by default).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertUniformRows, type DbRow, type DeleteWhere, type InFilter, type SeedExecutor, type SeedTable } from "./executor";

const WRITE_BATCH = 200;
const IN_BATCH = 150;
const PAGE = 1000;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function fail(what: string, error: { message: string; code?: string; details?: string | null }): never {
  throw new Error(`${what}: ${error.message}${error.code ? ` (${error.code})` : ""}${error.details ? ` ${error.details}` : ""}`);
}

export function createSupabaseExecutor(client: SupabaseClient): SeedExecutor {
  async function selectAll(t: SeedTable, cols: string, filter?: { column: string; in: string[] }): Promise<DbRow[]> {
    const out: DbRow[] = [];
    for (let from = 0; ; from += PAGE) {
      let q = client.from(t).select(cols).order("id").range(from, from + PAGE - 1);
      if (filter) q = q.in(filter.column, filter.in);
      const { data, error } = await q;
      if (error) fail(`select ${t}`, error);
      const rows = (data ?? []) as unknown as DbRow[];
      out.push(...rows);
      if (rows.length < PAGE) return out;
    }
  }

  return {
    name: "supabase",
    async select(t: SeedTable, columns: readonly string[], filter?: InFilter) {
      const cols = columns.join(",");
      if (!filter) return selectAll(t, cols);
      const out: DbRow[] = [];
      for (const values of chunk(filter.in, IN_BATCH)) out.push(...(await selectAll(t, cols, { column: filter.column, in: values })));
      return out;
    },
    async upsert(t, rows, onConflict) {
      assertUniformRows(t, rows);
      for (const batch of chunk(rows, WRITE_BATCH)) {
        const { error } = await client.from(t).upsert(batch, { onConflict: onConflict.join(","), ignoreDuplicates: false });
        if (error) fail(`upsert ${t}`, error);
      }
    },
    async insert(t, rows) {
      assertUniformRows(t, rows);
      for (const batch of chunk(rows, WRITE_BATCH)) {
        const { error } = await client.from(t).insert(batch);
        if (error) fail(`insert ${t}`, error);
      }
    },
    async update(t, id, values) {
      if (Object.keys(values).length === 0) return;
      const { error } = await client.from(t).update(values).eq("id", id);
      if (error) fail(`update ${t}`, error);
    },
    async delete(t, where: DeleteWhere) {
      let q = client.from(t).delete({ count: "exact" });
      for (const [column, value] of Object.entries(where.eq)) q = q.eq(column, value);
      if (where.gt) q = q.gt(where.gt.column, where.gt.value);
      const { error, count } = await q;
      if (error) fail(`delete ${t}`, error);
      return count ?? 0;
    },
  };
}
