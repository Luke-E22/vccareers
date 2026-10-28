import "server-only";

import { env, hasSupabase } from "@/lib/env";
import { selectFeatured, type ResultEmployer } from "@/lib/quiz/featured";
import { QUIZ_VERSION, type CurrentStatus, type Region } from "@/lib/quiz/questions";
import { orderResultEmployersCapped } from "@/lib/quiz/result-employers";
import { parseAnswers, scoreQuiz, topFive, type Answers, type QuizResult } from "@/lib/quiz/scoring";
import { decodeLocalSessionId, encodeLocalSessionId } from "@/lib/quiz/session-id";
import { getCareerTypes } from "./careers";
import type { Json } from "./database.types";
import { getActiveFeaturedPlacements, getEmployersForCareerTypes } from "./employers";
import { recordEmployerEvents, type EmployerEventInput } from "./events";
import { getActiveSchool } from "./schools";
import { dbError, publicDb, serviceDbOrNull, type Db } from "./supabase";
import type { EmployerMatch, FeaturedPlacement } from "./types";

/**
 * Quiz sessions (SPEC 7 `quiz_sessions`, 8.1, 9; QUIZ SESSION CONTRACT).
 *
 * A session is the answers plus what the results page shows: six career types (top 3, then 3
 * more), the employers shown and, at most, one featured employer. No IP, user agent, email or any
 * other identifier is stored or logged. A school code is a school, never a person.
 *
 * Saved sessions have a UUID and live in quiz_sessions (service role insert, anon read through the
 * get_quiz_session RPC). Without Supabase, or when the insert fails, a session gets a local id
 * ("l1-" plus the answers, lib/quiz/session-id.ts) and the results page re-scores it.
 */
export interface StoredQuizSession {
  id: string;
  /** True when the session is a row in quiz_sessions. */
  persisted: boolean;
  quizVersion: typeof QUIZ_VERSION;
  answers: Answers;
  /** Top 3, then 3 more. */
  resultSlugs: string[];
  /** The one featured employer shown (SPEC 9.2), or null. Never one of the matches. */
  featuredEmployerSlug: string | null;
  /** Every employer shown, featured first, then members, then basic listings. */
  employerSlugsShown: string[];
  schoolCode: string | null;
  region: Region | null;
  currentStatus: CurrentStatus | null;
  /** ISO timestamp for saved sessions; null for local ids. */
  createdAt: string | null;
}

export interface CreateQuizSessionInput {
  /** All 40 answers; validated here with parseAnswers. */
  answers: unknown;
  /** From ?school= or the vcc_school cookie; kept only when it names an active school. */
  schoolCode?: string | null;
  /** false skips the insert (the Server Action's rate limit) and returns a local id. */
  persist?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENT_STATUSES: readonly CurrentStatus[] = ["high_school", "college", "working", "between"];

/** Everything a session needs that does not depend on its id. */
interface SessionBase {
  answers: Answers;
  result: QuizResult;
  topFive: string[];
  region: Region | null;
  employers: ResultEmployer[];
  placements: FeaturedPlacement[];
}

/**
 * lib/data returns matches already ordered (members, region, matches, latest news, name), but it
 * does not expose the latest news date. orderResultEmployers (through orderResultEmployersCapped)
 * breaks its last ties on latestNewsAt
 * (desc), so lib/data's position is passed there as a sortable key: the order lib/data chose,
 * including its news tiebreak, survives unchanged.
 */
function toResultEmployers(matches: readonly EmployerMatch[]): ResultEmployer[] {
  const width = String(matches.length).length;
  return matches.map((m, index) => ({
    slug: m.slug,
    name: m.name,
    status: m.status,
    careerTypeSlugs: m.matchedCareerTypes,
    regions: m.region,
    latestNewsAt: String(matches.length - index).padStart(width, "0"),
  }));
}

async function loadBase(answers: Answers): Promise<SessionBase> {
  const careerTypes = await getCareerTypes();
  const result = scoreQuiz(answers, careerTypes);
  const five = topFive(result);
  const region = result.scores.signals.region;
  const [matches, placements] = await Promise.all([
    getEmployersForCareerTypes(five, { region }),
    getActiveFeaturedPlacements(),
  ]);
  return { answers, result, topFive: five, region, employers: toResultEmployers(matches), placements };
}

/** Picks the featured employer (keyed on `id`) and orders the employers. Pure given the base. */
function finalize(base: SessionBase, id: string, schoolCode: string | null): StoredQuizSession {
  const pick = selectFeatured(
    base.placements.map((p) => ({ employerSlug: p.employerSlug, weight: p.weight, careerTypeSlugs: p.careerTypeSlugs })),
    {
      topFive: base.topFive,
      sessionId: id,
      schoolSession: schoolCode !== null,
      featuredInSchoolSessions: env.FEATURED_IN_SCHOOL_SESSIONS,
    },
  );
  // Featured first, up to six members, then basic listings: nine at most (SPEC 9.1, patterns.md).
  const ordered = orderResultEmployersCapped(base.employers, { topFive: base.topFive, region: base.region, featuredSlug: pick });
  return {
    id,
    persisted: false,
    quizVersion: QUIZ_VERSION,
    answers: base.answers,
    resultSlugs: [...base.result.top3, ...base.result.more],
    featuredEmployerSlug: ordered.featured,
    employerSlugsShown: ordered.shown,
    schoolCode,
    region: base.region,
    currentStatus: base.result.scores.signals.currentStatus,
    createdAt: null,
  };
}

/** JSON-safe copy for a jsonb column. */
function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

function appearanceEvents(session: StoredQuizSession): EmployerEventInput[] {
  const events: EmployerEventInput[] = session.employerSlugsShown.map((employerSlug) => ({
    employerSlug,
    kind: "results_appearance",
  }));
  if (session.featuredEmployerSlug) events.push({ employerSlug: session.featuredEmployerSlug, kind: "featured_appearance" });
  return events;
}

async function employerIdBySlug(db: Db, slug: string): Promise<string | null> {
  const { data, error } = await db.from("employers").select("id").eq("slug", slug).maybeSingle();
  if (error) throw dbError("createQuizSession (featured employer)", error);
  return data?.id ?? null;
}

/** Inserts the session with the service role. Returns null (and logs) when it cannot. */
async function insertSession(
  base: SessionBase,
  schoolCode: string | null,
): Promise<StoredQuizSession | null> {
  const db = serviceDbOrNull();
  if (!db) {
    console.warn("[lib/data] createQuizSession: SUPABASE_SERVICE_ROLE_KEY is not set; the session uses a local id");
    return null;
  }
  // The id exists before the featured pick, because the rotation is keyed on it (SPEC 9.2).
  const session = finalize(base, crypto.randomUUID(), schoolCode);
  try {
    const featuredEmployerId = session.featuredEmployerSlug ? await employerIdBySlug(db, session.featuredEmployerSlug) : null;
    const { data, error } = await db
      .from("quiz_sessions")
      .insert({
        id: session.id,
        quiz_version: session.quizVersion,
        answers: toJson(session.answers),
        scores: toJson(base.result.scores),
        result_slugs: session.resultSlugs,
        featured_employer_id: featuredEmployerId,
        employer_slugs_shown: session.employerSlugsShown,
        school_code: session.schoolCode,
        region: session.region,
        current_status: session.currentStatus,
      })
      .select("id, created_at")
      .single();
    if (error) throw dbError("createQuizSession", error);
    const saved: StoredQuizSession = {
      ...session,
      id: data.id,
      persisted: true,
      // The results page reads the featured card from featured_employer_id, so match it.
      featuredEmployerSlug: featuredEmployerId ? session.featuredEmployerSlug : null,
      createdAt: data.created_at,
    };
    await recordEmployerEvents(appearanceEvents(saved));
    return saved;
  } catch (err) {
    console.error("[lib/data] createQuizSession: the insert failed; the session uses a local id", err);
    return null;
  }
}

/**
 * Scores the answers, picks the employers and the featured card, and saves the session when
 * Supabase is configured. Throws when the answers are not a full, valid set. Without Supabase, or
 * when the insert fails, returns persisted: false with the local id and records no events.
 */
export async function createQuizSession(input: CreateQuizSessionInput): Promise<StoredQuizSession> {
  const answers = parseAnswers(input.answers);
  const school = input.schoolCode ? await getActiveSchool(input.schoolCode) : null;
  const schoolCode = school?.code ?? null;
  const base = await loadBase(answers);

  if (hasSupabase && input.persist !== false) {
    const saved = await insertSession(base, schoolCode);
    if (saved) return saved;
  }
  // A local id carries no school code. The featured pick here is made as a school session when
  // there was a code; the results page passes the vcc_school cookie back to getQuizSession so the
  // re-scored page makes the same pick (SPEC 9.5).
  return finalize(base, encodeLocalSessionId(answers), schoolCode);
}

async function employerSlugById(id: string): Promise<string | null> {
  const { data, error } = await publicDb().from("employers_public").select("slug").eq("id", id).maybeSingle();
  if (error) throw dbError("getQuizSession (featured employer)", error);
  return data?.slug ?? null;
}

export interface GetQuizSessionOptions {
  /**
   * Local ids only: the school the viewer is attributed to (the vcc_school cookie). A local id
   * cannot carry a school code, so without this a school session that fell back to a local id
   * would be re-scored as a non-school session, and FEATURED_IN_SCHOOL_SESSIONS=false would not
   * apply to it (SPEC 9.5). Kept only when it names an active school. Ignored for saved sessions,
   * whose stored school_code is the record.
   */
  schoolCode?: string | null;
}

/**
 * A session by id. Local ids decode and re-score deterministically: the same result
 * createQuizSession gives for those answers and the same school code (none unless
 * options.schoolCode names an active school). UUIDs are read through the get_quiz_session RPC
 * (anon) when Supabase is configured. Anything else is null.
 */
export async function getQuizSession(id: string, options: GetQuizSessionOptions = {}): Promise<StoredQuizSession | null> {
  if (typeof id !== "string") return null;
  const answers = decodeLocalSessionId(id);
  if (answers) {
    const school = options.schoolCode ? await getActiveSchool(options.schoolCode) : null;
    return finalize(await loadBase(answers), id, school?.code ?? null);
  }
  if (!hasSupabase || !UUID.test(id)) return null;

  const { data, error } = await publicDb().rpc("get_quiz_session", { p_id: id });
  if (error) throw dbError("getQuizSession", error);
  const row = data?.[0];
  if (!row) return null;
  if (row.quiz_version !== QUIZ_VERSION) {
    console.warn(`[lib/data] getQuizSession: session has quiz_version ${row.quiz_version}; only ${QUIZ_VERSION} is supported`);
    return null;
  }
  let stored: Answers;
  try {
    stored = parseAnswers(row.answers);
  } catch {
    console.error("[lib/data] getQuizSession: stored answers do not parse");
    return null;
  }
  const featuredEmployerSlug = row.featured_employer_id ? await employerSlugById(row.featured_employer_id) : null;
  const currentStatus = CURRENT_STATUSES.find((s) => s === row.current_status) ?? null;
  return {
    id: row.id,
    persisted: true,
    quizVersion: QUIZ_VERSION,
    answers: stored,
    resultSlugs: row.result_slugs,
    featuredEmployerSlug,
    employerSlugsShown: row.employer_slugs_shown,
    schoolCode: row.school_code,
    region: row.region,
    currentStatus,
    createdAt: row.created_at,
  };
}
