"use client";

import { useEffect, useRef, useState } from "react";
import { Progress } from "@/components/layout/Progress";
import { Button } from "@/components/ui/Button";
import { LikertScale, type LikertValue } from "@/components/ui/LikertScale";
import { QuizOptionGroup, type QuizOptionItem, type QuizOptionKey, type SelectSource } from "@/components/ui/QuizOption";
import { BLOCKS, QUESTION_COUNT } from "@/lib/quiz/questions";
import { screenHeadingId, type AnswerValue, type QuizScreen } from "./progress";

type QuestionScreenData = Extract<QuizScreen, { kind: "question" }>;

/**
 * Answers are ignored for this long after a question appears (audit Q18). The intro's Start Button
 * sits over option 3 of question 1, and the next question's options sit where the last tap landed,
 * so the second tap of a double tap would otherwise answer a question nobody has read. Back is not
 * guarded.
 */
export const ANSWER_GUARD_MS = 300;

/** The line above every Interests statement (audit Q7); it pairs with the scale's "Sounds good". */
export const INTERESTS_STEM = "How does this sound?";

export interface QuestionScreenProps {
  screen: QuestionScreenData;
  value: AnswerValue | undefined;
  onAnswer: (value: AnswerValue, source: SelectSource) => void;
  onBack: () => void;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Number keys on a multiple-choice question: 1 picks A, 2 picks B, and so on. Letters are handled
 * by QuizOptionGroup itself; this only adds digits so the same keys work on every screen.
 */
function useDigitShortcuts(options: readonly QuizOptionItem[] | null, onPick: (key: QuizOptionKey) => void) {
  const latest = useRef({ options, onPick });
  useEffect(() => {
    latest.current = { options, onPick };
  });
  const active = options !== null;
  useEffect(() => {
    if (!active) return;
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditable(event.target)) return;
      const option = /^[1-5]$/.test(event.key) ? latest.current.options?.[Number(event.key) - 1] : undefined;
      if (!option) return;
      event.preventDefault();
      latest.current.onPick(option.key);
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [active]);
}

// A heading that receives focus programmatically (tabindex -1) is not a control, so it gets no ring.
const headingFocus = "focus-visible:[box-shadow:none]";

/**
 * Whether the question with this id has been on screen for ANSWER_GUARD_MS. The ref is what handlers
 * read (it flips in the same tick as the timer); the state only marks the screen with
 * `data-answers-ready` for tests. Keyed by id, so it also holds if the screen is reused for another
 * question rather than remounted.
 */
function useAnswerGuard(questionId: number) {
  const readyFor = useRef<number | null>(null);
  const [readyState, setReadyState] = useState<number | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      readyFor.current = questionId;
      setReadyState(questionId);
    }, ANSWER_GUARD_MS);
    return () => window.clearTimeout(timer);
  }, [questionId]);
  return { isReady: () => readyFor.current === questionId, ready: readyState === questionId };
}

/** One question (SPEC 8.1): meta line, progress bar, the statement or prompt, its answers, Back. */
export function QuestionScreen({ screen, value, onAnswer, onBack }: QuestionScreenProps) {
  const { question, number } = screen;
  const headingId = screenHeadingId(screen);
  const blockName = BLOCKS[screen.blockIndex]?.name ?? "";
  const options: QuizOptionItem[] | null =
    question.kind === "choice" ? question.options.map((o) => ({ key: o.key, label: o.label, hint: o.hint })) : null;
  const guard = useAnswerGuard(question.id);

  function answer(next: AnswerValue, source: SelectSource) {
    if (!guard.isReady()) return;
    onAnswer(next, source);
  }

  useDigitShortcuts(options, (key) => answer(key, "shortcut"));

  return (
    <div className="flex flex-col gap-6" data-answers-ready={guard.ready ? "" : undefined}>
      <div className="flex flex-col gap-4">
        <p className="type-eyebrow flex justify-between gap-4 text-ink-muted">
          <span>
            Question {number} of {QUESTION_COUNT}
          </span>
          <span>{blockName}</span>
        </p>
        <Progress current={number} total={QUESTION_COUNT} />
      </div>

      {question.kind === "likert" ? (
        <div className="flex flex-col gap-2">
          {question.block === "interests" ? <p className="type-body text-ink-muted">{INTERESTS_STEM}</p> : null}
          <LikertScale
            statement={question.statement}
            statementId={headingId}
            value={typeof value === "number" ? (value as LikertValue) : null}
            onChange={(next, source) => answer(next, source)}
            autoKeyboard
            className="[&_h2:focus-visible]:[box-shadow:none]"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <h2 id={headingId} className={`type-h2 text-ink ${headingFocus}`}>
            {question.prompt}
          </h2>
          <QuizOptionGroup
            options={options ?? []}
            value={typeof value === "string" ? (value as QuizOptionKey) : null}
            onChange={(key, source) => answer(key, source)}
            labelledBy={headingId}
            autoKeyboard
          />
        </div>
      )}

      <div className="flex justify-start">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
