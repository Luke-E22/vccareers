"use client";

import { Button } from "@/components/ui/Button";
import { BLOCKS } from "@/lib/quiz/questions";
import { screenHeadingId, type QuizScreen } from "./progress";

type InterstitialScreen = Extract<QuizScreen, { kind: "interstitial" }>;

export interface InterstitialProps {
  screen: InterstitialScreen;
  onContinue: () => void;
  onBack: () => void;
}

/** The one-screen break between blocks (SPEC 8.1): an h2 from BLOCKS and a primary Keep going. */
export function Interstitial({ screen, onContinue, onBack }: InterstitialProps) {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col items-center gap-6 text-center">
        <p className="type-eyebrow text-ink-muted">
          Part {screen.blockIndex + 1} of {BLOCKS.length}
        </p>
        <h2 id={screenHeadingId(screen)} className="type-h2 text-ink focus-visible:[box-shadow:none]">
          {screen.copy}
        </h2>
        <Button variant="primary" onClick={onContinue}>
          Keep going
        </Button>
      </div>
      <div className="flex justify-start">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}
