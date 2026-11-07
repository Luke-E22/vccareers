import type { ReactNode } from "react";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";

export const CAREERS_QUIZ_BAND_ID = "careers-quiz";

/** The ground after a band on `tone`: surface and surface-warm alternate, never two warm in a row. */
export function toneAfter(tone: BandTone): BandTone {
  return tone === "warm" ? "surface" : "warm";
}

export interface CareersQuizBandProps {
  /** The ground; pass toneAfter(the previous band's tone). */
  tone: BandTone;
  /** What closes the page under the call to action: the O*NET credit line. */
  children?: ReactNode;
}

/**
 * The closing band on the career types index and every career type page (audit Q5): career pages
 * are where search sends people, and on a phone they run past 10,000px, so the quiz is offered
 * again at the end. A primary (brand) Button: the header's `Take the quiz` is the page's one accent.
 * The copy repeats only what the quiz is (SPEC 8: 40 questions, about six minutes, no account).
 */
export function CareersQuizBand({ tone, children }: CareersQuizBandProps) {
  return (
    <Band tone={tone} id={CAREERS_QUIZ_BAND_ID} aria-labelledby="careers-quiz-title">
      <SectionHeader
        id="careers-quiz-title"
        eyebrow="Not sure yet"
        title="See which careers fit you"
        intro="40 quick questions. About 6 minutes. No account, no email. You'll see your top career types and the employers here who hire for them."
      />
      <div>
        <Button href="/quiz" variant="primary">
          Take the quiz
        </Button>
      </div>
      {children}
    </Band>
  );
}
