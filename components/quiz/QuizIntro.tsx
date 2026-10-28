"use client";

import type { MouseEvent } from "react";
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

/** The intro screen (SPEC 8.1, brand patterns.md "Quiz"). */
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
      <p className="type-body-lg max-w-measure text-ink-muted">40 quick questions. About 6 minutes. No account, no email.</p>
      <Button variant="accent" size="lg" onClick={onStart}>
        Start
      </Button>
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
