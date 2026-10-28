import type { ReactNode } from "react";
import { Container } from "@/components/layout/Container";

/*
 * Forced states. bundle.css has no state classes, so the specimens below reproduce :hover and
 * :focus-visible with the same values as utilities. Every value is a token.
 */

/** The two-ring focus from SPEC section 4 on a light ground. */
export const FORCED_RING = "[box-shadow:0_0_0_2px_var(--surface),0_0_0_4px_var(--focus)]";
/** The two-ring focus inside a `vcc-on-ink` band. */
export const FORCED_RING_ON_INK = "[box-shadow:0_0_0_2px_var(--surface-ink),0_0_0_4px_var(--focus-on-dark)]";
/** The outline ring cards and quiz tiles draw on focus (same geometry as the two-ring box shadow). */
export const FORCED_OUTLINE_RING = "outline-2 outline-offset-2 outline-focus";
/** The sticker lift: line-strong border, shadow-pop and a 2px translate up and left. */
export const FORCED_LIFT = "border-line-strong shadow-pop -translate-x-0.5 -translate-y-0.5";

export type SectionProps = {
  /** Matches the brand component folder name in kebab case (`career-card`). */
  id: string;
  /** Group from the preview's @dsCard header (`Actions`, `Data display`). */
  group: string;
  title: string;
  /** One line from the component README. */
  summary: ReactNode;
  /** The brand folder this section is compared against, if any. */
  preview?: string;
  children: ReactNode;
};

/** One styleguide section: an h2 with the README summary, then frames and specimens. */
export function Section({ id, group, title, summary, preview, children }: SectionProps) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className="scroll-mt-4 border-t border-line py-12 md:py-16">
      <Container className="flex flex-col gap-8">
        <div className="flex max-w-measure flex-col gap-2">
          <p className="type-eyebrow text-brand-deep">{group}</p>
          <h2 id={titleId} className="type-h2 text-ink">
            {title}
          </h2>
          <p className="type-body text-ink-muted">{summary}</p>
          {preview ? (
            <p className="type-caption text-ink-muted">
              Compare with <code>brand/components/{preview}/preview.html</code>
            </p>
          ) : null}
        </div>
        {children}
      </Container>
    </section>
  );
}

export type BlockProps = {
  label: string;
  /** Optional note under the label, e.g. why a state is simulated. */
  note?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** A labelled group of examples inside a section. */
export function Block({ label, note, children, className = "" }: BlockProps) {
  return (
    <div className={`flex flex-col gap-3 ${className}`.trim()}>
      <div className="flex flex-col gap-1">
        <p className="type-eyebrow text-ink-muted">{label}</p>
        {note ? <p className="type-body-sm max-w-measure text-ink-muted">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

/**
 * The live reproduction of a brand preview.html body, with the same wrapper spacing and ground. The
 * visual harness (scripts/visual/brand-previews.mjs) crops this frame for side-by-side comparison.
 */
export function PreviewFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div data-preview-frame="" className={`overflow-hidden border border-dashed border-line bg-surface ${className}`.trim()}>
      {children}
    </div>
  );
}

export type SpecimenProps = {
  caption: ReactNode;
  children: ReactNode;
  className?: string;
};

/** One example with its caption. */
export function Specimen({ caption, children, className = "" }: SpecimenProps) {
  return (
    <figure className={`flex min-w-0 flex-col gap-3 ${className}`.trim()}>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
      <figcaption className="type-caption text-ink-muted">{caption}</figcaption>
    </figure>
  );
}

/**
 * Wraps forced-state specimens. They are `inert`: no focus, no clicks and hidden from assistive tech,
 * because they only picture a state. The live examples above them carry the real behavior.
 */
export function ForcedStates({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div inert className={className}>
      {children}
    </div>
  );
}

export const FORCED_NOTE =
  "Hover and focus are drawn with utility classes that reproduce the :hover and :focus-visible styles. These specimens are inert; tab through the live examples to see the real focus ring.";
