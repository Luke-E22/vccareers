/**
 * The seed's database interface. The plan runner (scripts/lib/run.ts) only talks to this, so the
 * same seed runs against Supabase (supabase-js, service role) and against PGlite with the real
 * migrations in tests (SQL).
 */

/** Tables the seed writes. */
export type SeedTable =
  | "industries"
  | "institutions"
  | "career_types"
  | "pathway_steps"
  | "employers"
  | "employer_career_types"
  | "memberships"
  | "featured_placements";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A value the seed writes: scalars, text[] and jsonb objects. */
export type SqlValue = string | number | boolean | null | readonly string[] | { readonly [key: string]: JsonValue };

export type Row = Readonly<Record<string, SqlValue>>;

/** A row read back: PGlite and PostgREST type a few columns differently (dates, numerics). */
export type DbRow = Record<string, unknown>;

export interface InFilter {
  column: string;
  in: readonly string[];
}

export interface DeleteWhere {
  eq: Readonly<Record<string, string>>;
  gt?: { column: string; value: number };
}

export interface SeedExecutor {
  readonly name: string;
  /** Rows of `table`, all of them or those whose `filter.column` is in `filter.in`. */
  select(table: SeedTable, columns: readonly string[], filter?: InFilter): Promise<DbRow[]>;
  /** insert ... on conflict (onConflict) do update set <every other given column>. Rows share one set of keys. */
  upsert(table: SeedTable, rows: readonly Row[], onConflict: readonly string[]): Promise<void>;
  insert(table: SeedTable, rows: readonly Row[]): Promise<void>;
  update(table: SeedTable, id: string, values: Row): Promise<void>;
  /** Deletes matching rows and returns how many went. */
  delete(table: SeedTable, where: DeleteWhere): Promise<number>;
}

/** Throws unless every row has exactly the same keys (one statement per batch). */
export function assertUniformRows(table: string, rows: readonly Row[]): string[] {
  const first = rows[0];
  if (!first) return [];
  const keys = Object.keys(first);
  const signature = keys.join(",");
  for (const row of rows) {
    if (Object.keys(row).join(",") !== signature) {
      throw new Error(`${table}: rows in one batch must have the same columns (${signature})`);
    }
  }
  return keys;
}
