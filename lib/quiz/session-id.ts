import { QUESTIONS } from "./questions";
import { parseAnswers, type Answers } from "./scoring";

/**
 * Local quiz session ids (QUIZ SESSION CONTRACT). When a session is not saved to Supabase (seed
 * mode, a failed insert, a rate limit), its results URL carries the answers themselves:
 * "l1-" and 40 characters, one per question in order. Questions 1 to 32 are digits 1 to 5;
 * questions 33 to 40 are the option letters A to E. The results page decodes the id and re-scores
 * it, so nothing about the taker is stored anywhere.
 *
 * Pure and client-safe. It imports scoring.ts (and so zod) for validation; the quiz flow loads it
 * with a dynamic import only when the save fails, so it stays out of the quiz's first bundle.
 */
export const LOCAL_SESSION_PREFIX = "l1-";
export const LOCAL_SESSION_ID_LENGTH = LOCAL_SESSION_PREFIX.length + QUESTIONS.length;

const LIKERT_COUNT = QUESTIONS.filter((q) => q.kind === "likert").length;
const CHOICE_COUNT = QUESTIONS.length - LIKERT_COUNT;
const LOCAL_ID_PATTERN = new RegExp(`^l1-[1-5]{${LIKERT_COUNT}}[A-E]{${CHOICE_COUNT}}$`);

/** True when `id` has the local id shape. It does not check the answers; decode does. */
export function isLocalSessionId(id: unknown): id is string {
  return typeof id === "string" && LOCAL_ID_PATTERN.test(id);
}

/** Encodes a full, valid answer set. Throws when the answers are incomplete or out of range. */
export function encodeLocalSessionId(answers: Answers): string {
  const parsed = parseAnswers(answers);
  const id = LOCAL_SESSION_PREFIX + QUESTIONS.map((q) => String(parsed[q.id])).join("");
  // Guards the format if questions.ts ever reorders Likert and choice questions.
  if (!LOCAL_ID_PATTERN.test(id)) throw new Error("Answers do not fit the l1 local session id format");
  return id;
}

/** Decodes a local id back to its answers, or null for anything that is not a valid local id. */
export function decodeLocalSessionId(id: unknown): Answers | null {
  if (!isLocalSessionId(id)) return null;
  const chars = id.slice(LOCAL_SESSION_PREFIX.length);
  const raw: Record<string, number | string> = {};
  QUESTIONS.forEach((q, index) => {
    const c = chars[index]!;
    raw[String(q.id)] = q.kind === "likert" ? Number(c) : c;
  });
  try {
    return parseAnswers(raw);
  } catch {
    // For example an E on a question with four options.
    return null;
  }
}
