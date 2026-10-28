/**
 * The Supabase path of quiz sessions, against a fake client: what the insert stores (and never
 * stores), events, the RPC read, and the fallback to a local id when the insert fails. Career
 * types, employers and placements come from the real seed files through the seed queries.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    hasSupabase: true,
    env: { ...actual.env, NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test", FEATURED_IN_SCHOOL_SESSIONS: true },
  };
});
vi.mock("./careers", async () => {
  const { getSeedStore } = await import("./seed-store");
  const { seedCareerTypes } = await import("./seed-queries");
  return { getCareerTypes: async () => seedCareerTypes(getSeedStore()) };
});
vi.mock("./employers", async () => {
  const { getSeedStore } = await import("./seed-store");
  const { seedActiveFeaturedPlacements, seedEmployersForCareerTypes } = await import("./seed-queries");
  return {
    getEmployersForCareerTypes: async (slugs: readonly string[], opts: { region?: "west" | "east" | "santa_clara_valley" | null } = {}) =>
      seedEmployersForCareerTypes(getSeedStore(), slugs, opts),
    getActiveFeaturedPlacements: async () => seedActiveFeaturedPlacements(getSeedStore()),
  };
});
vi.mock("./schools", () => ({
  getActiveSchool: vi.fn(async (raw: string | null | undefined) =>
    raw === "example-high" ? { code: "example-high", schoolName: "Example High School", district: null } : null,
  ),
}));
vi.mock("./events", () => ({ recordEmployerEvents: vi.fn(async () => {}) }));

/** A minimal stand-in for the supabase-js query builder: records calls, returns canned results. */
const fake = vi.hoisted(() => {
  const state = {
    inserts: [] as Record<string, unknown>[],
    insertError: null as { message: string; code?: string } | null,
    rpcCalls: [] as { fn: string; args: unknown }[],
    rpcRows: [] as Record<string, unknown>[],
    employerIds: new Map<string, string>(),
  };
  function builder(table: string) {
    const filters: Record<string, unknown> = {};
    let inserted: Record<string, unknown> | null = null;
    const api = {
      select: () => api,
      eq: (column: string, value: unknown) => {
        filters[column] = value;
        return api;
      },
      insert: (row: Record<string, unknown>) => {
        inserted = row;
        state.inserts.push(row);
        return api;
      },
      maybeSingle: async () => {
        if (table === "employers" && typeof filters.slug === "string") {
          const id = state.employerIds.get(filters.slug);
          return { data: id ? { id } : null, error: null };
        }
        if (table === "employers_public" && typeof filters.id === "string") {
          const slug = [...state.employerIds].find(([, id]) => id === filters.id)?.[0];
          return { data: slug ? { slug } : null, error: null };
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (state.insertError) return { data: null, error: state.insertError };
        return { data: { id: inserted?.id, created_at: "2026-10-28T12:00:00.000Z" }, error: null };
      },
    };
    return api;
  }
  const db = {
    from: (table: string) => builder(table),
    rpc: async (fn: string, args: { p_id: string }) => {
      state.rpcCalls.push({ fn, args });
      return { data: state.rpcRows.filter((r) => r.id === args.p_id), error: null };
    },
  };
  return { state, db };
});

vi.mock("./supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./supabase")>();
  return { ...actual, publicDb: () => fake.db, serviceDbOrNull: () => fake.db };
});

import { selectFeatured } from "@/lib/quiz/featured";
import { scoreQuiz, topFive } from "@/lib/quiz/scoring";
import { encodeLocalSessionId } from "@/lib/quiz/session-id";
import { buildAnswers } from "@/lib/quiz/test-helpers";
import { recordEmployerEvents } from "./events";
import { createQuizSession, getQuizSession } from "./quiz-sessions";
import { getSeedStore } from "./seed-store";
import { seedActiveFeaturedPlacements, seedCareerTypes } from "./seed-queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Office career types: the founding partner's placement fits. */
const ANSWERS = buildAnswers({
  interests: { i: 5, c: 5 },
  interestDefault: 1,
  workStyle: { 32: 5 },
  practical: { 33: "C", 34: "D", 36: "C", 37: "B", 39: "D" },
});

beforeEach(() => {
  fake.state.inserts = [];
  fake.state.insertError = null;
  fake.state.rpcCalls = [];
  fake.state.rpcRows = [];
  fake.state.employerIds = new Map(getSeedStore().employers.map((e, i) => [e.slug, `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`]));
  vi.mocked(recordEmployerEvents).mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("createQuizSession with Supabase", () => {
  it("inserts one row with only the session fields: no IP, user agent or email", async () => {
    const session = await createQuizSession({ answers: ANSWERS, schoolCode: "example-high" });
    expect(fake.state.inserts).toHaveLength(1);
    const row = fake.state.inserts[0]!;
    expect(Object.keys(row).sort()).toEqual(
      [
        "answers",
        "current_status",
        "employer_slugs_shown",
        "featured_employer_id",
        "id",
        "quiz_version",
        "region",
        "result_slugs",
        "school_code",
        "scores",
      ].sort(),
    );
    expect(JSON.stringify(row)).not.toMatch(/ip|user.?agent|email/i);
    expect(row.id).toMatch(UUID);
    expect(row.quiz_version).toBe(1);
    expect(row.answers).toEqual(JSON.parse(JSON.stringify(ANSWERS)));
    expect(row.result_slugs).toEqual(session.resultSlugs);
    expect(row.employer_slugs_shown).toEqual(session.employerSlugsShown);
    expect(row.school_code).toBe("example-high");
    expect(row.region).toBe("east");
    expect(row.current_status).toBe("working");
    expect(row.scores).toMatchObject({ version: 1, signals: { region: "east", currentStatus: "working" } });

    expect(session.persisted).toBe(true);
    expect(session.id).toBe(row.id);
    expect(session.createdAt).toBe("2026-10-28T12:00:00.000Z");
    expect(session.schoolCode).toBe("example-high");
  });

  it("picks the featured employer keyed on the new UUID and stores its id", async () => {
    const session = await createQuizSession({ answers: ANSWERS });
    const row = fake.state.inserts[0]!;
    expect(session.featuredEmployerSlug).not.toBeNull();
    expect(row.featured_employer_id).toBe(fake.state.employerIds.get(session.featuredEmployerSlug!));
    const store = getSeedStore();
    const five = topFive(scoreQuiz(ANSWERS, seedCareerTypes(store)));
    const expected = selectFeatured(seedActiveFeaturedPlacements(store), {
      topFive: five,
      sessionId: session.id,
      schoolSession: false,
      featuredInSchoolSessions: true,
    });
    expect(expected).toBe(session.featuredEmployerSlug);
  });

  it("records a results appearance for every employer shown and a featured appearance", async () => {
    const session = await createQuizSession({ answers: ANSWERS });
    expect(recordEmployerEvents).toHaveBeenCalledTimes(1);
    const events = vi.mocked(recordEmployerEvents).mock.calls[0]![0];
    expect(events.filter((e) => e.kind === "results_appearance").map((e) => e.employerSlug)).toEqual(session.employerSlugsShown);
    expect(events.filter((e) => e.kind === "featured_appearance")).toEqual([
      { employerSlug: session.featuredEmployerSlug, kind: "featured_appearance" },
    ]);
  });

  it("falls back to the local id with no events when the insert fails", async () => {
    fake.state.insertError = { message: "connection refused" };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const session = await createQuizSession({ answers: ANSWERS });
    expect(session.persisted).toBe(false);
    expect(session.id).toBe(encodeLocalSessionId(ANSWERS));
    expect(session.createdAt).toBeNull();
    expect(recordEmployerEvents).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    // The fallback is exactly what the results page will re-score from the local id.
    expect(await getQuizSession(session.id)).toEqual(session);
  });

  it("persist: false (rate limited) skips the insert", async () => {
    const session = await createQuizSession({ answers: ANSWERS, persist: false });
    expect(fake.state.inserts).toHaveLength(0);
    expect(session.persisted).toBe(false);
    expect(session.id).toBe(encodeLocalSessionId(ANSWERS));
  });
});

describe("getQuizSession with Supabase", () => {
  it("reads a UUID through get_quiz_session and maps the row", async () => {
    const created = await createQuizSession({ answers: ANSWERS, schoolCode: "example-high" });
    const row = fake.state.inserts[0]!;
    fake.state.rpcRows = [{ ...row, created_at: "2026-10-28T12:00:00.000Z", updated_at: "2026-10-28T12:00:00.000Z" }];
    const loaded = await getQuizSession(created.id);
    expect(fake.state.rpcCalls).toEqual([{ fn: "get_quiz_session", args: { p_id: created.id } }]);
    expect(loaded).toEqual(created);
    // A saved session's stored school_code is the record; a cookie code never replaces it.
    expect((await getQuizSession(created.id, { schoolCode: "other-high" }))?.schoolCode).toBe(created.schoolCode);
  });

  it("returns null for an unknown UUID, an unsupported version and bad stored answers", async () => {
    expect(await getQuizSession("00000000-0000-4000-8000-00000000ffff")).toBeNull();

    await createQuizSession({ answers: ANSWERS });
    const row = fake.state.inserts[0]!;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fake.state.rpcRows = [{ ...row, quiz_version: 2, created_at: "x" }];
    expect(await getQuizSession(row.id as string)).toBeNull();
    fake.state.rpcRows = [{ ...row, answers: { 1: 9 }, created_at: "x" }];
    expect(await getQuizSession(row.id as string)).toBeNull();
    expect(warn).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("never calls the RPC for ids that are neither a UUID nor a local id", async () => {
    for (const id of ["", "abc", "00000000-0000-4000-8000", "'; drop table quiz_sessions; --"]) {
      expect(await getQuizSession(id)).toBeNull();
    }
    expect(fake.state.rpcCalls).toHaveLength(0);
  });

  it("re-scores local ids without the RPC", async () => {
    const id = encodeLocalSessionId(ANSWERS);
    const session = await getQuizSession(id);
    expect(session?.id).toBe(id);
    expect(session?.persisted).toBe(false);
    expect(fake.state.rpcCalls).toHaveLength(0);
  });
});
