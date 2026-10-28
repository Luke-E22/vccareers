"use server";

import { headers } from "next/headers";
import { createQuizSession } from "@/lib/data/quiz-sessions";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";

export interface SaveQuizSessionInput {
  /** All 40 answers: 1 to 5 for questions 1 to 32, A to E for 33 to 40. Validated on the server. */
  answers: Record<number, number | string>;
  /** The active school shown on the intro, or null. Checked again on the server. */
  schoolCode: string | null;
}

export interface SaveQuizSessionResult {
  /** A UUID for a saved session, or a local "l1-" id. The client goes to /quiz/results/{id}. */
  id: string;
  /** The top career type, for the quiz_complete analytics event. */
  topSlug: string | null;
}

/**
 * Inserts are generous per network (a whole class may share one school IP address) and only
 * slow down abuse: over the limit, the session still gets results under a local id.
 */
const SAVES_PER_WINDOW = 120;
const WINDOW_SECONDS = 600;

/**
 * Saves a finished quiz (SPEC 8.1). Throws when the answers are invalid; the client then falls back
 * to a local id. The caller's IP is only hashed into the rate limit key and is never stored.
 */
export async function saveQuizSession(input: SaveQuizSessionInput): Promise<SaveQuizSessionResult> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  const persist = await allowRequest(`quiz:${await hashKeyPart(ip)}`, SAVES_PER_WINDOW, WINDOW_SECONDS);
  const session = await createQuizSession({
    answers: input?.answers,
    schoolCode: typeof input?.schoolCode === "string" ? input.schoolCode : null,
    persist,
  });
  return { id: session.id, topSlug: session.resultSlugs[0] ?? null };
}
