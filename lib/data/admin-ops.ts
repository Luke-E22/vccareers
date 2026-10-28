import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizeSchoolCode, SCHOOL_CODE_MAX_LENGTH } from "@/lib/quiz/school-code";
import { getGovSeedCatalog } from "./gov-store";
import type { GovCatalog } from "./gov-queries";
import { countyDateKey, REPORT_HIDE_THRESHOLD } from "./news";
import { readSeedSchoolCodes } from "./schools";

/**
 * The operations side of admin (SPEC 10.5): news moderation, quiz stats, school codes, inquiries
 * and the public careers review. Every read and write here uses the service role, so call these
 * only from admin pages and Server Actions after requireAdmin / getAdminUser has verified the
 * caller. `db` is null in seed mode (no Supabase): reads then return seed data or empty lists,
 * and writes refuse.
 *
 * The client is untyped on purpose: this phase adds tables and columns (quiz_starts_daily,
 * handled_at, admin_audit) that lib/data/database.types.ts does not list yet, so each query's row
 * shape is declared here and checked by supabase/tests/admin-ops.test.ts against the migrations.
 *
 * Quiz stats are aggregates only. Nothing here reads or returns anything per student.
 */
export type OpsDb = SupabaseClient;

/** Why a write did not happen. The admin pages turn each into a fixed sentence (never echo text from a URL). */
export type OpsErrorCode = "no_database" | "not_found" | "conflict" | "failed" | "taken" | "invalid";

export type OpsWrite = { ok: true } | { ok: false; code: OpsErrorCode; error: string; field?: string };

/** What a write returns in seed mode (no database). The admin pages show it as a note. */
export const NO_DATABASE_ERROR = "No database is connected, so nothing can be saved here. Connect Supabase to make changes.";
const WRITE_FAILED = "That did not save. Try again in a minute.";

function fail(code: OpsErrorCode, error: string, field?: string): Extract<OpsWrite, { ok: false }> {
  return field ? { ok: false, code, error, field } : { ok: false, code, error };
}

function logDb(where: string, error: { message: string; code?: string }): void {
  console.error(`[lib/data/admin-ops] ${where}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// ---------------------------------------------------------------------------------------------
// Writes: one admin_* function each (supabase/migrations/20261028003200_admin_ops.sql), which
// makes the change and its admin_audit row in one transaction.
// ---------------------------------------------------------------------------------------------

/** The signed-in admin making a write (adminForWrite). Its email goes into admin_audit. */
export interface AdminActor {
  email: string;
}

/** Maps the admin_* functions' error codes to an OpsWrite failure. */
export function rpcFailure(where: string, error: { message: string; code?: string }, notFound: string, conflict: string): Extract<OpsWrite, { ok: false }> {
  switch (error.code) {
    case "P0002":
      return fail("not_found", notFound);
    case "55000":
      return fail("conflict", conflict);
    case "22023":
      return fail("invalid", "That action does not apply to this item.");
    default:
      logDb(where, error);
      return fail("failed", WRITE_FAILED);
  }
}

// ---------------------------------------------------------------------------------------------
// Dates (Ventura County days)
// ---------------------------------------------------------------------------------------------

/** YYYY-MM-DD plus n days (n may be negative). Pure calendar arithmetic, no time zone. */
export function addDays(dateKey: string, n: number): string {
  const d = new Date(`${dateKey}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The first county day of the month `monthsBack` months before the month of `dateKey`. */
export function monthStart(dateKey: string, monthsBack = 0): string {
  const d = new Date(`${dateKey.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - monthsBack);
  return d.toISOString().slice(0, 10);
}

function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

// ---------------------------------------------------------------------------------------------
// Quiz stats (aggregates only)
// ---------------------------------------------------------------------------------------------

export const STATS_RANGES = [30, 90] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export function parseStatsRange(raw: unknown): StatsRange {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "90" || value === 90 ? 90 : 30;
}

/** The county days a range covers: the last `range` days, today included. */
export function rangeDates(range: StatsRange, now: Date = new Date()): { from: string; to: string } {
  const to = countyDateKey(now);
  return { from: addDays(to, -(range - 1)), to };
}

export interface DailyRow {
  day: string;
  sessions: number;
  starts: number;
}

export interface DailyPoint {
  date: string;
  sessions: number;
  starts: number;
}

/** One point per day from `from` to `to` (inclusive), zero where the database had no row. */
export function fillDailySeries(rows: readonly DailyRow[], from: string, to: string): DailyPoint[] {
  const byDay = new Map<string, DailyRow>();
  for (const r of rows) {
    const key = dateOnly(r.day);
    const prev = byDay.get(key);
    byDay.set(key, {
      day: key,
      sessions: (prev?.sessions ?? 0) + Number(r.sessions ?? 0),
      starts: (prev?.starts ?? 0) + Number(r.starts ?? 0),
    });
  }
  const out: DailyPoint[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = byDay.get(d);
    out.push({ date: d, sessions: r?.sessions ?? 0, starts: r?.starts ?? 0 });
    if (out.length > 400) break;
  }
  return out;
}

/** Completed sessions divided by starts, or null when no start was counted. Not capped at 1. */
export function completionRate(sessions: number, starts: number): number | null {
  if (!Number.isFinite(starts) || starts <= 0) return null;
  return sessions / starts;
}

/** "72%" (whole percent), or null. */
export function formatRate(rate: number | null): string | null {
  if (rate === null || !Number.isFinite(rate)) return null;
  return `${Math.round(rate * 100)}%`;
}

export interface QuizStatsSummary {
  /** Saved (completed) sessions in the range. */
  sessions: number;
  /** Quiz starts counted in the range. */
  starts: number;
  /**
   * Sessions / starts from the first day in the range with a counted start (starts were not
   * counted before /api/quiz/start existed, so earlier sessions would inflate the rate). Null with
   * no starts.
   */
  completionRate: number | null;
  /** The first day in the range with a counted start, or null. */
  startsCountedFrom: string | null;
}

export function summarizeDaily(points: readonly DailyPoint[]): QuizStatsSummary {
  const sessions = points.reduce((n, p) => n + p.sessions, 0);
  const starts = points.reduce((n, p) => n + p.starts, 0);
  const firstStart = points.findIndex((p) => p.starts > 0);
  if (firstStart < 0) return { sessions, starts, completionRate: null, startsCountedFrom: null };
  const counted = points.slice(firstStart);
  const countedSessions = counted.reduce((n, p) => n + p.sessions, 0);
  const countedStarts = counted.reduce((n, p) => n + p.starts, 0);
  return { sessions, starts, completionRate: completionRate(countedSessions, countedStarts), startsCountedFrom: points[firstStart]!.date };
}

export interface CareerTypeCountRow {
  career_type_slug: string;
  top_match: number;
  in_top_three: number;
}

export interface CareerTypeCount {
  slug: string;
  /** The career type's title, or null when the slug is no longer a published career type. */
  title: string | null;
  topMatch: number;
  inTopThree: number;
}

/** Most often in the top three first, then most often the top match, then slug. */
export function rankCareerTypes(rows: readonly CareerTypeCountRow[], titles: ReadonlyMap<string, string>, limit = 15): CareerTypeCount[] {
  return rows
    .map((r) => ({ slug: r.career_type_slug, title: titles.get(r.career_type_slug) ?? null, topMatch: Number(r.top_match), inTopThree: Number(r.in_top_three) }))
    .filter((r) => r.inTopThree > 0)
    .sort((a, b) => b.inTopThree - a.inTopThree || b.topMatch - a.topMatch || a.slug.localeCompare(b.slug))
    .slice(0, limit);
}

export interface SchoolCareerTypeDbRow extends CareerTypeCountRow {
  school_code: string;
}

export interface DistrictCareerTypeDbRow extends CareerTypeCountRow {
  district: string | null;
}

/** The career types that came up most for one campus or one district (SPEC 12 campus totals). */
export interface CareerTypeGroup {
  /** The school code, or the district (null: codes with no district set). */
  key: string | null;
  /** The school name from school_codes (null for a code no longer on file), or the district. */
  name: string | null;
  /** Saved sessions behind these counts: the sum of top matches (each session has one). */
  sessions: number;
  careerTypes: CareerTypeCount[];
}

/** Groups per-campus or per-district rows, each group ranked like rankCareerTypes, top `limit`. */
export function groupCareerTypes<R extends CareerTypeCountRow>(
  rows: readonly R[],
  keyOf: (row: R) => string | null,
  nameOf: (key: string | null) => string | null,
  titles: ReadonlyMap<string, string>,
  limit = 5,
): CareerTypeGroup[] {
  const groups = new Map<string | null, R[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      key,
      name: nameOf(key),
      sessions: list.reduce((sum, r) => sum + Number(r.top_match), 0),
      careerTypes: rankCareerTypes(list, titles, limit),
    }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === b.key ? 0 : a.key === null ? 1 : -1;
      return (a.name ?? a.key).localeCompare(b.name ?? b.key);
    });
}

export interface SchoolMonthDbRow {
  school_code: string;
  month: string;
  sessions: number;
  starts: number;
}

export interface SchoolMonth {
  code: string;
  /** The school's name from school_codes, or null for a code that no longer exists. */
  schoolName: string | null;
  month: string;
  sessions: number;
  starts: number;
  completionRate: number | null;
}

/** Newest month first, then school name (or code). */
export function shapeSchoolMonths(rows: readonly SchoolMonthDbRow[], schools: ReadonlyMap<string, string>): SchoolMonth[] {
  return rows
    .map((r) => {
      const sessions = Number(r.sessions);
      const starts = Number(r.starts);
      return { code: r.school_code, schoolName: schools.get(r.school_code) ?? null, month: r.month, sessions, starts, completionRate: completionRate(sessions, starts) };
    })
    .sort((a, b) => b.month.localeCompare(a.month) || (a.schoolName ?? a.code).localeCompare(b.schoolName ?? b.code));
}

/** "October 2026" from "2026-10". */
export function formatMonth(month: string): string {
  const d = new Date(`${month}-01T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return month;
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface FeaturedAppearanceDbRow {
  employer_id: string;
  employer_slug: string;
  employer_name: string;
  appearances: number;
}

export interface FeaturedAppearance {
  slug: string;
  name: string;
  appearances: number;
  /** Share of the range's saved sessions that showed this employer, or null with no sessions. */
  share: number | null;
}

export function shapeFeaturedAppearances(rows: readonly FeaturedAppearanceDbRow[], sessions: number): FeaturedAppearance[] {
  return rows
    .map((r) => ({ slug: r.employer_slug, name: r.employer_name, appearances: Number(r.appearances), share: sessions > 0 ? Number(r.appearances) / sessions : null }))
    .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name));
}

export interface QuizStats {
  /** False in seed mode: no sessions are saved without a database. */
  available: boolean;
  range: StatsRange;
  from: string;
  to: string;
  daily: DailyPoint[];
  summary: QuizStatsSummary;
  careerTypes: CareerTypeCount[];
  /** The last 12 months, whatever the range. */
  schoolMonths: SchoolMonth[];
  /** Top career types per school code, for the range. */
  schoolCareerTypes: CareerTypeGroup[];
  /** Top career types per district (school_codes.district), for the range. */
  districtCareerTypes: CareerTypeGroup[];
  schoolMonthsFrom: string;
  featured: FeaturedAppearance[];
}

export interface QuizStatsInput {
  range: StatsRange;
  now?: Date;
  /** Career type titles by slug (getCareerTypes). */
  careerTitles: ReadonlyMap<string, string>;
}

/**
 * Quiz stats for /admin/quiz from the admin_* aggregate functions. Seed mode returns the empty
 * shape with available: false (the page shows its empty states; no number is made up).
 */
export async function getQuizStats(db: OpsDb | null, { range, now = new Date(), careerTitles }: QuizStatsInput): Promise<QuizStats> {
  const { from, to } = rangeDates(range, now);
  const schoolMonthsFrom = monthStart(to, 11);
  const empty: QuizStats = {
    available: false,
    range,
    from,
    to,
    daily: fillDailySeries([], from, to),
    summary: summarizeDaily([]),
    careerTypes: [],
    schoolMonths: [],
    schoolCareerTypes: [],
    districtCareerTypes: [],
    schoolMonthsFrom,
    featured: [],
  };
  if (!db) return empty;

  const [daily, careers, schools, schoolCareers, districtCareers, featured, codes] = await Promise.all([
    db.rpc("admin_quiz_daily", { p_from: from, p_to: to }),
    db.rpc("admin_quiz_top_career_types", { p_from: from, p_to: to }),
    db.rpc("admin_quiz_school_months", { p_from: schoolMonthsFrom, p_to: to }),
    db.rpc("admin_quiz_school_career_types", { p_from: from, p_to: to }),
    db.rpc("admin_quiz_district_career_types", { p_from: from, p_to: to }),
    db.rpc("admin_featured_appearances", { p_from: from, p_to: to }),
    db.from("school_codes").select("code, school_name"),
  ]);
  for (const [where, result] of [
    ["admin_quiz_daily", daily],
    ["admin_quiz_top_career_types", careers],
    ["admin_quiz_school_months", schools],
    ["admin_quiz_school_career_types", schoolCareers],
    ["admin_quiz_district_career_types", districtCareers],
    ["admin_featured_appearances", featured],
    ["school_codes", codes],
  ] as const) {
    if (result.error) {
      logDb(`getQuizStats ${where}`, result.error);
      return empty;
    }
  }

  const points = fillDailySeries((daily.data ?? []) as DailyRow[], from, to);
  const summary = summarizeDaily(points);
  const schoolNames = new Map(((codes.data ?? []) as { code: string; school_name: string }[]).map((r) => [r.code, r.school_name]));
  return {
    available: true,
    range,
    from,
    to,
    daily: points,
    summary,
    careerTypes: rankCareerTypes((careers.data ?? []) as CareerTypeCountRow[], careerTitles),
    schoolMonths: shapeSchoolMonths((schools.data ?? []) as SchoolMonthDbRow[], schoolNames),
    schoolCareerTypes: groupCareerTypes(
      (schoolCareers.data ?? []) as SchoolCareerTypeDbRow[],
      (r) => r.school_code,
      (code) => (code ? (schoolNames.get(code) ?? null) : null),
      careerTitles,
    ),
    districtCareerTypes: groupCareerTypes(
      (districtCareers.data ?? []) as DistrictCareerTypeDbRow[],
      (r) => r.district,
      (district) => district,
      careerTitles,
    ),
    schoolMonthsFrom,
    featured: shapeFeaturedAppearances((featured.data ?? []) as FeaturedAppearanceDbRow[], summary.sessions),
  };
}

/**
 * Counts one quiz start (POST /api/quiz/start) with the service role. `schoolCode` must already
 * be an active code (or null). Returns false when it could not be counted; never throws.
 */
export async function recordQuizStart(db: OpsDb | null, schoolCode: string | null): Promise<boolean> {
  if (!db) return false;
  try {
    const { error } = await db.rpc("record_quiz_start", { p_school_code: schoolCode });
    if (error) {
      logDb("recordQuizStart", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[lib/data/admin-ops] recordQuizStart threw", err);
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// School codes
// ---------------------------------------------------------------------------------------------

export interface AdminSchoolCode {
  /** Null for seed rows (data/school-codes.json). */
  id: string | null;
  code: string;
  schoolName: string;
  district: string | null;
  contactName: string | null;
  contactEmail: string | null;
  active: boolean;
  createdAt: string | null;
}

/** The campus link path a school hands out (SPEC 12): /s/<code>. */
export function campusPath(code: string): string {
  return `/s/${code}`;
}

/** A school code from a form field, or null when it cannot be one. */
export function normalizeCodeParam(value: unknown): string | null {
  return typeof value === "string" ? normalizeSchoolCode(value) : null;
}

interface SchoolCodeDbRow {
  id: string;
  code: string;
  school_name: string;
  district: string | null;
  contact_name: string | null;
  contact_email: string | null;
  active: boolean;
  created_at: string;
}

/** Every school code, active first, then by school name. Seed mode reads data/school-codes.json. */
export async function listSchoolCodes(db: OpsDb | null): Promise<AdminSchoolCode[]> {
  const sort = (a: AdminSchoolCode, b: AdminSchoolCode) => Number(b.active) - Number(a.active) || a.schoolName.localeCompare(b.schoolName) || a.code.localeCompare(b.code);
  if (!db) {
    return readSeedSchoolCodes()
      .map((r) => ({ id: null, code: r.code, schoolName: r.school_name, district: r.district ?? null, contactName: null, contactEmail: null, active: r.active, createdAt: null }))
      .sort(sort);
  }
  const { data, error } = await db
    .from("school_codes")
    .select("id, code, school_name, district, contact_name, contact_email, active, created_at")
    .order("school_name");
  if (error) {
    logDb("listSchoolCodes", error);
    return [];
  }
  return ((data ?? []) as SchoolCodeDbRow[])
    .map((r) => ({
      id: r.id,
      code: r.code,
      schoolName: r.school_name,
      district: r.district,
      contactName: r.contact_name,
      contactEmail: r.contact_email,
      active: r.active,
      createdAt: r.created_at,
    }))
    .sort(sort);
}

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => (v === "" ? null : v));

export const SCHOOL_CODE_FIELDS = ["code", "schoolName", "district", "contactName", "contactEmail", "active"] as const;
export type SchoolCodeField = (typeof SCHOOL_CODE_FIELDS)[number];

export const schoolCodeInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a code, such as oxnard-high.")
    .max(SCHOOL_CODE_MAX_LENGTH, `Keep the code under ${SCHOOL_CODE_MAX_LENGTH + 1} characters.`)
    .transform((v, ctx) => {
      const code = normalizeSchoolCode(v);
      if (!code) {
        ctx.addIssue({ code: "custom", message: "Use lowercase letters, numbers and single hyphens, such as oxnard-high." });
        return z.NEVER;
      }
      return code;
    }),
  schoolName: z.string().trim().min(1, "Enter the school's name.").max(120, "Keep the school name under 121 characters."),
  district: optionalText(120, "Keep the district under 121 characters."),
  contactName: optionalText(120, "Keep the name under 121 characters."),
  contactEmail: z
    .string()
    .trim()
    .max(200, "Keep the email under 201 characters.")
    .transform((v) => (v === "" ? null : v.toLowerCase()))
    .refine((v) => v === null || z.email().safeParse(v).success, "Enter an email address, such as counselor@school.org."),
  active: z.boolean(),
});

export type SchoolCodeInput = z.infer<typeof schoolCodeInputSchema>;

export type ParsedForm<T, F extends string> = { ok: true; data: T } | { ok: false; fieldErrors: Partial<Record<F, string>> };

function formString(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

/** Reads the create-code form (field names as in SCHOOL_CODE_FIELDS; active is a checkbox). */
export function parseSchoolCodeForm(formData: FormData): ParsedForm<SchoolCodeInput, SchoolCodeField> {
  const parsed = schoolCodeInputSchema.safeParse({
    code: formString(formData, "code"),
    schoolName: formString(formData, "schoolName"),
    district: formString(formData, "district"),
    contactName: formString(formData, "contactName"),
    contactEmail: formString(formData, "contactEmail"),
    active: formData.get("active") === "on" || formData.get("active") === "true",
  });
  if (parsed.success) return { ok: true, data: parsed.data };
  const fieldErrors: Partial<Record<SchoolCodeField, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && (SCHOOL_CODE_FIELDS as readonly string[]).includes(key) && !fieldErrors[key as SchoolCodeField]) {
      fieldErrors[key as SchoolCodeField] = issue.message;
    }
  }
  return { ok: false, fieldErrors };
}

export const SCHOOL_CODE_TAKEN = "That code is already in use. Choose another, such as the school name plus the city.";

/** Creates a school code with its audit row (admin_create_school_code). */
export async function createSchoolCode(db: OpsDb | null, input: SchoolCodeInput, admin: AdminActor): Promise<OpsWrite> {
  if (!db) return fail("no_database", NO_DATABASE_ERROR);
  const { error } = await db.rpc("admin_create_school_code", {
    p_code: input.code,
    p_school_name: input.schoolName,
    p_district: input.district,
    p_contact_name: input.contactName,
    p_contact_email: input.contactEmail,
    p_active: input.active,
    p_admin_email: admin.email,
  });
  if (error) {
    if (error.code === "23505") return fail("taken", SCHOOL_CODE_TAKEN, "code");
    return rpcFailure("createSchoolCode", error, "We could not find that school code.", WRITE_FAILED);
  }
  return { ok: true };
}

/**
 * Deactivates or reactivates a code (admin_set_school_code_active). A deactivated code stops
 * attributing new sessions and starts; saved sessions keep it. Already in that state: ok.
 */
export async function setSchoolCodeActive(db: OpsDb | null, code: string, active: boolean, admin: AdminActor): Promise<OpsWrite> {
  if (!db) return fail("no_database", NO_DATABASE_ERROR);
  const normalized = normalizeSchoolCode(code);
  if (!normalized) return fail("not_found", "We could not find that school code.");
  const { error } = await db.rpc("admin_set_school_code_active", { p_code: normalized, p_active: active, p_admin_email: admin.email });
  if (error) return rpcFailure("setSchoolCodeActive", error, "We could not find that school code.", WRITE_FAILED);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Inquiries
// ---------------------------------------------------------------------------------------------

export const INQUIRY_KINDS = ["school", "contact", "employer"] as const;
export type InquiryKind = (typeof INQUIRY_KINDS)[number];

export const INQUIRY_TABLES: Record<InquiryKind, "school_inquiries" | "contact_messages" | "employer_inquiries"> = {
  school: "school_inquiries",
  contact: "contact_messages",
  employer: "employer_inquiries",
};

export function isInquiryKind(value: unknown): value is InquiryKind {
  return typeof value === "string" && (INQUIRY_KINDS as readonly string[]).includes(value);
}

export interface AdminInquiry {
  id: string;
  kind: InquiryKind;
  createdAt: string;
  name: string;
  organization: string | null;
  role: string | null;
  email: string;
  message: string;
  /** contact_messages.topic when the contact form stores one; null otherwise. */
  topic: string | null;
  handledAt: string | null;
}

export const INQUIRY_LIMIT = 200;

function textOrNull(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

/** The newest inquiries of one kind (open only unless includeHandled), newest first. */
export async function listInquiries(
  db: OpsDb | null,
  kind: InquiryKind,
  { includeHandled = false, limit = INQUIRY_LIMIT }: { includeHandled?: boolean; limit?: number } = {},
): Promise<{ items: AdminInquiry[]; truncated: boolean }> {
  if (!db) return { items: [], truncated: false };
  // select * so a topic column added by the contact form is read when it exists.
  let query = db.from(INQUIRY_TABLES[kind]).select("*");
  if (!includeHandled) query = query.is("handled_at", null);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit + 1);
  if (error) {
    logDb(`listInquiries ${kind}`, error);
    return { items: [], truncated: false };
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  const items = rows.slice(0, limit).map((r) => ({
    id: String(r.id),
    kind,
    createdAt: String(r.created_at),
    name: String(r.name ?? ""),
    organization: textOrNull(r.organization),
    role: textOrNull(r.role),
    email: String(r.email ?? ""),
    message: String(r.message ?? ""),
    topic: textOrNull(r.topic),
    handledAt: textOrNull(r.handled_at),
  }));
  return { items, truncated: rows.length > limit };
}

/** Counts of open inquiries per kind (for the page's section headings). */
export async function countOpenInquiries(db: OpsDb | null): Promise<Record<InquiryKind, number>> {
  const counts: Record<InquiryKind, number> = { school: 0, contact: 0, employer: 0 };
  if (!db) return counts;
  await Promise.all(
    INQUIRY_KINDS.map(async (kind) => {
      const { count, error } = await db.from(INQUIRY_TABLES[kind]).select("id", { count: "exact", head: true }).is("handled_at", null);
      if (error) logDb(`countOpenInquiries ${kind}`, error);
      else counts[kind] = count ?? 0;
    }),
  );
  return counts;
}

/** Marks an inquiry handled (now) or open again (null), with its audit row (admin_set_inquiry_handled). */
export async function setInquiryHandled(db: OpsDb | null, kind: InquiryKind, id: string, handled: boolean, admin: AdminActor): Promise<OpsWrite> {
  if (!db) return fail("no_database", NO_DATABASE_ERROR);
  if (!isUuid(id)) return fail("not_found", "We could not find that message.");
  const { error } = await db.rpc("admin_set_inquiry_handled", { p_kind: kind, p_id: id, p_handled: handled, p_admin_email: admin.email });
  if (error) return rpcFailure("setInquiryHandled", error, "We could not find that message.", WRITE_FAILED);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// News moderation
// ---------------------------------------------------------------------------------------------

export type AdminPostStatus = "draft" | "published" | "hidden";
export const ADMIN_POST_STATUSES: readonly AdminPostStatus[] = ["published", "hidden", "draft"];

export interface AdminNewsPost {
  id: string;
  slug: string;
  title: string;
  type: string;
  status: AdminPostStatus;
  publishedAt: string | null;
  createdAt: string;
  reportedCount: number;
  employer: { id: string; slug: string; name: string } | null;
  /** Hidden by reader reports and not yet reviewed (status hidden, reports at the threshold). */
  hiddenByReports: boolean;
}

export interface AdminNewsFilters {
  status: AdminPostStatus | "all";
  /** Employer slug, or null for all employers. */
  employer: string | null;
}

export function parseNewsFilters(params: Record<string, string | string[] | undefined>): AdminNewsFilters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const status = one(params.status);
  const employer = one(params.employer)?.trim().toLowerCase();
  return {
    status: status && (ADMIN_POST_STATUSES as readonly string[]).includes(status) ? (status as AdminPostStatus) : "all",
    employer: employer && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(employer) ? employer : null,
  };
}

interface PostDbRow {
  id: string;
  slug: string;
  title: string;
  type: string;
  status: AdminPostStatus;
  published_at: string | null;
  created_at: string;
  reported_count: number;
  employer_id: string;
}

const POST_COLUMNS = "id, slug, title, type, status, published_at, created_at, reported_count, employer_id";

type EmployerRef = { id: string; slug: string; name: string };

async function employersById(db: OpsDb, ids: readonly string[]): Promise<Map<string, EmployerRef>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from("employers").select("id, slug, name").in("id", unique);
  if (error) {
    logDb("employersById", error);
    return new Map();
  }
  return new Map(((data ?? []) as EmployerRef[]).map((e) => [e.id, e]));
}

export function toAdminPost(row: PostDbRow, employer: EmployerRef | null, threshold = REPORT_HIDE_THRESHOLD): AdminNewsPost {
  const reportedCount = Number(row.reported_count ?? 0);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    type: row.type,
    status: row.status,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    reportedCount,
    employer,
    hiddenByReports: row.status === "hidden" && reportedCount >= threshold,
  };
}

async function withEmployers(db: OpsDb, rows: readonly PostDbRow[]): Promise<AdminNewsPost[]> {
  const employers = await employersById(db, rows.map((r) => r.employer_id));
  return rows.map((r) => toAdminPost(r, employers.get(r.employer_id) ?? null));
}

/**
 * The reported queue: every post with reader reports that admin has not reviewed (reported_count
 * > 0; Hide and Restore both reset it to 0, and the audit row keeps the count). Hidden by
 * reports first, then most reports, then newest.
 */
export async function getModerationQueue(db: OpsDb | null): Promise<AdminNewsPost[]> {
  if (!db) return [];
  const { data, error } = await db.from("news_posts").select(POST_COLUMNS).gt("reported_count", 0).order("reported_count", { ascending: false }).limit(200);
  if (error) {
    logDb("getModerationQueue", error);
    return [];
  }
  const posts = await withEmployers(db, (data ?? []) as PostDbRow[]);
  return posts.sort(
    (a, b) => Number(b.hiddenByReports) - Number(a.hiddenByReports) || b.reportedCount - a.reportedCount || b.createdAt.localeCompare(a.createdAt),
  );
}

export const ADMIN_POSTS_LIMIT = 100;

/** All posts (newest first) with the filters, plus the employers that have posts (for the filter). */
export async function listAdminNewsPosts(
  db: OpsDb | null,
  filters: AdminNewsFilters,
  limit = ADMIN_POSTS_LIMIT,
): Promise<{ posts: AdminNewsPost[]; employers: EmployerRef[]; truncated: boolean; unknownEmployer: boolean }> {
  if (!db) return { posts: [], employers: [], truncated: false, unknownEmployer: false };
  const owners = await db.from("news_posts").select("employer_id").limit(5000);
  if (owners.error) logDb("listAdminNewsPosts employers", owners.error);
  const employerMap = await employersById(db, ((owners.data ?? []) as { employer_id: string }[]).map((r) => r.employer_id));
  const employers = [...employerMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  let employerId: string | null = null;
  if (filters.employer) {
    employerId = employers.find((e) => e.slug === filters.employer)?.id ?? null;
    if (!employerId) return { posts: [], employers, truncated: false, unknownEmployer: true };
  }
  let query = db.from("news_posts").select(POST_COLUMNS);
  if (filters.status !== "all") query = query.eq("status", filters.status);
  if (employerId) query = query.eq("employer_id", employerId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit + 1);
  if (error) {
    logDb("listAdminNewsPosts", error);
    return { posts: [], employers, truncated: false, unknownEmployer: false };
  }
  const rows = (data ?? []) as PostDbRow[];
  return {
    posts: rows.slice(0, limit).map((r) => toAdminPost(r, employerMap.get(r.employer_id) ?? null)),
    employers,
    truncated: rows.length > limit,
    unknownEmployer: false,
  };
}

/** What admin_moderate_news_post returns: the post as it was, and whether anything changed. */
export interface ModerationOutcome {
  changed: boolean;
  fromStatus: AdminPostStatus;
  toStatus: AdminPostStatus;
  /** Reader reports before the action (the action resets them to 0). */
  reportedCount: number;
  postSlug: string;
  postTitle: string;
  employer: { id: string; slug: string; name: string };
}

export type ModerationResult = ({ ok: true } & ModerationOutcome) | Extract<OpsWrite, { ok: false }>;

const POST_NOT_FOUND = "We could not find that post. It may have been deleted.";
const POST_CHANGED = "That post changed while you were looking. Reload the page and try again.";

interface ModerationRow {
  changed: boolean;
  from_status: AdminPostStatus;
  to_status: AdminPostStatus;
  reported_count: number;
  post_slug: string;
  post_title: string;
  employer_id: string;
  employer_slug: string;
  employer_name: string;
}

/**
 * Hide or Restore (admin_moderate_news_post), with the audit row in the same transaction. Both
 * reset reported_count to 0, so the post leaves the reported queue.
 * - hide: a published post, or one reader reports hid, is (or stays) hidden.
 * - restore: a hidden post is published again (a draft again if it never was published); on a
 *   published post with reports it clears the reports.
 * Drafts are refused (they are not public).
 */
export async function moderateNewsPost(db: OpsDb | null, postId: string, action: "hide" | "restore", admin: AdminActor): Promise<ModerationResult> {
  if (!db) return fail("no_database", NO_DATABASE_ERROR);
  if (!isUuid(postId)) return fail("not_found", POST_NOT_FOUND);
  const { data, error } = await db.rpc("admin_moderate_news_post", { p_post_id: postId, p_action: action, p_admin_email: admin.email });
  if (error) return rpcFailure("moderateNewsPost", error, POST_NOT_FOUND, POST_CHANGED);
  const row = data as ModerationRow;
  return {
    ok: true,
    changed: Boolean(row.changed),
    fromStatus: row.from_status,
    toStatus: row.to_status,
    reportedCount: Number(row.reported_count),
    postSlug: row.post_slug,
    postTitle: row.post_title,
    employer: { id: row.employer_id, slug: row.employer_slug, name: row.employer_name },
  };
}

/** True when a hide took a post off the public site (or confirmed a hide by reports): tell the owner. */
export function hideNeedsOwnerEmail(outcome: ModerationOutcome, threshold = REPORT_HIDE_THRESHOLD): boolean {
  if (!outcome.changed || outcome.toStatus !== "hidden") return false;
  return outcome.fromStatus === "published" || outcome.reportedCount >= threshold;
}

/**
 * Email addresses of the employer's accepted owners (employer_users, auth.users through the
 * service role's admin API). Empty when there are none or the lookup fails.
 */
export async function employerOwnerEmails(db: OpsDb | null, employerId: string): Promise<string[]> {
  if (!db || !isUuid(employerId)) return [];
  const { data, error } = await db.from("employer_users").select("user_id").eq("employer_id", employerId).eq("role", "owner").not("accepted_at", "is", null);
  if (error) {
    logDb("employerOwnerEmails", error);
    return [];
  }
  const emails: string[] = [];
  for (const row of (data ?? []) as { user_id: string }[]) {
    try {
      const { data: user, error: userError } = await db.auth.admin.getUserById(row.user_id);
      if (userError) logDb("employerOwnerEmails getUserById", userError);
      const email = user?.user?.email?.trim().toLowerCase();
      if (email && !emails.includes(email)) emails.push(email);
    } catch (err) {
      console.error("[lib/data/admin-ops] employerOwnerEmails getUserById threw", err);
    }
  }
  return emails;
}

// ---------------------------------------------------------------------------------------------
// Public careers review (gov_ladder_edges, gov_class_career_types)
// ---------------------------------------------------------------------------------------------

export const REVIEW_VIEWS = ["edges", "links"] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];
export type ReviewDecision = "approved" | "rejected";
export const REVIEW_PAGE_SIZE = 50;

export interface ReviewClassRef {
  key: string;
  slug: string;
  title: string;
}

export interface LadderEdgeReview {
  /** Database id; null in seed mode (read-only). */
  id: string | null;
  agencySlug: string;
  agencyName: string;
  from: ReviewClassRef;
  to: ReviewClassRef;
  seriesSlug: string | null;
  basisSection: string;
  basisText: string;
  reason: string | null;
  confidence: number;
  reviewStatus: string;
  heldForReview: boolean;
  reviewNote: string | null;
}

export interface CareerLinkReview {
  id: string | null;
  agencySlug: string;
  agencyName: string;
  jobClass: ReviewClassRef;
  careerTypeSlug: string;
  careerTypeTitle: string | null;
  matchBasis: string;
  rule: string | null;
  reviewStatus: string;
}

export interface CareersReviewQuery {
  view: ReviewView;
  /** Agency slug, or null for every agency. */
  agency: string | null;
  /** 1-based. */
  page: number;
}

export interface CareersReview {
  mode: "seed" | "database";
  agencies: { slug: string; name: string }[];
  view: ReviewView;
  agency: string | null;
  page: number;
  pageCount: number;
  /** Proposed edges (all agencies or the chosen one). */
  edgeTotal: number;
  /** Unreviewed career type links. */
  linkTotal: number;
  edges: LadderEdgeReview[];
  links: CareerLinkReview[];
}

export function parseCareersReviewQuery(params: Record<string, string | string[] | undefined>): CareersReviewQuery {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const view = one(params.view) === "links" ? "links" : "edges";
  const agency = one(params.agency)?.trim().toLowerCase();
  const page = Number.parseInt(one(params.page) ?? "1", 10);
  return {
    view,
    agency: agency && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(agency) ? agency : null,
    page: Number.isFinite(page) && page >= 1 && page <= 1000 ? page : 1,
  };
}

/**
 * What a class page may call a ladder step. "official" only when an admin approved it AND its
 * basis is the official minimum qualifications. Title-pattern edges stay "inferred" even when
 * approved: approval says the step is plausible, not that the agency's rules say so.
 */
export function ladderStepLabel(edge: { basisSection: string; reviewStatus: string }): "official" | "inferred" {
  return edge.reviewStatus === "approved" && edge.basisSection === "minimum_qualifications" ? "official" : "inferred";
}

function pageSlice<T>(items: readonly T[], page: number): { slice: T[]; pageCount: number; page: number } {
  const pageCount = Math.max(1, Math.ceil(items.length / REVIEW_PAGE_SIZE));
  const p = Math.min(page, pageCount);
  return { slice: items.slice((p - 1) * REVIEW_PAGE_SIZE, p * REVIEW_PAGE_SIZE), pageCount, page: p };
}

/** Seed mode: the proposed edges and unreviewed links in data/public, read-only. */
export function seedCareersReview(cat: GovCatalog, q: CareersReviewQuery, careerTitles: ReadonlyMap<string, string>): CareersReview {
  const agencies = cat.agencies.map((a) => ({ slug: a.slug, name: a.name }));
  const agency = q.agency && cat.agencyBySlug.has(q.agency) ? q.agency : null;
  const agencyName = (slug: string) => cat.agencyBySlug.get(slug)?.name ?? slug;
  const classRef = (agencySlug: string, key: string): ReviewClassRef | null => {
    const c = cat.classByKey.get(`${agencySlug}/${key}`);
    return c ? { key: c.key, slug: c.slug, title: c.title } : null;
  };

  const edges: LadderEdgeReview[] = [];
  for (const e of cat.records.edges) {
    if (e.reviewStatus !== "proposed" || (agency && e.agencySlug !== agency)) continue;
    const from = classRef(e.agencySlug, e.fromKey);
    const to = classRef(e.agencySlug, e.toKey);
    if (!from || !to) continue;
    edges.push({
      id: null,
      agencySlug: e.agencySlug,
      agencyName: agencyName(e.agencySlug),
      from,
      to,
      seriesSlug: e.seriesSlug,
      basisSection: e.basisSection,
      basisText: e.basisText,
      reason: e.reason,
      confidence: e.confidence,
      reviewStatus: e.reviewStatus,
      heldForReview: e.heldForReview,
      reviewNote: e.reviewNote,
    });
  }
  const links: CareerLinkReview[] = [];
  for (const l of cat.records.links) {
    if (l.reviewStatus !== "unreviewed" || (agency && l.agencySlug !== agency)) continue;
    const jobClass = classRef(l.agencySlug, l.classKey);
    if (!jobClass) continue;
    links.push({
      id: null,
      agencySlug: l.agencySlug,
      agencyName: agencyName(l.agencySlug),
      jobClass,
      careerTypeSlug: l.careerTypeSlug,
      careerTypeTitle: careerTitles.get(l.careerTypeSlug) ?? null,
      matchBasis: l.matchBasis,
      rule: l.rule,
      reviewStatus: l.reviewStatus,
    });
  }
  const order = (a: { agencySlug: string }, b: { agencySlug: string }) =>
    (cat.agencyBySlug.get(a.agencySlug)?.sortOrder ?? 0) - (cat.agencyBySlug.get(b.agencySlug)?.sortOrder ?? 0);
  edges.sort((a, b) => order(a, b) || a.from.title.localeCompare(b.from.title) || a.to.title.localeCompare(b.to.title));
  links.sort((a, b) => order(a, b) || a.jobClass.title.localeCompare(b.jobClass.title) || a.careerTypeSlug.localeCompare(b.careerTypeSlug));

  const paged = q.view === "edges" ? pageSlice(edges, q.page) : pageSlice(links, q.page);
  return {
    mode: "seed",
    agencies,
    view: q.view,
    agency,
    page: paged.page,
    pageCount: paged.pageCount,
    edgeTotal: edges.length,
    linkTotal: links.length,
    edges: q.view === "edges" ? (paged.slice as LadderEdgeReview[]) : [],
    links: q.view === "links" ? (paged.slice as CareerLinkReview[]) : [],
  };
}

interface GovAgencyDbRow {
  id: string;
  slug: string;
  name: string;
}
interface GovClassDbRow {
  id: string;
  class_key: string;
  slug: string;
  title: string;
}
interface GovEdgeDbRow {
  id: string;
  agency_id: string;
  from_class_id: string;
  to_class_id: string;
  series_id: string | null;
  basis_section: string;
  basis_text: string;
  reason: string | null;
  confidence: number;
  review_status: string;
  held_for_review: boolean;
  review_note: string | null;
}
interface GovLinkDbRow {
  id: string;
  agency_id: string;
  class_id: string;
  career_type_slug: string;
  match_basis: string;
  rule: string | null;
  review_status: string;
}

async function classesById(db: OpsDb, ids: readonly string[]): Promise<Map<string, ReviewClassRef>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from("gov_job_classes").select("id, class_key, slug, title").in("id", unique);
  if (error) {
    logDb("classesById", error);
    return new Map();
  }
  return new Map(((data ?? []) as GovClassDbRow[]).map((c) => [c.id, { key: c.class_key, slug: c.slug, title: c.title }]));
}

async function seriesSlugsById(db: OpsDb, ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from("gov_series").select("id, slug").in("id", unique);
  if (error) {
    logDb("seriesSlugsById", error);
    return new Map();
  }
  return new Map(((data ?? []) as { id: string; slug: string }[]).map((s) => [s.id, s.slug]));
}

/** Database mode: one page of proposed edges or unreviewed links, with totals for both. */
export async function getCareersReview(db: OpsDb | null, q: CareersReviewQuery, careerTitles: ReadonlyMap<string, string>): Promise<CareersReview> {
  if (!db) return seedCareersReview(getGovSeedCatalog(), q, careerTitles);

  const empty = (agencies: { slug: string; name: string }[], agency: string | null): CareersReview => ({
    mode: "database",
    agencies,
    view: q.view,
    agency,
    page: 1,
    pageCount: 1,
    edgeTotal: 0,
    linkTotal: 0,
    edges: [],
    links: [],
  });

  const agencyRows = await db.from("gov_agencies").select("id, slug, name").order("name");
  if (agencyRows.error) {
    logDb("getCareersReview agencies", agencyRows.error);
    return empty([], null);
  }
  const agenciesAll = (agencyRows.data ?? []) as GovAgencyDbRow[];
  const agencies = agenciesAll.map((a) => ({ slug: a.slug, name: a.name }));
  const byId = new Map(agenciesAll.map((a) => [a.id, a]));
  const chosen = q.agency ? agenciesAll.find((a) => a.slug === q.agency) ?? null : null;
  const agency = chosen?.slug ?? null;

  let edgeCountQuery = db.from("gov_ladder_edges").select("id", { count: "exact", head: true }).eq("review_status", "proposed");
  let linkCountQuery = db.from("gov_class_career_types").select("id", { count: "exact", head: true }).eq("review_status", "unreviewed");
  if (chosen) {
    edgeCountQuery = edgeCountQuery.eq("agency_id", chosen.id);
    linkCountQuery = linkCountQuery.eq("agency_id", chosen.id);
  }
  const [edgeCount, linkCount] = await Promise.all([edgeCountQuery, linkCountQuery]);
  if (edgeCount.error) logDb("getCareersReview edge count", edgeCount.error);
  if (linkCount.error) logDb("getCareersReview link count", linkCount.error);
  const edgeTotal = edgeCount.count ?? 0;
  const linkTotal = linkCount.count ?? 0;
  const total = q.view === "edges" ? edgeTotal : linkTotal;
  const pageCount = Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE));
  const page = Math.min(q.page, pageCount);
  const fromIndex = (page - 1) * REVIEW_PAGE_SIZE;
  const base = { mode: "database" as const, agencies, view: q.view, agency, page, pageCount, edgeTotal, linkTotal };

  if (q.view === "edges") {
    let query = db
      .from("gov_ladder_edges")
      .select("id, agency_id, from_class_id, to_class_id, series_id, basis_section, basis_text, reason, confidence, review_status, held_for_review, review_note")
      .eq("review_status", "proposed");
    if (chosen) query = query.eq("agency_id", chosen.id);
    const { data, error } = await query.order("agency_id").order("created_at").order("id").range(fromIndex, fromIndex + REVIEW_PAGE_SIZE - 1);
    if (error) {
      logDb("getCareersReview edges", error);
      return { ...base, edges: [], links: [] };
    }
    const rows = (data ?? []) as GovEdgeDbRow[];
    const [classes, series] = await Promise.all([
      classesById(db, rows.flatMap((r) => [r.from_class_id, r.to_class_id])),
      seriesSlugsById(db, rows.map((r) => r.series_id).filter((id): id is string => Boolean(id))),
    ]);
    const edges: LadderEdgeReview[] = [];
    for (const r of rows) {
      const from = classes.get(r.from_class_id);
      const to = classes.get(r.to_class_id);
      const a = byId.get(r.agency_id);
      if (!from || !to || !a) continue;
      edges.push({
        id: r.id,
        agencySlug: a.slug,
        agencyName: a.name,
        from,
        to,
        seriesSlug: r.series_id ? series.get(r.series_id) ?? null : null,
        basisSection: r.basis_section,
        basisText: r.basis_text,
        reason: r.reason,
        confidence: Number(r.confidence),
        reviewStatus: r.review_status,
        heldForReview: r.held_for_review,
        reviewNote: r.review_note,
      });
    }
    return { ...base, edges, links: [] };
  }

  let query = db
    .from("gov_class_career_types")
    .select("id, agency_id, class_id, career_type_slug, match_basis, rule, review_status")
    .eq("review_status", "unreviewed");
  if (chosen) query = query.eq("agency_id", chosen.id);
  const { data, error } = await query.order("agency_id").order("created_at").order("id").range(fromIndex, fromIndex + REVIEW_PAGE_SIZE - 1);
  if (error) {
    logDb("getCareersReview links", error);
    return { ...base, edges: [], links: [] };
  }
  const rows = (data ?? []) as GovLinkDbRow[];
  const classes = await classesById(db, rows.map((r) => r.class_id));
  const links: CareerLinkReview[] = [];
  for (const r of rows) {
    const jobClass = classes.get(r.class_id);
    const a = byId.get(r.agency_id);
    if (!jobClass || !a) continue;
    links.push({
      id: r.id,
      agencySlug: a.slug,
      agencyName: a.name,
      jobClass,
      careerTypeSlug: r.career_type_slug,
      careerTypeTitle: careerTitles.get(r.career_type_slug) ?? null,
      matchBasis: r.match_basis,
      rule: r.rule,
      reviewStatus: r.review_status,
    });
  }
  return { ...base, edges: [], links };
}

export function isReviewDecision(value: unknown): value is ReviewDecision {
  return value === "approved" || value === "rejected";
}

/**
 * Approves or rejects one proposed edge (gov_ladder_edges) or unreviewed career type link
 * (gov_class_career_types), with its audit row (admin_review_gov_item). Only rows still waiting
 * for review change.
 */
export async function reviewGovItem(db: OpsDb | null, view: ReviewView, id: string, decision: ReviewDecision, admin: AdminActor): Promise<OpsWrite> {
  if (!db) return fail("no_database", NO_DATABASE_ERROR);
  if (!isUuid(id)) return fail("not_found", "We could not find that item.");
  const { error } = await db.rpc("admin_review_gov_item", { p_kind: view === "edges" ? "edge" : "link", p_id: id, p_decision: decision, p_admin_email: admin.email });
  if (error) return rpcFailure("reviewGovItem", error, "We could not find that item.", "That item was already reviewed. Reload the page to see the current list.");
  return { ok: true };
}
