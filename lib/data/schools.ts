import "server-only";

import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { hasSupabase } from "@/lib/env";
import { normalizeSchoolCode } from "@/lib/quiz/school-code";
import { publicDb } from "./supabase";

/**
 * School codes for quiz attribution (SPEC 7 `school_codes`, 9.5). Only active codes resolve, and
 * only the public columns are read (never the contact name or email).
 *
 * With Supabase: an anon select on school_codes (RLS shows active rows only). Seed mode:
 * data/school-codes.json when it exists. It does not exist yet, so there are no codes and every
 * code resolves to null. Schools are added by an admin; this module never invents one.
 */
export interface ActiveSchool {
  code: string;
  schoolName: string;
  district: string | null;
}

export const SEED_SCHOOL_CODES_FILE = "school-codes.json";

const seedRowSchema = z.object({
  code: z.string(),
  school_name: z.string().trim().min(1),
  district: z.string().nullable().optional(),
  active: z.boolean(),
});

export type SchoolCodeRow = z.infer<typeof seedRowSchema>;

/**
 * Reads data/school-codes.json (an array of { code, school_name, district, active }). A missing
 * file means no codes. Rows that fail validation, or whose code is not a slug, are left out and
 * logged.
 */
export function readSeedSchoolCodes(dataDir: string = path.join(process.cwd(), "data")): SchoolCodeRow[] {
  const file = path.join(dataDir, SEED_SCHOOL_CODES_FILE);
  if (!fs.existsSync(file)) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    console.warn(`[lib/data] ${SEED_SCHOOL_CODES_FILE} is not valid JSON; no school codes`, err);
    return [];
  }
  if (!Array.isArray(raw)) {
    console.warn(`[lib/data] ${SEED_SCHOOL_CODES_FILE} must be an array; no school codes`);
    return [];
  }
  const rows: SchoolCodeRow[] = [];
  raw.forEach((item, index) => {
    const parsed = seedRowSchema.safeParse(item);
    if (!parsed.success || normalizeSchoolCode(parsed.data.code) !== parsed.data.code) {
      console.warn(`[lib/data] ${SEED_SCHOOL_CODES_FILE} row ${index} is invalid and is left out`);
      return;
    }
    rows.push(parsed.data);
  });
  return rows;
}

/** The active school for a normalized code among seed rows, or null. */
export function findActiveSchool(rows: readonly SchoolCodeRow[], code: string): ActiveSchool | null {
  const row = rows.find((r) => r.code === code && r.active);
  return row ? { code: row.code, schoolName: row.school_name, district: row.district ?? null } : null;
}

/**
 * The active school a code names, or null for an unknown, inactive or malformed code. Lookup
 * errors are logged and return null: attribution must never block the quiz.
 */
export async function getActiveSchool(raw: string | null | undefined): Promise<ActiveSchool | null> {
  const code = normalizeSchoolCode(raw);
  if (!code) return null;
  if (!hasSupabase) return findActiveSchool(readSeedSchoolCodes(), code);
  try {
    const { data, error } = await publicDb()
      .from("school_codes")
      .select("code, school_name, district, active")
      .eq("code", code)
      .eq("active", true)
      .maybeSingle();
    if (error) {
      console.error(`[lib/data] getActiveSchool: ${error.message}`);
      return null;
    }
    if (!data || !data.active) return null;
    return { code: data.code, schoolName: data.school_name, district: data.district };
  } catch (err) {
    console.error("[lib/data] getActiveSchool failed", err);
    return null;
  }
}
