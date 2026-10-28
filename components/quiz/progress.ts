import { BLOCKS, QUESTIONS, type BlockId, type OptionKey, type Question } from "@/lib/quiz/questions";
import { QUIZ_STORAGE_KEY } from "./progress-storage";

/**
 * The quiz flow's screens and its saved progress (SPEC 8.1). Pure apart from the three
 * sessionStorage helpers, which never throw (private mode, blocked storage).
 */

export { QUIZ_STORAGE_KEY, clearQuizProgress } from "./progress-storage";

export type AnswerValue = number | OptionKey;
/** Answers so far, by question id. */
export type QuizAnswers = Partial<Record<number, AnswerValue>>;

export type QuizScreen =
  | {
      kind: "question";
      question: Question;
      /** 1-based question number. */
      number: number;
      blockIndex: number;
      /** The last question of its block (a quiz_block_complete event follows it). */
      lastInBlock: boolean;
    }
  | { kind: "interstitial"; blockIndex: number; copy: string };

function blockIndexOf(block: BlockId): number {
  return BLOCKS.findIndex((b) => b.id === block);
}

/** One screen per question, with an interstitial before each block that has one. */
export function buildScreens(): QuizScreen[] {
  const screens: QuizScreen[] = [];
  QUESTIONS.forEach((question, index) => {
    const blockIndex = blockIndexOf(question.block);
    const previous = QUESTIONS[index - 1];
    const next = QUESTIONS[index + 1];
    const interstitial = BLOCKS[blockIndex]?.interstitial;
    if (index > 0 && previous?.block !== question.block && interstitial) {
      screens.push({ kind: "interstitial", blockIndex, copy: interstitial });
    }
    screens.push({ kind: "question", question, number: index + 1, blockIndex, lastInBlock: next?.block !== question.block });
  });
  return screens;
}

export const SCREENS: readonly QuizScreen[] = buildScreens();
export const LAST_SCREEN = SCREENS.length - 1;

export const INTRO_HEADING_ID = "quiz-intro-heading";

/** The id of the heading that takes focus when a screen opens. */
export function screenHeadingId(screen: QuizScreen): string {
  return screen.kind === "question" ? `quiz-q-${screen.question.id}` : `quiz-part-${BLOCKS[screen.blockIndex]?.id ?? screen.blockIndex}`;
}

export function isValidAnswer(question: Question, value: unknown): value is AnswerValue {
  if (question.kind === "likert") return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
  return typeof value === "string" && question.options.some((o) => o.key === value);
}

/** Keeps only valid answers to known questions. */
export function sanitizeAnswers(raw: unknown): QuizAnswers {
  const answers: QuizAnswers = {};
  if (!raw || typeof raw !== "object") return answers;
  const record = raw as Record<string, unknown>;
  for (const q of QUESTIONS) {
    const value = record[String(q.id)];
    if (isValidAnswer(q, value)) answers[q.id] = value;
  }
  return answers;
}

export function countAnswered(answers: QuizAnswers): number {
  return QUESTIONS.filter((q) => answers[q.id] !== undefined).length;
}

export function isComplete(answers: QuizAnswers): answers is Record<number, AnswerValue> {
  return countAnswered(answers) === QUESTIONS.length;
}

/** The screen of the first unanswered question, or the last question when every one is answered. */
export function firstUnansweredScreen(answers: QuizAnswers): number {
  const index = SCREENS.findIndex((s) => s.kind === "question" && answers[s.question.id] === undefined);
  return index === -1 ? LAST_SCREEN : index;
}

/** A stored position, kept no further than the first unanswered question. */
export function clampScreen(screen: unknown, answers: QuizAnswers): number {
  const max = firstUnansweredScreen(answers);
  if (typeof screen !== "number" || !Number.isInteger(screen) || screen < 0) return 0;
  return Math.min(screen, max);
}

/**
 * Where Back goes: the previous question, skipping the interstitial between blocks (so Back always
 * lands on an answer), or -1 for the intro.
 */
export function previousScreen(index: number): number {
  const current = SCREENS[index];
  if (!current) return -1;
  if (current.kind === "interstitial") return index - 1;
  let prev = index - 1;
  while (prev >= 0 && SCREENS[prev]?.kind === "interstitial") prev -= 1;
  return prev;
}

export interface StoredProgress {
  answers: QuizAnswers;
  /** Index into SCREENS. */
  screen: number;
}

export function parseStoredProgress(raw: string | null): StoredProgress | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { answers?: unknown; screen?: unknown } | null;
    if (!data || typeof data !== "object") return null;
    const answers = sanitizeAnswers(data.answers);
    return { answers, screen: clampScreen(data.screen, answers) };
  } catch {
    return null;
  }
}

export function serializeProgress(progress: StoredProgress): string {
  return JSON.stringify({ answers: progress.answers, screen: progress.screen });
}

export function readQuizProgress(): StoredProgress | null {
  try {
    return parseStoredProgress(window.sessionStorage.getItem(QUIZ_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeQuizProgress(progress: StoredProgress): void {
  try {
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, serializeProgress(progress));
  } catch {
    // Storage is full or blocked: the quiz still works, it just will not survive a refresh.
  }
}
