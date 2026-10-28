"use client";

import { useId, useState, type ReactNode } from "react";
import { Progress } from "@/components/layout/Progress";
import { QuizOption, QuizOptionGroup, type QuizOptionItem, type QuizOptionKey } from "@/components/ui/QuizOption";

/** The options from brand/components/QuizOption/preview.html. */
const OPTIONS: readonly QuizOptionItem[] = [
  { key: "A", label: "Building or fixing something with my hands", hint: "Trades, manufacturing, field work" },
  { key: "B", label: "Helping people one on one", hint: "Healthcare, education, public service" },
  { key: "C", label: "Solving problems on a screen", hint: "Tech, data, design, finance" },
];

/** The QuizOption preview, live: meta line, progress, the question and a radiogroup starting on B. */
export function QuizOptionDemo() {
  const headingId = useId();
  const [value, setValue] = useState<QuizOptionKey | null>("B");

  return (
    <div className="flex max-w-quiz flex-col gap-4 p-6">
      <div className="type-eyebrow flex justify-between text-ink-muted">
        <span>Question 3 of 10</span>
        <span>About 2 min left</span>
      </div>
      <Progress current={3} total={10} />
      <h3 id={headingId} className="type-h2 mt-1 mb-2 text-ink">
        On a good day at work, you are mostly
      </h3>
      <QuizOptionGroup options={OPTIONS} value={value} onChange={(key) => setValue(key)} labelledBy={headingId} />
    </div>
  );
}

function noop() {}

type TileSpecimen = {
  caption: ReactNode;
  checked: boolean;
  /** Utilities that force a state on the tile (literal strings so Tailwind generates them). */
  force: string;
  hint?: boolean;
};

const TILE_SPECIMENS: TileSpecimen[] = [
  { caption: "Rest", checked: false, force: "", hint: true },
  { caption: "Hover: line-strong border", checked: false, force: "[&_button]:border-line-strong", hint: true },
  { caption: "Selected: brand-tint fill, sticker lift, key fills brand", checked: true, force: "", hint: true },
  {
    caption: "Focus, not selected: the two-ring focus",
    checked: false,
    force: "[&_button]:outline-2 [&_button]:outline-offset-2 [&_button]:outline-focus",
    hint: true,
  },
  {
    caption: "Focus, selected: the ring is an outline so it survives the lift",
    checked: true,
    force: "[&_button]:outline-2 [&_button]:outline-offset-2 [&_button]:outline-focus",
    hint: true,
  },
  { caption: "Without a hint", checked: false, force: "", hint: false },
];

/** Static tiles in each state. Rendered inside an inert wrapper by the page. */
export function QuizOptionSpecimens() {
  const option = OPTIONS[1] ?? { key: "B" as const, label: "Helping people one on one" };
  return (
    <div className="grid max-w-quiz gap-6">
      {TILE_SPECIMENS.map((specimen, index) => (
        <figure key={index} className="flex flex-col gap-2">
          <div role="radiogroup" aria-label={`Specimen ${index + 1}`} className={specimen.force}>
            <QuizOption
              optionKey={option.key}
              label={option.label}
              hint={specimen.hint ? option.hint : undefined}
              checked={specimen.checked}
              tabIndex={-1}
              onSelect={noop}
            />
          </div>
          <figcaption className="type-caption text-ink-muted">{specimen.caption}</figcaption>
        </figure>
      ))}
    </div>
  );
}
