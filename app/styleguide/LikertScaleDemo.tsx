"use client";

import { useState, type ReactNode } from "react";
import { Progress } from "@/components/layout/Progress";
import { LikertScale, type LikertValue } from "@/components/ui/LikertScale";

const STATEMENT = "Figure out why a machine stopped working";

/** The LikertScale preview, live: meta line, progress at 14 of 40, and the scale starting on 4. */
export function LikertScaleDemo() {
  const [value, setValue] = useState<LikertValue | null>(4);

  return (
    <div className="flex max-w-quiz flex-col gap-4 p-6">
      <div className="type-eyebrow flex justify-between text-ink-muted">
        <span>Question 14 of 40</span>
        <span>Interests</span>
      </div>
      <Progress current={14} total={40} />
      <LikertScale statement={STATEMENT} value={value} onChange={(next) => setValue(next)} headingLevel={3} />
    </div>
  );
}

function noop() {}

type ScaleSpecimen = {
  caption: ReactNode;
  value: LikertValue | null;
  /** Utilities that force a state on one point (literal strings so Tailwind generates them). */
  force: string;
};

const SCALE_SPECIMENS: ScaleSpecimen[] = [
  { caption: "Unanswered: every point at rest", value: null, force: "" },
  { caption: "Hover on 2: line-strong border", value: null, force: "[&_button:nth-child(2)]:border-line-strong" },
  {
    caption: "Focus on 1, unanswered: the two-ring focus",
    value: null,
    force: "[&_button:nth-child(1)]:outline-2 [&_button:nth-child(1)]:outline-offset-2 [&_button:nth-child(1)]:outline-focus",
  },
  {
    caption: "Selected 5 with focus: brand-tint fill, sticker lift, number in brand-deep, outline ring",
    value: 5,
    force: "[&_button:nth-child(5)]:outline-2 [&_button:nth-child(5)]:outline-offset-2 [&_button:nth-child(5)]:outline-focus",
  },
];

/** Static scales in each state. Rendered inside an inert wrapper by the page. */
export function LikertScaleSpecimens() {
  return (
    <div className="grid max-w-quiz gap-8">
      {SCALE_SPECIMENS.map((specimen, index) => (
        <figure key={index} className="flex flex-col gap-2">
          <LikertScale
            statement={STATEMENT}
            value={specimen.value}
            onChange={noop}
            headingLevel={4}
            className={specimen.force}
          />
          <figcaption className="type-caption text-ink-muted">{specimen.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}
