/**
 * Quiz sessions in seed mode (no Supabase): createQuizSession and getQuizSession on the real
 * files in data/. School codes are mocked with one fictional school, because data/ has none.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockEnv = vi.hoisted(() => ({ FEATURED_IN_SCHOOL_SESSIONS: true }) as Record<string, unknown>);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  Object.assign(mockEnv, actual.env, { FEATURED_IN_SCHOOL_SESSIONS: true });
  return { ...actual, hasSupabase: false, env: mockEnv };
});
vi.mock("./schools", () => ({
  getActiveSchool: vi.fn(async (raw: string | null | undefined) => {
    const code = raw?.trim().toLowerCase();
    return code === "example-high" ? { code, schoolName: "Example High School", district: null } : null;
  }),
}));
vi.mock("./employers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./employers")>();
  return { ...actual, getActiveFeaturedPlacements: vi.fn(actual.getActiveFeaturedPlacements) };
});

import { passesFitGate } from "@/lib/quiz/featured";
import { scoreQuiz, topFive, type Answers } from "@/lib/quiz/scoring";
import { encodeLocalSessionId } from "@/lib/quiz/session-id";
import { buildAnswers, randomAnswerSets } from "@/lib/quiz/test-helpers";
import { getCareerTypes } from "./careers";
import { getActiveFeaturedPlacements, getEmployersForCareerTypes } from "./employers";
import { createQuizSession, getQuizSession } from "./quiz-sessions";

beforeEach(() => {
  mockEnv.FEATURED_IN_SCHOOL_SESSIONS = true;
});

async function topFiveFor(answers: Answers): Promise<string[]> {
  return topFive(scoreQuiz(answers, await getCareerTypes()));
}

/** Strong hands-on and helping interests, no desk: lands on trades and healthcare. */
const TRADES_AND_CARE = buildAnswers({
  interests: { r: 5, s: 5 },
  interestDefault: 1,
  workStyle: { 26: 5, 30: 5, 31: 5 },
  practical: { 34: "B", 36: "A", 39: "A", 40: "C" },
});

/** Strong data and organizing interests at a desk: lands on office career types. */
const DESK_AND_DATA = buildAnswers({
  interests: { i: 5, c: 5 },
  interestDefault: 1,
  workStyle: { 32: 5, 25: 5 },
  practical: { 34: "D", 36: "C", 39: "D", 40: "B" },
});

describe("createQuizSession in seed mode", () => {
  it("scores the answers and returns a local, unsaved session", async () => {
    const answers = buildAnswers({ practical: { 33: "B", 37: "A" } });
    const session = await createQuizSession({ answers, schoolCode: null });
    const published = new Set((await getCareerTypes()).map((c) => c.slug));

    expect(session.persisted).toBe(false);
    expect(session.id).toBe(encodeLocalSessionId(answers));
    expect(session.quizVersion).toBe(1);
    expect(session.answers).toEqual(answers);
    expect(session.resultSlugs).toHaveLength(6);
    expect(new Set(session.resultSlugs).size).toBe(6);
    for (const slug of session.resultSlugs) expect(published.has(slug), slug).toBe(true);
    expect(session.region).toBe("west");
    expect(session.currentStatus).toBe("college");
    expect(session.schoolCode).toBeNull();
    expect(session.createdAt).toBeNull();
    expect(session.employerSlugsShown.length).toBeLessThanOrEqual(9);
    expect(new Set(session.employerSlugsShown).size).toBe(session.employerSlugsShown.length);
  });

  it("matches scoreQuiz: top 3 then 3 more", async () => {
    const answers = buildAnswers({ interests: { r: 5 }, interestDefault: 2 });
    const result = scoreQuiz(answers, await getCareerTypes());
    const session = await createQuizSession({ answers });
    expect(session.resultSlugs).toEqual([...result.top3, ...result.more]);
  });

  it("shows only employers hiring for the top five, featured first", async () => {
    for (const answers of [TRADES_AND_CARE, DESK_AND_DATA, ...randomAnswerSets(30, 11)]) {
      const five = await topFiveFor(answers);
      const session = await createQuizSession({ answers });
      const matches = await getEmployersForCareerTypes(five, { region: session.region });
      const matching = new Set(matches.map((m) => m.slug));
      for (const slug of session.employerSlugsShown) expect(matching.has(slug), slug).toBe(true);
      if (session.featuredEmployerSlug) {
        expect(session.employerSlugsShown[0]).toBe(session.featuredEmployerSlug);
        expect(session.employerSlugsShown.filter((s) => s === session.featuredEmployerSlug)).toHaveLength(1);
      }
    }
  });

  it("rejects incomplete or invalid answers", async () => {
    const answers = buildAnswers();
    const { 12: _gone, ...missing } = answers;
    await expect(createQuizSession({ answers: missing })).rejects.toThrow();
    await expect(createQuizSession({ answers: { ...answers, 5: 9 } })).rejects.toThrow();
    await expect(createQuizSession({ answers: { ...answers, 33: "E" } })).rejects.toThrow();
    await expect(createQuizSession({ answers: "l1-nope" })).rejects.toThrow();
    await expect(createQuizSession({ answers: null })).rejects.toThrow();
  });
});

describe("getQuizSession in seed mode", () => {
  it("re-scores a local id to exactly what createQuizSession returned", async () => {
    for (const answers of [TRADES_AND_CARE, DESK_AND_DATA, ...randomAnswerSets(40, 3)]) {
      const created = await createQuizSession({ answers, schoolCode: null });
      const loaded = await getQuizSession(created.id);
      expect(loaded).toEqual(created);
    }
  });

  it("is deterministic: the same id always gives the same session", async () => {
    const id = encodeLocalSessionId(DESK_AND_DATA);
    const a = await getQuizSession(id);
    const b = await getQuizSession(id);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  });

  it("returns null for anything that is not a local id (no Supabase here)", async () => {
    const good = encodeLocalSessionId(buildAnswers());
    for (const id of [
      "",
      "results",
      good.slice(0, -1),
      `${good.slice(0, 35)}E${good.slice(36)}`,
      "00000000-0000-4000-8000-000000000000",
      "../../etc/passwd",
    ]) {
      expect(await getQuizSession(id), id).toBeNull();
    }
  });
});

describe("featured employer in sessions (SPEC 9.2)", () => {
  /**
   * The founding partner hires for 14 of the 20 seed career types, so the gate rarely fails. Scan
   * a fixed pseudo-random sample for answer sets whose top five shares nothing with any placement.
   */
  async function gatedAnswerSets(limit: number): Promise<Answers[]> {
    const careerTypes = await getCareerTypes();
    const hired = new Set((await getActiveFeaturedPlacements()).flatMap((p) => p.careerTypeSlugs));
    const out: Answers[] = [];
    for (const answers of randomAnswerSets(5000, 5)) {
      if (!topFive(scoreQuiz(answers, careerTypes)).some((s) => hired.has(s))) out.push(answers);
      if (out.length === limit) break;
    }
    return out;
  }

  it("appears only when it passes the fit gate, and always when one does", async () => {
    const placements = await getActiveFeaturedPlacements();
    expect(placements.length).toBeGreaterThan(0);
    const gatedSets = await gatedAnswerSets(5);
    expect(gatedSets.length).toBeGreaterThan(0);
    let shown = 0;
    let gated = 0;
    for (const answers of [TRADES_AND_CARE, DESK_AND_DATA, ...gatedSets, ...randomAnswerSets(100, 9)]) {
      const five = await topFiveFor(answers);
      const fits = placements.filter((p) => passesFitGate({ employerSlug: p.employerSlug, weight: p.weight, careerTypeSlugs: p.careerTypeSlugs }, five));
      const session = await createQuizSession({ answers });
      if (fits.length === 0) {
        expect(session.featuredEmployerSlug).toBeNull();
        gated += 1;
      } else {
        expect(fits.map((p) => p.employerSlug)).toContain(session.featuredEmployerSlug);
        shown += 1;
      }
      // Never a match: the career type results are career types, never the featured employer.
      expect(session.resultSlugs).not.toContain(session.featuredEmployerSlug);
      // getQuizSession makes the same call for the local id.
      expect((await getQuizSession(session.id))?.featuredEmployerSlug).toBe(session.featuredEmployerSlug);
    }
    // Both branches ran on the real data.
    expect(shown).toBeGreaterThan(0);
    expect(gated).toBeGreaterThanOrEqual(gatedSets.length);
  });

  it("a featured employer with no career type in the top five is never shown, even if it is the only placement", async () => {
    const answers = DESK_AND_DATA;
    const five = await topFiveFor(answers);
    const real = await getActiveFeaturedPlacements();
    const noOverlap = real.map((p) => ({ ...p, careerTypeSlugs: p.careerTypeSlugs.filter((s) => !five.includes(s)) }));
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce(noOverlap);
    const session = await createQuizSession({ answers });
    expect(session.featuredEmployerSlug).toBeNull();
  });
});

describe("school codes in sessions", () => {
  it("keeps an active school code and drops an unknown one", async () => {
    const answers = DESK_AND_DATA;
    expect((await createQuizSession({ answers, schoolCode: "example-high" })).schoolCode).toBe("example-high");
    expect((await createQuizSession({ answers, schoolCode: " Example-High " })).schoolCode).toBe("example-high");
    expect((await createQuizSession({ answers, schoolCode: "unknown-code" })).schoolCode).toBeNull();
    expect((await createQuizSession({ answers, schoolCode: "" })).schoolCode).toBeNull();
    expect((await createQuizSession({ answers })).schoolCode).toBeNull();
  });

  it("a local id never carries the school code", async () => {
    const created = await createQuizSession({ answers: DESK_AND_DATA, schoolCode: "example-high" });
    expect(created.id).toBe(encodeLocalSessionId(DESK_AND_DATA));
    expect((await getQuizSession(created.id))?.schoolCode).toBeNull();
  });

  it("a local id re-scored with the school cookie keeps the school flag (SPEC 9.5)", async () => {
    const real = await getActiveFeaturedPlacements();
    const five = await topFiveFor(DESK_AND_DATA);
    const second = { employerSlug: "zz-second-featured", employerName: "Second", weight: 1, notes: null, careerTypeSlugs: [five[0]!] };
    mockEnv.FEATURED_IN_SCHOOL_SESSIONS = false;

    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce([...real, second]);
    const created = await createQuizSession({ answers: DESK_AND_DATA, schoolCode: "example-high" });
    expect(created.persisted).toBe(false);
    expect(created.featuredEmployerSlug).toBeNull();

    // With the cookie's code, the results page makes the same school-session pick.
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce([...real, second]);
    const withCookie = await getQuizSession(created.id, { schoolCode: "example-high" });
    expect(withCookie).toEqual(created);
    expect(withCookie?.schoolCode).toBe("example-high");

    // An unknown or inactive code is no school.
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce([...real, second]);
    expect((await getQuizSession(created.id, { schoolCode: "unknown-code" }))?.schoolCode).toBeNull();
  });

  it("FEATURED_IN_SCHOOL_SESSIONS=false still shows the featured card when it is the only one that fits", async () => {
    mockEnv.FEATURED_IN_SCHOOL_SESSIONS = false;
    const plain = await createQuizSession({ answers: DESK_AND_DATA });
    const school = await createQuizSession({ answers: DESK_AND_DATA, schoolCode: "example-high" });
    expect(plain.featuredEmployerSlug).not.toBeNull();
    expect(school.featuredEmployerSlug).toBe(plain.featuredEmployerSlug);
  });

  it("FEATURED_IN_SCHOOL_SESSIONS=false shows no featured card in a school session when two fit", async () => {
    const real = await getActiveFeaturedPlacements();
    const five = await topFiveFor(DESK_AND_DATA);
    const second = { employerSlug: "zz-second-featured", employerName: "Second", weight: 1, notes: null, careerTypeSlugs: [five[0]!] };
    const two = [...real, second];

    mockEnv.FEATURED_IN_SCHOOL_SESSIONS = false;
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce(two);
    expect((await createQuizSession({ answers: DESK_AND_DATA, schoolCode: "example-high" })).featuredEmployerSlug).toBeNull();

    // The switch only changes school sessions.
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce(two);
    const plainOff = await createQuizSession({ answers: DESK_AND_DATA });
    mockEnv.FEATURED_IN_SCHOOL_SESSIONS = true;
    vi.mocked(getActiveFeaturedPlacements).mockResolvedValueOnce(two);
    const plainOn = await createQuizSession({ answers: DESK_AND_DATA });
    expect(plainOff).toEqual(plainOn);
  });
});
