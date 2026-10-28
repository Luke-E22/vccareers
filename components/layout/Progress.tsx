export interface ProgressProps {
  /** The current question, 1-based. Clamped to 1..total. */
  current: number;
  /** The number of questions. */
  total: number;
  /** Accessible name. Defaults to `Question {current} of {total}`. */
  label?: string;
  className?: string;
}

/**
 * The quiz progress bar (`.vcc-progress`): a `brand-tint` pill track with an `accent` fill whose width
 * transitions over 250ms (bundle.css; off under prefers-reduced-motion). Exposed as a `progressbar`
 * from 1 to total.
 */
export function Progress({ current, total, label, className = "" }: ProgressProps) {
  const max = Math.max(1, Math.round(total));
  const now = Math.min(max, Math.max(1, Math.round(current)));
  const percent = (now / max) * 100;

  return (
    <div
      className={`vcc-progress ${className}`}
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={max}
      aria-valuenow={now}
      // With a minimum of 1, screen readers would announce 3 of 10 as 22%; say the question instead.
      aria-valuetext={`Question ${now} of ${max}`}
      aria-label={label ?? `Question ${now} of ${max}`}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}
