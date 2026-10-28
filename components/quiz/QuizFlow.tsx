"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveQuizSession } from "@/app/quiz/actions";
import { Button } from "@/components/ui/Button";
import type { SelectSource } from "@/components/ui/QuizOption";
import { track } from "@/lib/analytics";
import { BLOCKS, QUESTION_COUNT, type BlockId } from "@/lib/quiz/questions";
import { Interstitial } from "./Interstitial";
import { QuestionScreen } from "./QuestionScreen";
import { QuizIntro, type QuizSchool } from "./QuizIntro";
import {
  INTRO_HEADING_ID,
  LAST_SCREEN,
  SCREENS,
  clearQuizProgress,
  firstUnansweredScreen,
  isComplete,
  previousScreen,
  readQuizProgress,
  screenHeadingId,
  writeQuizProgress,
  type AnswerValue,
  type QuizAnswers,
} from "./progress";
import { forgetSchoolCookie, rememberSchoolCookie } from "./school-cookie";

/** Selecting an answer moves on after this long, so the choice is seen (brand Motion). */
export const ADVANCE_DELAY_MS = 250;

export interface QuizFlowProps {
  /** The active school from ?school= or the vcc_school cookie, resolved on the server. */
  school: QuizSchool | null;
  /** The school came from ?school= and the cookie does not hold it yet: store it. */
  rememberSchool?: boolean;
  /** The page was opened as /quiz?school= (the remove link without JavaScript): clear the cookie. */
  forgetSchool?: boolean;
  /** /quiz?retake: clear saved progress and start at the intro. */
  restart?: boolean;
}

type Status = "idle" | "saving" | "error";

/**
 * The quiz (SPEC 8.1): intro, 40 questions in three blocks with an interstitial between blocks,
 * then saveQuizSession and the results page. Progress lives in sessionStorage, so a refresh keeps
 * the question and the answers. Focus moves to each new screen's heading and a polite live region
 * says where you are.
 */
export function QuizFlow({ school: initialSchool, rememberSchool = false, forgetSchool = false, restart = false }: QuizFlowProps) {
  const router = useRouter();
  const [school, setSchool] = useState<QuizSchool | null>(initialSchool);
  const [phase, setPhase] = useState<"intro" | "quiz">("intro");
  const [screenIndex, setScreenIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [status, setStatus] = useState<Status>("idle");

  const rootRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const focusPending = useRef(false);
  const initialized = useRef(false);
  const blocksTracked = useRef(new Set<BlockId>());
  const startCounted = useRef(false);

  function clearTimer() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }

  // Once on mount: settle the school cookie and the URL, then resume saved progress.
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    // Marks the flow as interactive (hydrated), for tests and for styling hooks.
    rootRef.current?.setAttribute("data-quiz-ready", "");
    if (forgetSchool) forgetSchoolCookie();
    if (rememberSchool && initialSchool) rememberSchoolCookie(initialSchool.code);
    // Drop ?school= and ?retake from the address bar. A kept school is in the cookie by now.
    if (forgetSchool || restart) router.replace("/quiz", { scroll: false });
    if (restart) {
      clearQuizProgress();
      return;
    }
    const saved = readQuizProgress();
    if (saved && Object.keys(saved.answers).length > 0) {
      setAnswers(saved.answers);
      setScreenIndex(saved.screen);
      setPhase("quiz");
    }
  }, [forgetSchool, rememberSchool, initialSchool, restart, router]);

  useEffect(() => clearTimer, []);

  useEffect(() => {
    if (phase === "quiz") writeQuizProgress({ answers, screen: screenIndex });
  }, [phase, answers, screenIndex]);

  // Move focus to the new screen's heading after a user action (not on first load or resume).
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    const current = SCREENS[screenIndex];
    const id = phase === "intro" || !current ? INTRO_HEADING_ID : screenHeadingId(current);
    const heading = document.getElementById(id);
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
  }, [phase, screenIndex]);

  function goTo(index: number) {
    clearTimer();
    focusPending.current = true;
    setScreenIndex(index);
  }

  function start() {
    track("quiz_start", { has_school_code: Boolean(school) });
    // Counts the start for the admin completion rate (app/api/quiz/start): the school code or
    // nothing, never anything about the taker. Once per page load; resuming saved progress skips it.
    if (!startCounted.current) {
      startCounted.current = true;
      try {
        navigator.sendBeacon?.("/api/quiz/start", JSON.stringify(school ? { school: school.code } : {}));
      } catch {
        // Counting must never block the quiz.
      }
    }
    clearTimer();
    focusPending.current = true;
    setScreenIndex(0);
    setPhase("quiz");
  }

  function removeSchool() {
    forgetSchoolCookie();
    setSchool(null);
    router.replace("/quiz", { scroll: false });
  }

  function back() {
    if (status === "saving") return;
    clearTimer();
    setStatus("idle");
    const prev = previousScreen(screenIndex);
    if (prev < 0) {
      focusPending.current = true;
      setPhase("intro");
      return;
    }
    goTo(prev);
  }

  async function finish(final: QuizAnswers) {
    if (!isComplete(final)) {
      goTo(firstUnansweredScreen(final));
      return;
    }
    setStatus("saving");
    let id: string | null = null;
    let topSlug: string | null = null;
    try {
      const saved = await saveQuizSession({ answers: final, schoolCode: school?.code ?? null });
      id = saved.id;
      topSlug = saved.topSlug;
    } catch (err) {
      // SPEC 8.1: if saving fails, still show results. A local id carries the answers.
      console.error("saveQuizSession failed; showing results from a local id", err);
      try {
        const { encodeLocalSessionId } = await import("@/lib/quiz/session-id");
        id = encodeLocalSessionId(final);
      } catch {
        id = null;
      }
    }
    if (!id) {
      setStatus("error");
      return;
    }
    track("quiz_complete", { top_slug: topSlug ?? "unknown", has_school_code: Boolean(school) });
    clearQuizProgress();
    router.push(`/quiz/results/${id}`);
  }

  function advance(index: number, next: QuizAnswers) {
    const screen = SCREENS[index];
    if (screen?.kind === "question" && screen.lastInBlock && !blocksTracked.current.has(screen.question.block)) {
      blocksTracked.current.add(screen.question.block);
      track("quiz_block_complete", { block: screen.question.block });
    }
    if (index >= LAST_SCREEN) {
      void finish(next);
      return;
    }
    goTo(index + 1);
  }

  function answer(index: number, value: AnswerValue, source: SelectSource) {
    if (status === "saving") return;
    const screen = SCREENS[index];
    if (screen?.kind !== "question") return;
    const next = { ...answers, [screen.question.id]: value };
    setAnswers(next);
    setStatus("idle");
    // Arrow keys move the selection; Enter, Space, a click or a shortcut key confirms and moves on.
    if (source === "arrow") return;
    clearTimer();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      advance(index, next);
    }, ADVANCE_DELAY_MS);
  }

  const screen = SCREENS[screenIndex];
  let announcement = "";
  if (status === "saving") announcement = "Getting your results.";
  else if (phase === "quiz" && screen?.kind === "question") {
    announcement = `Question ${screen.number} of ${QUESTION_COUNT}, ${BLOCKS[screen.blockIndex]?.name ?? ""}.`;
  } else if (phase === "quiz" && screen?.kind === "interstitial") {
    announcement = `Part ${screen.blockIndex + 1} of ${BLOCKS.length}.`;
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      {phase === "intro" || !screen ? (
        <QuizIntro school={school} onStart={start} onRemoveSchool={removeSchool} />
      ) : (
        <div inert={status === "saving"} className={status === "saving" ? "opacity-45" : undefined}>
          {/* The page keeps one h1 once the intro's goes away; each screen's own heading is an h2. */}
          <h1 className="sr-only">Career quiz</h1>
          {screen.kind === "question" ? (
            <QuestionScreen
              key={screen.question.id}
              screen={screen}
              value={answers[screen.question.id]}
              onAnswer={(value, source) => answer(screenIndex, value, source)}
              onBack={back}
            />
          ) : (
            <Interstitial
              key={`part-${screen.blockIndex}`}
              screen={screen}
              onContinue={() => goTo(screenIndex + 1)}
              onBack={back}
            />
          )}
        </div>
      )}

      {status === "saving" ? (
        <p className="type-body text-ink-muted" aria-hidden="true">
          Getting your results.
        </p>
      ) : null}
      {status === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="type-body text-danger">We could not get your results. Check your connection and try again.</p>
          <Button variant="primary" onClick={() => void finish(answers)}>
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  );
}
