import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Tag } from "./Tag";

export type PathwayStepState = "done" | "current" | "upcoming";

export type PathwayMetaTone = "muted" | "brand" | "accent" | "success";

/** A meta Tag on a step: duration (`1 to 1.5 yrs`), cost (`Free`) or a prerequisite. A string is a muted Tag. */
export type PathwayMeta = string | { label: string; tone?: PathwayMetaTone };

export type PathwayProps = {
  /** PathwayStep elements, 3 to 6 of them, in order. */
  children: ReactNode;
  /**
   * `rail` (default): the vertical "How to get there" timeline on a dashed rail.
   * `columns`: the 3-up "How it works" strip, horizontal from 768px and stacked on the rail below.
   */
  layout?: "rail" | "columns";
  /** Accessible name for the list, such as "How to get there". */
  "aria-label"?: string;
  "aria-labelledby"?: string;
  className?: string;
};

/*
 * Columns layout: the bundle only defines the vertical rail, so from 768px the list becomes a grid and each
 * step's dashed rail turns horizontal, running from its circle to the next column (gap-6 = 24px; the rail
 * starts 8px after the 48px circle and stops 8px before the next one).
 */
const columnsClass = [
  "md:grid md:auto-cols-fr md:grid-flow-col md:gap-6",
  "md:[&>li]:grid-cols-1 md:[&>li]:content-start md:[&>li]:pb-0",
  "md:[&>li]:before:top-[23px] md:[&>li]:before:bottom-auto md:[&>li]:before:left-14 md:[&>li]:before:-right-4",
  "md:[&>li]:before:border-l-0 md:[&>li]:before:border-t-2 md:[&>li]:before:border-dashed md:[&>li]:before:border-line",
].join(" ");

/** The ordered list of PathwaySteps (`ol.vcc-pathway`) with the dashed rail. */
export function Pathway({ children, layout = "rail", className = "", ...aria }: PathwayProps) {
  return (
    <ol className={`vcc-pathway ${layout === "columns" ? columnsClass : ""} ${className}`.trim()} {...aria}>
      {children}
    </ol>
  );
}

export type PathwayStepProps = {
  /** Step number shown in the circle (replaced by a check when done; never replaced by other icons). */
  number: number;
  /** Starts with a verb and names the local institution. May contain a link to the institution's page. */
  title: ReactNode;
  /** One or two sentences. */
  body?: ReactNode;
  /** Tags for time and cost; state both on every step. */
  meta?: readonly PathwayMeta[];
  /** done (success circle with a check), current (accent circle; one step at most), upcoming (outlined). */
  state?: PathwayStepState;
  /** Heading level for the title. Defaults to h3 (steps usually sit under a band's h2). */
  titleAs?: "h3" | "h4" | "h5";
};

const stateClass: Record<PathwayStepState, string> = {
  done: "vcc-step--done",
  current: "vcc-step--current",
  upcoming: "",
};

const stateWords: Record<PathwayStepState, string> = {
  done: ", done",
  current: ", current step",
  upcoming: "",
};

/** One step in the pathway: a numbered circle on the rail, a title, a short body, and meta Tags. Render inside Pathway. */
export function PathwayStep({ number, title, body, meta, state = "upcoming", titleAs: Title = "h3" }: PathwayStepProps) {
  return (
    <li className={`vcc-step ${stateClass[state]}`.trim()} aria-current={state === "current" ? "step" : undefined}>
      <div className="vcc-step__num">
        {state === "done" ? (
          <Check aria-hidden="true" size={22} strokeWidth={3} />
        ) : (
          <span aria-hidden="true">{number}</span>
        )}
        <span className="sr-only">{`Step ${number}${stateWords[state]}`}</span>
      </div>
      {/* min-w-0 lets the grid's 1fr column shrink below its content, so a long Tag wraps instead of
          widening the step past a 320px viewport (WCAG 1.4.10). */}
      <div className="min-w-0">
        <Title className="vcc-step__title">{title}</Title>
        {body ? <p className="vcc-step__body">{body}</p> : null}
        {meta && meta.length > 0 ? (
          <div className="vcc-step__meta">
            {meta.map((item, i) => {
              const { label, tone = "muted" } = typeof item === "string" ? { label: item } : item;
              return (
                <Tag key={`${label}-${i}`} variant={tone}>
                  {label}
                </Tag>
              );
            })}
          </div>
        ) : null}
      </div>
    </li>
  );
}
