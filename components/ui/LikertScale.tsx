"use client";

import { useId } from "react";
import { radioFocusRing, useRovingRadioGroup, type SelectSource } from "./QuizOption";

export type LikertValue = 1 | 2 | 3 | 4 | 5;

/**
 * The five scale labels, exactly as in brand/components/LikertScale/preview.html. They never change
 * between questions and never use agree/disagree wording (SPEC section 8.2, LikertScale README).
 */
export const LIKERT_LABELS: Readonly<Record<LikertValue, string>> = {
  1: "Not for me",
  2: "Probably not",
  3: "Maybe",
  4: "Sounds good",
  5: "Sounds great",
};

const VALUES: readonly LikertValue[] = [1, 2, 3, 4, 5];

export interface LikertScaleProps {
  /** An activity phrased as something you'd do, under 70 characters. */
  statement: string;
  /** id for the statement heading; the scale is labelled by it. Generated when omitted. */
  statementId?: string;
  /** The selected point 1 to 5, or null when unanswered. */
  value: LikertValue | null | undefined;
  /**
   * Called on every selection, including re-selecting the current value. The quiz page owns the
   * 250ms auto-advance; `source` tells it how the answer was picked.
   */
  onChange: (value: LikertValue, source: SelectSource) => void;
  /** Heading level for the statement. Defaults to 2 (one statement per screen). */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
  /** Bind the 1 to 5 shortcuts on the whole document, not only while focus is inside the scale. */
  autoKeyboard?: boolean;
  className?: string;
}

/**
 * One quiz statement with a five-point scale from `Not for me` to `Sounds great`, for the Interests and
 * Work style blocks. A `radiogroup` labelled by the statement; number keys 1 to 5 and arrow keys select.
 * Under 480px the word labels hide (bundle.css) and the end labels under the scale carry the meaning.
 */
export function LikertScale({
  statement,
  statementId,
  value,
  onChange,
  headingLevel = 2,
  autoKeyboard = false,
  className = "",
}: LikertScaleProps) {
  const generatedId = useId();
  const headingId = statementId ?? `${generatedId}-statement`;
  const Heading = `h${headingLevel}` as const;

  const radio = useRovingRadioGroup<LikertValue>({
    keys: VALUES,
    value,
    onChange,
    shortcut: (eventKey) => VALUES.find((v) => String(v) === eventKey),
    autoKeyboard,
  });

  return (
    <div className={`vcc-likert ${className}`}>
      <Heading className="vcc-likert__statement" id={headingId}>
        {statement}
      </Heading>
      <div
        ref={radio.groupRef}
        className="vcc-likert__scale"
        role="radiogroup"
        aria-labelledby={headingId}
        onKeyDown={radio.onKeyDown}
      >
        {VALUES.map((point, index) => (
          <button
            key={point}
            ref={radio.itemRef(index)}
            type="button"
            role="radio"
            aria-checked={index === radio.checkedIndex}
            // The word label is display:none under 480px, so the name is set here to keep it on small screens.
            aria-label={`${point}, ${LIKERT_LABELS[point]}`}
            aria-keyshortcuts={String(point)}
            tabIndex={index === radio.tabbableIndex ? 0 : -1}
            onClick={() => radio.select(index, "activate", false)}
            className={`vcc-likert__opt rounded-lg ${radioFocusRing}`}
          >
            <b>{point}</b>
            <small>{LIKERT_LABELS[point]}</small>
          </button>
        ))}
      </div>
      <div className="vcc-likert__ends" aria-hidden="true">
        <span>{LIKERT_LABELS[1]}</span>
        <span>{LIKERT_LABELS[5]}</span>
      </div>
    </div>
  );
}
