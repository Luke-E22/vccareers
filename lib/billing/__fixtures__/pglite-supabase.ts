/**
 * Test-only: a small supabase-js lookalike over PGlite, so the real BillingStore and stats code in
 * lib/data/memberships.ts (supabase-js query chains) runs against the real migrations.
 *
 * Covers only what that code uses: from().select/insert/upsert/update/delete with eq, neq, lt, lte,
 * gt, gte, like, in, is, not(is null), order, limit, single, maybeSingle, count/head; rpc() for
 * scalar and set-returning functions; auth.admin.generateLink/createUser/getUserById against the bootstrap's
 * auth.users. Each request runs in its own transaction as the chosen role with PostgREST-style JWT
 * claims, like a request through the Supabase API. Timestamps come back as ISO strings with
 * microseconds, as PostgREST returns them.
 */
import { randomUUID } from "node:crypto";
import type { PGlite, Transaction } from "@electric-sql/pglite";

export type EmulatedRole = { role: "service_role" } | { role: "anon" } | { role: "authenticated"; userId: string };

type Row = Record<string, unknown>;
type PgError = { message: string; code?: string };
type Result = { data: unknown; error: PgError | null; count: number | null; status: number };

const IDENT = /^[a-z_][a-z0-9_]*$/;

function ident(name: string): string {
  const trimmed = name.trim();
  if (!IDENT.test(trimmed)) throw new Error(`pglite-supabase: unsupported identifier "${name}"`);
  return trimmed;
}

function columnList(columns: string): string {
  const trimmed = columns.trim();
  if (trimmed === "*" || trimmed === "") return "*";
  return trimmed.split(",").map(ident).join(", ");
}

const TIMESTAMPTZ = 1184;
const TIMESTAMP = 1114;
const DATE = 1082;

const parsers = {
  [TIMESTAMPTZ]: (v: string) => v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"),
  [TIMESTAMP]: (v: string) => v.replace(" ", "T"),
  [DATE]: (v: string) => v,
};

async function run<T>(db: PGlite, who: EmulatedRole, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = who.role === "authenticated" ? { sub: who.userId, role: "authenticated" } : { role: who.role };
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec("set local timezone = 'UTC'");
    await tx.exec(`set local role ${who.role}`);
    return fn(tx);
  });
}

type Filter = { col: string; op: "=" | "<>" | "<" | "<=" | ">" | ">=" | "like" | "in" | "is" | "is not"; value: unknown };

class QueryBuilder implements PromiseLike<Result> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private columns = "*";
  private returning: string | null = null;
  private countMode = false;
  private head = false;
  private rows: Row[] = [];
  private patch: Row = {};
  private onConflict: string | null = null;
  private ignoreDuplicates = false;
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private limitN: number | null = null;
  private singleMode: "single" | "maybe" | null = null;

  constructor(
    private readonly db: PGlite,
    private readonly who: EmulatedRole,
    private readonly table: string,
  ) {
    ident(table);
  }

  select(columns = "*", options?: { count?: "exact"; head?: boolean }) {
    if (this.op === "select") {
      this.columns = columns;
      this.countMode = options?.count === "exact";
      this.head = Boolean(options?.head);
    } else {
      this.returning = columns;
    }
    return this;
  }

  insert(values: Row | Row[]) {
    this.op = "insert";
    this.rows = Array.isArray(values) ? values : [values];
    return this;
  }

  upsert(values: Row | Row[], options?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.rows = Array.isArray(values) ? values : [values];
    this.onConflict = options?.onConflict ?? "id";
    this.ignoreDuplicates = Boolean(options?.ignoreDuplicates);
    return this;
  }

  update(values: Row) {
    this.op = "update";
    this.patch = values;
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  private where(col: string, op: Filter["op"], value: unknown) {
    this.filters.push({ col: ident(col), op, value });
    return this;
  }

  eq(col: string, value: unknown) {
    return this.where(col, "=", value);
  }
  neq(col: string, value: unknown) {
    return this.where(col, "<>", value);
  }
  lt(col: string, value: unknown) {
    return this.where(col, "<", value);
  }
  lte(col: string, value: unknown) {
    return this.where(col, "<=", value);
  }
  gt(col: string, value: unknown) {
    return this.where(col, ">", value);
  }
  gte(col: string, value: unknown) {
    return this.where(col, ">=", value);
  }
  like(col: string, value: string) {
    return this.where(col, "like", value);
  }
  in(col: string, values: readonly unknown[]) {
    return this.where(col, "in", [...values]);
  }
  is(col: string, value: null | boolean) {
    return this.where(col, "is", value);
  }
  not(col: string, op: string, value: unknown) {
    if (op !== "is" || value !== null) throw new Error("pglite-supabase: only not(col, 'is', null) is supported");
    return this.where(col, "is not", null);
  }

  order(col: string, options?: { ascending?: boolean }) {
    this.orders.push({ col: ident(col), asc: options?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitN = n;
    return this;
  }

  single() {
    this.singleMode = "single";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }

  private build(): { sql: string; params: unknown[] } {
    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const whereSql = () => {
      if (this.filters.length === 0) return "";
      const parts = this.filters.map((f) => {
        if (f.op === "in") return `${f.col}::text = any(${p((f.value as unknown[]).map(String))}::text[])`;
        if (f.op === "is") return f.value === null ? `${f.col} is null` : `${f.col} is ${f.value ? "true" : "false"}`;
        if (f.op === "is not") return `${f.col} is not null`;
        return `${f.col} ${f.op} ${p(f.value)}`;
      });
      return ` where ${parts.join(" and ")}`;
    };
    const table = `public.${this.table}`;
    const returning = this.returning !== null ? ` returning ${columnList(this.returning)}` : "";

    switch (this.op) {
      case "select": {
        const cols = this.head ? "count(*)::int as count" : this.countMode ? `${columnList(this.columns)}, count(*) over ()::int as __count` : columnList(this.columns);
        const order = this.orders.length ? ` order by ${this.orders.map((o) => `${o.col} ${o.asc ? "asc" : "desc"}`).join(", ")}` : "";
        const limit = this.limitN !== null ? ` limit ${Math.floor(this.limitN)}` : "";
        return { sql: `select ${cols} from ${table}${whereSql()}${this.head ? "" : order + limit}`, params };
      }
      case "insert":
      case "upsert": {
        const keys = [...new Set(this.rows.flatMap((r) => Object.keys(r)))].map(ident);
        const values = this.rows.map((r) => `(${keys.map((k) => (k in r ? p(r[k] ?? null) : "default")).join(", ")})`).join(", ");
        let conflict = "";
        if (this.op === "upsert") {
          const target = (this.onConflict ?? "id").split(",").map(ident).join(", ");
          const targetSet = new Set(target.split(", "));
          const updates = keys.filter((k) => !targetSet.has(k)).map((k) => `${k} = excluded.${k}`);
          conflict = this.ignoreDuplicates || updates.length === 0 ? ` on conflict (${target}) do nothing` : ` on conflict (${target}) do update set ${updates.join(", ")}`;
        }
        return { sql: `insert into ${table} (${keys.join(", ")}) values ${values}${conflict}${returning}`, params };
      }
      case "update": {
        const sets = Object.entries(this.patch).map(([k, v]) => `${ident(k)} = ${p(v ?? null)}`);
        if (sets.length === 0) throw new Error("pglite-supabase: empty update");
        return { sql: `update ${table} set ${sets.join(", ")}${whereSql()}${returning}`, params };
      }
      case "delete":
        return { sql: `delete from ${table}${whereSql()}${returning}`, params };
    }
  }

  private async execute(): Promise<Result> {
    try {
      const { sql, params } = this.build();
      const rows = await run(this.db, this.who, async (tx) => (await tx.query<Row>(sql, params, { parsers })).rows);
      if (this.op === "select" && this.head) {
        return { data: null, error: null, count: Number(rows[0]?.count ?? 0), status: 200 };
      }
      let count: number | null = null;
      if (this.op === "select" && this.countMode) {
        count = rows.length ? Number(rows[0]!.__count) : 0;
        rows.forEach((r) => delete r.__count);
      }
      const hasData = this.op === "select" || this.returning !== null;
      if (!hasData) return { data: null, error: null, count, status: 204 };
      if (this.singleMode) {
        if (rows.length === 1) return { data: rows[0], error: null, count, status: 200 };
        if (rows.length === 0 && this.singleMode === "maybe") return { data: null, error: null, count, status: 200 };
        return {
          data: null,
          error: { message: `JSON object requested, ${rows.length} rows returned`, code: "PGRST116" },
          count,
          status: 406,
        };
      }
      return { data: rows, error: null, count, status: 200 };
    } catch (err) {
      const e = err as { message?: string; code?: string };
      return { data: null, error: { message: e.message ?? String(err), code: e.code }, count: null, status: 400 };
    }
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export interface EmulatedSupabase {
  from(table: string): QueryBuilder;
  rpc(fn: string, args?: Row): Promise<{ data: unknown; error: PgError | null }>;
  auth: {
    admin: {
      generateLink(input: { type: string; email: string }): Promise<{ data: { user: { id: string; email: string } | null; properties: { hashed_token: string } | null }; error: PgError | null }>;
      createUser(input: { email: string; email_confirm?: boolean }): Promise<{ data: { user: { id: string; email: string } | null }; error: PgError | null }>;
      getUserById(id: string): Promise<{ data: { user: { id: string; email: string } | null }; error: PgError | null }>;
    };
  };
  /** Every generateLink call, newest last (to check the emailed token). */
  linksIssued: { email: string; hashedToken: string; userId: string }[];
}

/** A supabase-js lookalike over PGlite, running as `who` (service role by default). */
export function emulateSupabase(db: PGlite, who: EmulatedRole = { role: "service_role" }): EmulatedSupabase {
  const linksIssued: EmulatedSupabase["linksIssued"] = [];

  async function findUser(email: string) {
    const { rows } = await db.query<{ id: string; email: string }>("select id, email from auth.users where lower(email) = lower($1)", [email]);
    return rows[0] ?? null;
  }

  async function createUser(email: string) {
    const { rows } = await db.query<{ id: string; email: string }>("insert into auth.users (email) values (lower($1)) returning id, email", [email]);
    return rows[0]!;
  }

  return {
    from: (table) => new QueryBuilder(db, who, table),
    async rpc(fn, args = {}) {
      try {
        const entries = Object.entries(args);
        const named = entries.map(([k], i) => `${ident(k)} => $${i + 1}`).join(", ");
        const values = entries.map(([, v]) => v);
        // PostgREST answers a set-returning function (returns table / setof) with an array of rows,
        // and a scalar function with its value.
        const { rows: meta } = await db.query<{ retset: boolean }>(
          "select bool_or(p.proretset) as retset from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1",
          [ident(fn)],
        );
        if (meta[0]?.retset) {
          const rows = await run(db, who, async (tx) => (await tx.query<Row>(`select * from public.${ident(fn)}(${named})`, values, { parsers })).rows);
          return { data: rows, error: null };
        }
        const rows = await run(db, who, async (tx) => (await tx.query<Row>(`select public.${ident(fn)}(${named}) as result`, values, { parsers })).rows);
        return { data: rows[0]?.result ?? null, error: null };
      } catch (err) {
        const e = err as { message?: string; code?: string };
        return { data: null, error: { message: e.message ?? String(err), code: e.code } };
      }
    },
    auth: {
      admin: {
        async generateLink({ email }) {
          if (who.role !== "service_role") return { data: { user: null, properties: null }, error: { message: "not allowed" } };
          const user = (await findUser(email)) ?? (await createUser(email));
          const hashedToken = `test-hashed-${randomUUID()}`;
          linksIssued.push({ email: user.email, hashedToken, userId: user.id });
          return { data: { user, properties: { hashed_token: hashedToken } }, error: null };
        },
        async createUser({ email }) {
          if (await findUser(email)) return { data: { user: null }, error: { message: "A user with this email address has already been registered" } };
          return { data: { user: await createUser(email) }, error: null };
        },
        async getUserById(id) {
          const { rows } = await db.query<{ id: string; email: string }>("select id, email from auth.users where id = $1", [id]);
          return rows[0] ? { data: { user: rows[0] }, error: null } : { data: { user: null }, error: { message: "User not found" } };
        },
      },
    },
    linksIssued,
  };
}
