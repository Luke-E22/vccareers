"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { INTRO_HEADING_ID } from "./progress";

/** A school the taker is attributed to, as resolved on the server. */
export interface QuizSchool {
  code: string;
  name: string;
}

export interface QuizIntroProps {
  school: QuizSchool | null;
  onStart: () => void;
  /** Clears the school. The link also works without JavaScript (`/quiz?school=`). */
  onRemoveSchool: () => void;
}

/** What the results hold (results page: top 3 career types with county pay, then local employers). */
export const INTRO_WHAT_YOU_GET =
  "You'll see your top 3 career types, what they pay in Ventura County, and local employers who hire for them.";

/**
 * The intro screen (SPEC 8.1, brand patterns.md "Quiz"). A student sent straight here by a teacher
 * never sees home, so it says what they get and that it is anonymous (audit Q6). The caption under
 * Start rests on the privacy policy ("We never ask for your name, email, age or school"; "Your
 * results page has its own link") and links to it.
 */
export function QuizIntro({ school, onStart, onRemoveSchool }: QuizIntroProps) {
  function remove(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    onRemoveSchool();
  }

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <h1 id={INTRO_HEADING_ID} className="type-h1 text-ink focus-visible:[box-shadow:none]">
        Find careers that <span className="vcc-highlight">fit you</span>
      </h1>
      <div className="flex max-w-measure flex-col gap-2">
        <p className="type-body-lg text-ink-muted">40 quick questions. About 6 minutes. No account, no email.</p>
        <p className="type-body text-ink">{INTRO_WHAT_YOU_GET}</p>
      </div>
      <Button variant="accent" size="lg" onClick={onStart}>
        Start
      </Button>
      <p className="type-caption max-w-measure text-ink-muted" data-testid="quiz-privacy-caption">
        {/* The ::before grows the hit area to 44px without opening up the caption's line spacing. */}
        <Link
          href="/privacy"
          className="relative text-link underline underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-4 hover:no-underline"
        >
          We never ask your name
        </Link>
        . Your results get their own link you can share with a counselor.
      </p>
      {school ? (
        <p className="type-caption flex flex-wrap items-center justify-center gap-x-2 text-ink-muted">
          <span>Taking this for {school.name}.</span>
          <a href="/quiz?school=" onClick={remove} className="inline-flex min-h-11 items-center text-link underline">
            Not your school? Remove it
          </a>
        </p>
      ) : null}
    </div>
  );
}
