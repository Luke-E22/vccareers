import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./questions";
import {
  LOCAL_SESSION_ID_LENGTH,
  LOCAL_SESSION_PREFIX,
  decodeLocalSessionId,
  encodeLocalSessionId,
  isLocalSessionId,
} from "./session-id";
import { buildAnswers, randomAnswerSets } from "./test-helpers";

describe("local session ids", () => {
  it("are l1- plus one character per question: 43 characters", () => {
    expect(LOCAL_SESSION_PREFIX).toBe("l1-");
    expect(LOCAL_SESSION_ID_LENGTH).toBe(43);
    const id = encodeLocalSessionId(buildAnswers());
    expect(id).toHaveLength(43);
    expect(id).toMatch(/^l1-[1-5]{32}[A-E]{8}$/);
  });

  it("put digits for questions 1 to 32 and letters for 33 to 40, in order", () => {
    const answers = buildAnswers({ interests: { r: 1, i: 2, a: 3, s: 4, e: 5, c: 1 }, workStyle: { 25: 5, 32: 2 }, practical: { 33: "D", 34: "E", 40: "B" } });
    const id = encodeLocalSessionId(answers);
    QUESTIONS.forEach((q, index) => {
      expect(id[3 + index]).toBe(String(answers[q.id]));
    });
  });

  it("round-trip every answer set: 43 characters and the same answers back", () => {
    let count = 0;
    for (const answers of randomAnswerSets(2000, 7)) {
      const id = encodeLocalSessionId(answers);
      expect(id).toHaveLength(43);
      expect(isLocalSessionId(id)).toBe(true);
      expect(decodeLocalSessionId(id)).toEqual(answers);
      count += 1;
    }
    expect(count).toBe(2000);
  });

  it("round-trip every option of every multiple-choice question and every Likert point", () => {
    for (const q of QUESTIONS) {
      const values = q.kind === "likert" ? [1, 2, 3, 4, 5] : q.options.map((o) => o.key);
      for (const value of values) {
        const answers = { ...buildAnswers(), [q.id]: value };
        expect(decodeLocalSessionId(encodeLocalSessionId(answers))).toEqual(answers);
      }
    }
  });

  it("encode refuses incomplete or out-of-range answers", () => {
    const answers = buildAnswers();
    const { 40: _dropped, ...missing } = answers;
    expect(() => encodeLocalSessionId(missing)).toThrow();
    expect(() => encodeLocalSessionId({ ...answers, 1: 6 })).toThrow();
    expect(() => encodeLocalSessionId({ ...answers, 33: "E" })).toThrow();
  });

  it("decode returns null for anything that is not a valid local id", () => {
    const good = encodeLocalSessionId(buildAnswers());
    const bad: unknown[] = [
      "",
      "l1-",
      good.slice(0, -1),
      `${good}A`,
      good.replace(/^l1-/, "l2-"),
      good.replace(/^l1-/, "L1-"),
      `l1-6${good.slice(4)}`, // Likert 6
      `l1-0${good.slice(4)}`, // Likert 0
      `${good.slice(0, 35)}1${good.slice(36)}`, // a digit where Q33 needs a letter
      `${good.slice(0, 34)}A${good.slice(35)}`, // a letter where Q32 needs a digit
      `${good.slice(0, 35)}E${good.slice(36)}`, // Q33 has only A to D
      `${good.slice(0, 35)}a${good.slice(36)}`, // lowercase option
      "00000000-0000-4000-8000-000000000000",
      " " + good,
      null,
      undefined,
      42,
      {},
    ];
    for (const id of bad) expect(decodeLocalSessionId(id), String(id)).toBeNull();
  });
});
