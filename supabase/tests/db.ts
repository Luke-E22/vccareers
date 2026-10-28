/**
 * PGlite harness for the Supabase migrations. Each call to createTestDb() makes a fresh in-memory
 * Postgres, applies supabase/tests/bootstrap.sql (Supabase roles, auth, storage stubs) and then
 * every file in supabase/migrations in name order, the way the Supabase CLI does.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

export const SUPABASE_DIR = fileURLToPath(new URL("..", import.meta.url));
export const MIGRATIONS_DIR = path.join(SUPABASE_DIR, "migrations");
export const REPO_ROOT = path.resolve(SUPABASE_DIR, "..");

/** Supabase CLI naming: <14-digit timestamp>_<name>.sql */
const MIGRATION_NAME = /^\d{14}_[a-z0-9_]+\.sql$/;

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export function isMigrationName(file: string): boolean {
  return MIGRATION_NAME.test(file);
}

const STORAGE_MARKER = "-- storage ---";

/**
 * Fresh database with the bootstrap and every migration applied. `storage: false` leaves out the
 * storage stub, to check that the storage migration is a no-op where Storage does not exist.
 */
export async function createTestDb(options: { storage?: boolean } = {}): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  let bootstrap = readFileSync(path.join(SUPABASE_DIR, "tests", "bootstrap.sql"), "utf8");
  if (options.storage === false) {
    const cut = bootstrap.indexOf(STORAGE_MARKER);
    if (cut < 0) throw new Error("storage section not found in bootstrap.sql");
    bootstrap = bootstrap.slice(0, cut);
  }
  await db.exec(bootstrap);
  for (const file of migrationFiles()) {
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    try {
      await db.exec(`begin;\n${sql}\ncommit;`);
    } catch (error) {
      await db.exec("rollback;").catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
  return db;
}

export type Role = "anon" | "authenticated" | "service_role";

/**
 * Runs fn inside a transaction as the given role with PostgREST-style JWT claims, so RLS, column
 * grants and auth.uid() behave as they do behind the Supabase API. The transaction commits when
 * fn resolves and rolls back when it throws.
 */
export async function asRole<T>(
  db: PGlite,
  role: Role,
  claims: Record<string, unknown>,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}

export function asAnon<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return asRole(db, "anon", { role: "anon" }, fn);
}

export function asUser<T>(db: PGlite, userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return asRole(db, "authenticated", { sub: userId, role: "authenticated" }, fn);
}

export function asService<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return asRole(db, "service_role", { role: "service_role" }, fn);
}

/** Rows of a query run as the given role. */
export async function rowsAs<T>(
  db: PGlite,
  who: { role: "anon" } | { role: "authenticated"; userId: string } | { role: "service_role" },
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const run = (tx: Transaction) => tx.query<T>(sql, params).then((r) => r.rows);
  if (who.role === "anon") return asAnon(db, run);
  if (who.role === "service_role") return asService(db, run);
  return asUser(db, who.userId, run);
}
