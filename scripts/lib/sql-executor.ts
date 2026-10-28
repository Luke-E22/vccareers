/**
 * SeedExecutor over plain SQL: any (sql, params) => rows function, such as PGlite's query in the
 * tests (supabase/tests/db.ts applies the real migrations) or node-postgres.
 */
import { assertUniformRows, type DbRow, type DeleteWhere, type InFilter, type Row, type SeedExecutor, type SeedTable, type SqlValue } from "./executor";

export type QueryFn = (sql: string, params: unknown[]) => Promise<{ rows: DbRow[] }>;

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function ident(name: string): string {
  if (!IDENTIFIER.test(name)) throw new Error(`Unsafe SQL identifier: ${name}`);
  return `"${name}"`;
}

function table(name: SeedTable): string {
  return `public.${ident(name)}`;
}

/** jsonb objects go in as JSON text; arrays and scalars as they are. */
function param(value: SqlValue): unknown {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) return JSON.stringify(value);
  return value;
}

/** Keeps each statement well under Postgres's 65,535 parameter limit. */
const MAX_PARAMS = 30_000;

function batches(rows: readonly Row[], columns: number): Row[][] {
  const size = Math.max(1, Math.floor(MAX_PARAMS / Math.max(1, columns)));
  const out: Row[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

function valuesClause(rows: readonly Row[], columns: readonly string[], params: unknown[]): string {
  return rows
    .map((row) => `(${columns.map((c) => {
      params.push(param(row[c] ?? null));
      return `$${params.length}`;
    }).join(", ")})`)
    .join(", ");
}

export function createSqlExecutor(query: QueryFn): SeedExecutor {
  async function insertRows(t: SeedTable, rows: readonly Row[], conflict: readonly string[] | null) {
    const columns = assertUniformRows(t, rows);
    if (columns.length === 0) return;
    for (const batch of batches(rows, columns.length)) {
      const params: unknown[] = [];
      let sql = `insert into ${table(t)} (${columns.map(ident).join(", ")}) values ${valuesClause(batch, columns, params)}`;
      if (conflict) {
        const updates = columns.filter((c) => !conflict.includes(c));
        sql += ` on conflict (${conflict.map(ident).join(", ")}) `;
        sql += updates.length
          ? `do update set ${updates.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(", ")}`
          : "do nothing";
      }
      await query(sql, params);
    }
  }

  return {
    name: "sql",
    async select(t: SeedTable, columns: readonly string[], filter?: InFilter) {
      if (filter && filter.in.length === 0) return [];
      const cols = columns.map(ident).join(", ");
      if (!filter) return (await query(`select ${cols} from ${table(t)}`, [])).rows;
      return (await query(`select ${cols} from ${table(t)} where ${ident(filter.column)}::text = any($1::text[])`, [[...filter.in]])).rows;
    },
    async upsert(t, rows, onConflict) {
      await insertRows(t, rows, onConflict);
    },
    async insert(t, rows) {
      await insertRows(t, rows, null);
    },
    async update(t, id, values) {
      const columns = Object.keys(values);
      if (columns.length === 0) return;
      const params: unknown[] = columns.map((c) => param(values[c] ?? null));
      params.push(id);
      const sets = columns.map((c, i) => `${ident(c)} = $${i + 1}`).join(", ");
      await query(`update ${table(t)} set ${sets} where id = $${params.length}`, params);
    },
    async delete(t, where: DeleteWhere) {
      const params: unknown[] = [];
      const clauses = Object.entries(where.eq).map(([c, v]) => {
        params.push(v);
        return `${ident(c)} = $${params.length}`;
      });
      if (where.gt) {
        params.push(where.gt.value);
        clauses.push(`${ident(where.gt.column)} > $${params.length}`);
      }
      if (clauses.length === 0) throw new Error("delete needs a where clause");
      const res = await query(`delete from ${table(t)} where ${clauses.join(" and ")} returning 1`, params);
      return res.rows.length;
    },
  };
}
