// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const save = vi.hoisted(() => vi.fn());
const tracked = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/quiz/actions", () => ({ saveQuizSession: save }));
vi.mock("@/lib/analytics", () => ({ track: tracked }));

import { BLOCKS, QUESTIONS } from "@/lib/quiz/questions";
import { encodeLocalSessionId } from "@/lib/quiz/session-id";
import { buildAnswers } from "@/lib/quiz/test-helpers";
import { QUIZ_STORAGE_KEY, SCREENS } from "./progress";
import { ADVANCE_DELAY_MS, QuizFlow } from "./QuizFlow";

/** A fictional school: test data only. */
const SCHOOL = { code: "example-high", name: "Example High School" };

function headingFor(index: number) {
  const q = QUESTIONS[index]!;
  return screen.getByRole("heading", { level: 2, name: q.kind === "likert" ? q.statement : q.prompt });
}

function press(key: string) {
  fireEvent.keyDown(document.body, { key });
  act(() => {
    vi.advanceTimersByTime(ADVANCE_DELAY_MS);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  document.cookie = "vcc_school=; Path=/; Max-Age=0";
  router.push.mockReset();
  router.replace.mockReset();
  save.mockReset();
  tracked.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("QuizFlow", () => {
  it("shows the intro, with no school caption by default", () => {
    render(<QuizFlow school={null} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find careers that fit you");
    expect(screen.getByText("40 quick questions. About 6 minutes. No account, no email.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.queryByText(/Taking this for/)).toBeNull();
  });

  it("names the school and removes it with the link", () => {
    document.cookie = "vcc_school=example-high; Path=/";
    render(<QuizFlow school={SCHOOL} />);
    expect(screen.getByText("Taking this for Example High School.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Not your school? Remove it" }));
    expect(screen.queryByText(/Taking this for/)).toBeNull();
    expect(document.cookie).not.toMatch(/vcc_school=example-high/);
    expect(router.replace).toHaveBeenCalledWith("/quiz", { scroll: false });
  });

  it("stores the school from ?school= in the cookie", () => {
    render(<QuizFlow school={SCHOOL} rememberSchool />);
    expect(document.cookie).toMatch(/vcc_school=example-high/);
  });

  it("Start opens question 1, focuses its heading and announces progress", () => {
    render(<QuizFlow school={SCHOOL} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(tracked).toHaveBeenCalledWith("quiz_start", { has_school_code: true });
    expect(headingFor(0)).toHaveFocus();
    expect(screen.getByText("Question 1 of 40")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    expect(document.querySelector("[aria-live=polite]")).toHaveTextContent("Question 1 of 40, Interests.");
    // The intro's h1 is gone; the page still has exactly one h1.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Career quiz");
  });

  it("a number key answers and moves on after 250ms, and progress is saved", () => {
    render(<QuizFlow school={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.keyDown(document.body, { key: "4" });
    expect(screen.getByRole("radio", { name: "4, Sounds good" })).toHaveAttribute("aria-checked", "true");
    act(() => {
      vi.advanceTimersByTime(ADVANCE_DELAY_MS - 1);
    });
    expect(headingFor(0)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(headingFor(1)).toHaveFocus();
    expect(JSON.parse(window.sessionStorage.getItem(QUIZ_STORAGE_KEY)!)).toEqual({ answers: { 1: 4 }, screen: 1 });
  });

  it("resumes saved progress on load", () => {
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers: { 1: 2, 2: 5 }, screen: 2 }));
    render(<QuizFlow school={null} />);
    expect(headingFor(2)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(headingFor(1)).toHaveFocus();
    expect(screen.getByRole("radio", { name: "5, Sounds great" })).toHaveAttribute("aria-checked", "true");
  });

  it("?retake clears saved progress and starts at the intro", () => {
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers: { 1: 2 }, screen: 1 }));
    render(<QuizFlow school={null} restart />);
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(window.sessionStorage.getItem(QUIZ_STORAGE_KEY)).toBeNull();
    expect(router.replace).toHaveBeenCalledWith("/quiz", { scroll: false });
  });

  it("shows the interstitial between blocks with Keep going", () => {
    const answers = Object.fromEntries(QUESTIONS.filter((q) => q.id <= 23).map((q) => [q.id, 3]));
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers, screen: 23 }));
    render(<QuizFlow school={null} />);
    press("5");
    const interstitial = screen.getByRole("heading", { level: 2, name: BLOCKS[1]!.interstitial! });
    expect(interstitial).toHaveFocus();
    expect(tracked).toHaveBeenCalledWith("quiz_block_complete", { block: "interests" });
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(headingFor(24)).toHaveFocus();
  });

  it("multiple-choice questions take letters and digits", () => {
    const answers = Object.fromEntries(QUESTIONS.filter((q) => q.id <= 32).map((q) => [q.id, 3]));
    const q33 = SCREENS.findIndex((s) => s.kind === "question" && s.question.id === 33);
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers, screen: q33 }));
    render(<QuizFlow school={null} />);
    press("c");
    expect(headingFor(33)).toHaveFocus();
    press("2");
    expect(headingFor(34)).toHaveFocus();
    const stored = JSON.parse(window.sessionStorage.getItem(QUIZ_STORAGE_KEY)!);
    expect(stored.answers[33]).toBe("C");
    expect(stored.answers[34]).toBe("B");
  });

  it("the last answer saves, tracks completion, clears progress and opens the results", async () => {
    const answers = buildAnswers();
    const { 40: _last, ...first39 } = answers;
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers: first39, screen: SCREENS.length - 1 }));
    save.mockResolvedValue({ id: "11111111-2222-4333-8444-555555555555", topSlug: "electrician" });
    render(<QuizFlow school={SCHOOL} />);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: String(answers[40]).toLowerCase() });
      await vi.advanceTimersByTimeAsync(ADVANCE_DELAY_MS);
    });
    expect(save).toHaveBeenCalledWith({ answers, schoolCode: "example-high" });
    expect(tracked).toHaveBeenCalledWith("quiz_complete", { top_slug: "electrician", has_school_code: true });
    expect(router.push).toHaveBeenCalledWith("/quiz/results/11111111-2222-4333-8444-555555555555");
    expect(window.sessionStorage.getItem(QUIZ_STORAGE_KEY)).toBeNull();
  });

  it("falls back to a local id when the save throws", async () => {
    const answers = buildAnswers();
    const { 40: _last, ...first39 } = answers;
    window.sessionStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify({ answers: first39, screen: SCREENS.length - 1 }));
    save.mockRejectedValue(new Error("offline"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<QuizFlow school={null} />);
    await act(async () => {
      fireEvent.keyDown(document.body, { key: String(answers[40]).toLowerCase() });
      await vi.advanceTimersByTimeAsync(ADVANCE_DELAY_MS);
    });
    await vi.waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(router.push).toHaveBeenCalledWith(`/quiz/results/${encodeLocalSessionId(answers)}`);
    expect(tracked).toHaveBeenCalledWith("quiz_complete", { top_slug: "unknown", has_school_code: false });
    error.mockRestore();
  });
});
