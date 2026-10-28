/**
 * lib/data/database.types.ts is hand-written (no Supabase CLI here). This test keeps it exact:
 * it parses the file with the TypeScript compiler API and compares every table, view, column,
 * column type, nullability, Insert optionality, foreign key, enum and RPC with the migrated
 * database. It also checks that supabase-js infers query types from it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import ts from "typescript";
import { createClient } from "@supabase/supabase-js";
import type { PGlite } from "@electric-sql/pglite";
import { Constants, type Database, type EmployerSearchHit, type Region } from "@/lib/data/database.types";
import { REPO_ROOT, createTestDb } from "./db";

type Member = { name: string; optional: boolean; type: string };
type Shape = Record<string, ts.TypeLiteralNode>;

const TYPES_FILE = path.join(REPO_ROOT, "lib", "data", "database.types.ts");
const source = ts.createSourceFile(TYPES_FILE, readFileSync(TYPES_FILE, "utf8"), ts.ScriptTarget.Latest, true);

function propName(name: ts.PropertyName): string {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  throw new Error(`Unsupported property name: ${name.getText(source)}`);
}

function literalMembers(node: ts.TypeLiteralNode): Shape {
  const out: Shape = {};
  for (const m of node.members) {
    if (ts.isPropertySignature(m) && m.type && ts.isTypeLiteralNode(m.type)) out[propName(m.name)] = m.type;
  }
  return out;
}

function fields(node: ts.TypeLiteralNode): Member[] {
  return node.members.filter(ts.isPropertySignature).map((m) => ({
    name: propName(m.name),
    optional: Boolean(m.questionToken),
    type: (m.type?.getText(source) ?? "").replace(/\s+/g, ""),
  }));
}

function memberNode(node: ts.TypeLiteralNode, name: string): ts.TypeNode | undefined {
  return node.members.filter(ts.isPropertySignature).find((m) => propName(m.name) === name)?.type;
}

function schema() {
  let database: ts.TypeLiteralNode | undefined;
  source.forEachChild((n) => {
    if (ts.isTypeAliasDeclaration(n) && n.name.text === "Database" && ts.isTypeLiteralNode(n.type)) database = n.type;
  });
  if (!database) throw new Error("type Database not found");
  const pub = literalMembers(database).public;
  if (!pub) throw new Error("Database.public not found");
  const parts = literalMembers(pub);
  const get = (k: string) => {
    const v = parts[k];
    if (!v) throw new Error(`Database.public.${k} not found`);
    return v;
  };
  return { pub, tables: literalMembers(get("Tables")), views: literalMembers(get("Views")), functions: get("Functions"), enums: get("Enums") };
}

const ts_ = schema();

type Column = {
  table_name: string;
  column_name: string;
  is_nullable: "YES" | "NO";
  column_default: string | null;
  data_type: string;
  udt_name: string;
};

function tsType(col: Column, nullable: boolean): string {
  const enumRef = (name: string) => `Database["public"]["Enums"]["${name}"]`;
  let base: string;
  if (col.data_type === "USER-DEFINED") base = enumRef(col.udt_name);
  else if (col.data_type === "ARRAY") {
    const el = col.udt_name.replace(/^_/, "");
    base = el === "text" ? "string[]" : `${enumRef(el)}[]`;
  } else {
    const map: Record<string, string> = {
      uuid: "string",
      text: "string",
      timestamptz: "string",
      date: "string",
      int4: "number",
      numeric: "number",
      bool: "boolean",
      jsonb: "Json",
      tsvector: "unknown",
    };
    const mapped = map[col.udt_name];
    if (!mapped) throw new Error(`No TS mapping for ${col.table_name}.${col.column_name} (${col.udt_name})`);
    base = mapped;
  }
  return (nullable && base !== "unknown" ? `${base}|null` : base).replace(/\s+/g, "");
}

let db: PGlite;
let columns: Column[];

beforeAll(async () => {
  db = await createTestDb();
  columns = (
    await db.query<Column>(`
      select table_name, column_name, is_nullable, column_default, data_type, udt_name
      from information_schema.columns where table_schema = 'public' order by table_name, column_name`)
  ).rows;
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("lib/data/database.types.ts matches the migrations", () => {
  it("lists exactly the tables and views", async () => {
    const { rows } = await db.query<{ table_name: string; table_type: string }>(
      "select table_name, table_type from information_schema.tables where table_schema = 'public' order by 1",
    );
    expect(Object.keys(ts_.tables).sort()).toEqual(
      rows.filter((r) => r.table_type === "BASE TABLE").map((r) => r.table_name),
    );
    expect(Object.keys(ts_.views).sort()).toEqual(rows.filter((r) => r.table_type === "VIEW").map((r) => r.table_name));
  });

  it("has every table column with the right type, nullability and Insert optionality", () => {
    for (const [table, shape] of Object.entries(ts_.tables)) {
      const parts = literalMembers(shape);
      const cols = columns.filter((c) => c.table_name === table);
      const byName = (members: Member[]) => Object.fromEntries(members.map((m) => [m.name, m]));
      const row = byName(fields(parts.Row!));
      const insert = byName(fields(parts.Insert!));
      const update = byName(fields(parts.Update!));
      for (const part of [row, insert, update]) {
        expect(Object.keys(part).sort(), table).toEqual(cols.map((c) => c.column_name).sort());
      }
      for (const col of cols) {
        const where = `${table}.${col.column_name}`;
        const nullable = col.is_nullable === "YES";
        const expected = tsType(col, nullable);
        expect(row[col.column_name]?.type, where).toBe(expected);
        expect(row[col.column_name]?.optional, where).toBe(false);
        expect(insert[col.column_name]?.type, `${where} (Insert)`).toBe(expected);
        expect(insert[col.column_name]?.optional, `${where} (Insert optional)`).toBe(
          nullable || col.column_default !== null,
        );
        expect(update[col.column_name]?.type, `${where} (Update)`).toBe(expected);
        expect(update[col.column_name]?.optional, `${where} (Update optional)`).toBe(true);
      }
    }
  });

  it("types employers_public like the employers columns it selects", () => {
    const view = fields(literalMembers(ts_.views.employers_public!).Row!);
    const viewCols = columns.filter((c) => c.table_name === "employers_public").map((c) => c.column_name);
    expect(view.map((m) => m.name).sort()).toEqual([...viewCols].sort());
    for (const m of view) {
      const base = columns.find((c) => c.table_name === "employers" && c.column_name === m.name);
      if (!base) throw new Error(`employers.${m.name} missing`);
      expect(m.type, m.name).toBe(tsType(base, base.is_nullable === "YES"));
    }
  });

  it("lists every foreign key as a relationship", async () => {
    const { rows } = await db.query<{ table_name: string; constraint_name: string; ref_table: string }>(`
      select cl.relname as table_name, con.conname as constraint_name, ref.relname as ref_table
      from pg_constraint con
      join pg_class cl on cl.oid = con.conrelid
      join pg_namespace n on n.oid = cl.relnamespace
      join pg_class ref on ref.oid = con.confrelid
      join pg_namespace rn on rn.oid = ref.relnamespace
      where con.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public'`);
    for (const [table, shape] of Object.entries(ts_.tables)) {
      const rel = memberNode(shape, "Relationships");
      const text = rel?.getText(source) ?? "";
      const declared = [...text.matchAll(/foreignKeyName: "([^"]+)";[\s\S]*?referencedRelation: "([^"]+)"/g)]
        .filter((m) => m[2] !== "employers_public")
        .map((m) => `${m[1]}->${m[2]}`)
        .sort();
      const actual = rows
        .filter((r) => r.table_name === table)
        .map((r) => `${r.constraint_name}->${r.ref_table}`)
        .sort();
      expect(declared, table).toEqual(actual);
    }
  });

  it("has every enum with its values in database order", async () => {
    const { rows } = await db.query<{ typname: string; labels: string[] }>(`
      select t.typname, array_agg(e.enumlabel order by e.enumsortorder) as labels
      from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' group by t.typname order by t.typname`);
    const declared: Record<string, string[]> = {};
    for (const m of ts_.enums.members.filter(ts.isPropertySignature)) {
      const type = m.type;
      const values: string[] = [];
      const collect = (node: ts.TypeNode) => {
        if (ts.isUnionTypeNode(node)) node.types.forEach(collect);
        else if (ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)) values.push(node.literal.text);
      };
      if (type) collect(type);
      declared[propName(m.name)] = values;
    }
    const actual = Object.fromEntries(rows.map((r) => [r.typname, r.labels]));
    expect(declared).toEqual(actual);
    expect(Constants.public.Enums).toEqual(actual);
  });

  it("has every callable function with its argument names and optionality", async () => {
    const { rows } = await db.query<{ proname: string; args: string[] | null; ndefaults: number }>(`
      select p.proname,
             (select array_agg(a.name order by a.ord)
                from unnest(p.proargnames, p.proargmodes) with ordinality as a(name, mode, ord)
               where a.mode is null or a.mode in ('i', 'b')) as args,
             p.pronargdefaults as ndefaults,
             p.pronargs as nargs
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
      order by p.proname`);
    const declared = Object.fromEntries(
      ts_.functions.members.filter(ts.isPropertySignature).map((m) => [propName(m.name), m.type]),
    );
    expect(Object.keys(declared).sort()).toEqual(rows.map((r) => r.proname));
    for (const fn of rows) {
      const node = declared[fn.proname];
      if (!node || !ts.isTypeLiteralNode(node)) throw new Error(`${fn.proname} is not a type literal`);
      const argsNode = memberNode(node, "Args");
      const args = fn.args ?? [];
      if (args.length === 0) {
        expect(argsNode?.getText(source), fn.proname).toBe("never");
        continue;
      }
      if (!argsNode || !ts.isTypeLiteralNode(argsNode)) throw new Error(`${fn.proname} Args is not a type literal`);
      const declaredArgs = fields(argsNode);
      expect(declaredArgs.map((a) => a.name).sort(), fn.proname).toEqual([...args].sort());
      const optional = new Set(args.slice(args.length - fn.ndefaults));
      for (const a of declaredArgs) expect(a.optional, `${fn.proname}(${a.name})`).toBe(optional.has(a.name));
    }
  });

  it("types search_employers rows as the employers_public columns plus rank", async () => {
    const { rows } = await db.query<{ name: string }>(`
      select a.name from pg_proc p,
        unnest(p.proargnames, p.proargmodes) with ordinality as a(name, mode, ord)
      where p.proname = 'search_employers' and a.mode = 't' order by a.ord`);
    const fn = memberNode(ts_.functions, "search_employers");
    if (!fn || !ts.isTypeLiteralNode(fn)) throw new Error("search_employers missing");
    const returns = memberNode(fn, "Returns");
    if (!returns || !ts.isArrayTypeNode(returns) || !ts.isTypeLiteralNode(returns.elementType)) {
      throw new Error("search_employers Returns must be an array of a type literal");
    }
    const declared = fields(returns.elementType);
    expect(declared.map((m) => m.name).sort()).toEqual(rows.map((r) => r.name).sort());
    const view = Object.fromEntries(fields(literalMembers(ts_.views.employers_public!).Row!).map((m) => [m.name, m.type]));
    for (const m of declared) expect(m.type, m.name).toBe(m.name === "rank" ? "number" : view[m.name]);
  });
});

describe("supabase-js infers types from Database", () => {
  const client = createClient<Database>("http://127.0.0.1:54321", "test-anon-key", {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  it("types table and view selects, joins through foreign keys, and RPCs", () => {
    const view = client.from("employers_public").select("slug, region, industries(slug, name)");
    type ViewRow = NonNullable<Awaited<typeof view>["data"]>[number];
    expectTypeOf<ViewRow["slug"]>().toEqualTypeOf<string>();
    expectTypeOf<ViewRow["region"]>().toEqualTypeOf<Region[]>();
    expectTypeOf<ViewRow["industries"]>().toEqualTypeOf<{ slug: string; name: string } | null>();

    const _steps = client.from("pathway_steps").select("position, institutions(name)");
    type StepRow = NonNullable<Awaited<typeof _steps>["data"]>[number];
    expectTypeOf<StepRow["position"]>().toEqualTypeOf<number>();

    const _search = client.rpc("search_employers", { q: "haas", filters: { region: "west" } });
    type SearchRow = NonNullable<Awaited<typeof _search>["data"]>[number];
    expectTypeOf<SearchRow>().toEqualTypeOf<EmployerSearchHit>();
    expectTypeOf<SearchRow["rank"]>().toEqualTypeOf<number>();

    const _session = client.rpc("get_quiz_session", { p_id: "00000000-0000-4000-8000-000000000000" });
    type SessionRow = NonNullable<Awaited<typeof _session>["data"]>;
    expectTypeOf<SessionRow>().toMatchTypeOf<{ id: string; result_slugs: string[] }[]>();

    // The builders above are lazy; nothing was sent.
    expect(typeof view.then).toBe("function");
  });
});
