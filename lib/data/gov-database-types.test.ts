/**
 * lib/data/gov-database.types.ts must match 20261028002000_gov.sql exactly, by the rules of
 * supabase/tests/database-types.test.ts (column types, nullability, Insert optionality, foreign
 * keys), so it can be pasted into lib/data/database.types.ts as is.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "@/supabase/tests/db";

const FILE = fileURLToPath(new URL("./gov-database.types.ts", import.meta.url));
const source = ts.createSourceFile(FILE, readFileSync(FILE, "utf8"), ts.ScriptTarget.Latest, true);

type Member = { name: string; optional: boolean; type: string };

function propName(name: ts.PropertyName): string {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  throw new Error(`Unsupported property name: ${name.getText(source)}`);
}
function members(node: ts.TypeLiteralNode): Record<string, ts.TypeNode> {
  const out: Record<string, ts.TypeNode> = {};
  for (const m of node.members) if (ts.isPropertySignature(m) && m.type) out[propName(m.name)] = m.type;
  return out;
}
function fields(node: ts.TypeNode | undefined): Member[] {
  if (!node || !ts.isTypeLiteralNode(node)) throw new Error("expected a type literal");
  return node.members.filter(ts.isPropertySignature).map((m) => ({
    name: propName(m.name),
    optional: Boolean(m.questionToken),
    type: (m.type?.getText(source) ?? "").replace(/\s+/g, ""),
  }));
}

let tables: Record<string, ts.TypeNode> = {};
source.forEachChild((n) => {
  if (ts.isTypeAliasDeclaration(n) && n.name.text === "GovTables" && ts.isTypeLiteralNode(n.type)) tables = members(n.type);
});

type Column = { table_name: string; column_name: string; is_nullable: "YES" | "NO"; column_default: string | null; data_type: string; udt_name: string };

function tsType(col: Column): string {
  const map: Record<string, string> = { uuid: "string", text: "string", timestamptz: "string", date: "string", int4: "number", numeric: "number", bool: "boolean", jsonb: "Json" };
  const base = col.data_type === "ARRAY" ? (col.udt_name === "_text" ? "string[]" : `unmapped:${col.udt_name}`) : (map[col.udt_name] ?? `unmapped:${col.udt_name}`);
  return col.is_nullable === "YES" ? `${base}|null` : base;
}

let db: PGlite;
let columns: Column[];

beforeAll(async () => {
  db = await createTestDb();
  columns = (
    await db.query<Column>(`
      select table_name, column_name, is_nullable, column_default, data_type, udt_name from information_schema.columns
      where table_schema = 'public' and table_name like 'gov\\_%' order by table_name, column_name`)
  ).rows;
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("GovTables matches the gov migration", () => {
  it("lists exactly the gov tables", () => {
    expect(Object.keys(tables).sort()).toEqual([...new Set(columns.map((c) => c.table_name))]);
  });

  it("has every column with its type, nullability and Insert optionality", () => {
    for (const [table, node] of Object.entries(tables)) {
      if (!ts.isTypeLiteralNode(node)) throw new Error(`${table} is not a type literal`);
      const parts = members(node);
      const cols = columns.filter((c) => c.table_name === table);
      const by = (m: Member[]) => Object.fromEntries(m.map((x) => [x.name, x]));
      const row = by(fields(parts.Row));
      const insert = by(fields(parts.Insert));
      const update = by(fields(parts.Update));
      for (const part of [row, insert, update]) expect(Object.keys(part).sort(), table).toEqual(cols.map((c) => c.column_name).sort());
      for (const col of cols) {
        const where = `${table}.${col.column_name}`;
        expect(row[col.column_name], where).toMatchObject({ type: tsType(col), optional: false });
        expect(insert[col.column_name], where).toMatchObject({ type: tsType(col), optional: col.is_nullable === "YES" || col.column_default !== null });
        expect(update[col.column_name], where).toMatchObject({ type: tsType(col), optional: true });
      }
    }
  });

  it("lists every foreign key as a relationship", async () => {
    const { rows } = await db.query<{ table_name: string; conname: string; ref: string }>(`
      select cl.relname as table_name, con.conname, ref.relname as ref
      from pg_constraint con join pg_class cl on cl.oid = con.conrelid join pg_class ref on ref.oid = con.confrelid
      where con.contype = 'f' and cl.relname like 'gov\\_%'`);
    for (const [table, node] of Object.entries(tables)) {
      if (!ts.isTypeLiteralNode(node)) continue;
      const text = members(node).Relationships?.getText(source) ?? "";
      const declared = [...text.matchAll(/foreignKeyName: "([^"]+)";[\s\S]*?referencedRelation: "([^"]+)"/g)]
        .filter((m) => m[2] !== "employers_public")
        .map((m) => `${m[1]}->${m[2]}`)
        .sort();
      const actual = rows.filter((r) => r.table_name === table).map((r) => `${r.conname}->${r.ref}`).sort();
      expect(declared, table).toEqual(actual);
    }
  });
});
