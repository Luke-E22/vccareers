import { describe, expect, it } from "vitest";
import { BLOCKS, QUESTIONS } from "@/lib/quiz/questions";
import { buildAnswers } from "@/lib/quiz/test-helpers";
import {
  LAST_SCREEN,
  SCREENS,
  clampScreen,
  firstUnansweredScreen,
  isComplete,
  parseStoredProgress,
  previousScreen,
  sanitizeAnswers,
  screenHeadingId,
  serializeProgress,
} from "./progress";

const indexOfQuestion = (id: number) => SCREENS.findIndex((s) => s.kind === "question" && s.question.id === id);

describe("quiz screens", () => {
  it("has one screen per question plus an interstitial before blocks 2 and 3", () => {
    expect(SCREENS.filter((s) => s.kind === "question")).toHaveLength(40);
    const interstitials = SCREENS.map((s, i) => [s, i] as const).filter(([s]) => s.kind === "interstitial");
    expect(interstitials).toHaveLength(2);
    expect(interstitials.map(([, i]) => i)).toEqual([indexOfQuestion(25) - 1, indexOfQuestion(33) - 1]);
    expect(interstitials.map(([s]) => (s.kind === "interstitial" ? s.copy : ""))).toEqual([BLOCKS[1]!.interstitial, BLOCKS[2]!.interstitial]);
    expect(LAST_SCREEN).toBe(41);
  });

  it("numbers questions 1 to 40 in order and marks the last of each block", () => {
    const questions = SCREENS.filter((s) => s.kind === "question");
    expect(questions.map((s) => s.number)).toEqual(QUESTIONS.map((_, i) => i + 1));
    expect(questions.filter((s) => s.lastInBlock).map((s) => s.question.id)).toEqual([24, 32, 40]);
  });

  it("gives every screen a unique heading id", () => {
    const ids = SCREENS.map(screenHeadingId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Back", () => {
  it("goes to the previous question, skipping interstitials, and to the intro from question 1", () => {
    expect(previousScreen(indexOfQuestion(1))).toBe(-1);
    expect(previousScreen(indexOfQuestion(2))).toBe(indexOfQuestion(1));
    expect(previousScreen(indexOfQuestion(25))).toBe(indexOfQuestion(24));
    expect(previousScreen(indexOfQuestion(25) - 1)).toBe(indexOfQuestion(24));
    expect(previousScreen(indexOfQuestion(33))).toBe(indexOfQuestion(32));
    expect(previousScreen(LAST_SCREEN)).toBe(indexOfQuestion(39));
  });
});

describe("saved progress", () => {
  it("round-trips answers and position", () => {
    const answers = { 1: 4, 2: 2, 3: 5 };
    expect(parseStoredProgress(serializeProgress({ answers, screen: 3 }))).toEqual({ answers, screen: 3 });
  });

  it("drops invalid answers and unknown questions", () => {
    expect(sanitizeAnswers({ 1: 6, 2: "3", 3: 3, 33: "E", 34: "E", 99: 1, 40: "a" })).toEqual({ 3: 3, 34: "E" });
    expect(sanitizeAnswers(null)).toEqual({});
    expect(sanitizeAnswers("x")).toEqual({});
  });

  it("never resumes past the first unanswered question", () => {
    const answers = { 1: 3, 2: 3 };
    expect(firstUnansweredScreen(answers)).toBe(indexOfQuestion(3));
    expect(clampScreen(30, answers)).toBe(indexOfQuestion(3));
    expect(clampScreen(1, answers)).toBe(1);
    expect(clampScreen(-1, answers)).toBe(0);
    expect(clampScreen("2", answers)).toBe(0);
  });

  it("can resume on an interstitial once its block is done", () => {
    const answers = Object.fromEntries(QUESTIONS.filter((q) => q.id <= 24).map((q) => [q.id, 3]));
    expect(clampScreen(indexOfQuestion(25) - 1, answers)).toBe(indexOfQuestion(25) - 1);
  });

  it("knows a complete answer set", () => {
    const all = buildAnswers();
    expect(isComplete(all)).toBe(true);
    expect(firstUnansweredScreen(all)).toBe(LAST_SCREEN);
    const { 40: _gone, ...missing } = all;
    expect(isComplete(missing)).toBe(false);
  });

  it("ignores garbage in storage", () => {
    for (const raw of [null, "", "{", "null", "[]", '"x"']) {
      const parsed = parseStoredProgress(raw);
      if (parsed) expect(parsed).toEqual({ answers: {}, screen: 0 });
    }
  });
});
