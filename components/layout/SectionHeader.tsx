import type { ReactNode } from "react";

const headingType = {
  h1: "type-h1",
  h2: "type-h2",
  h3: "type-h3",
} as const;

export type SectionHeadingLevel = keyof typeof headingType;

/*
 * Colors. On light grounds the eyebrow can be ink-muted, brand-deep or accent-deep (brand README
 * "Typography"). Inside an ink band (any ancestor with vcc-on-ink) everything switches to the
 * on-dark inks automatically: brand and accent-deep are never text on surface-ink.
 */
const eyebrowLight = {
  muted: "text-ink-muted",
  brand: "text-brand-deep",
  accent: "text-accent-deep",
} as const;

export type SectionEyebrowTone = keyof typeof eyebrowLight;

const onDark = {
  eyebrow: "text-ink-muted-on-dark",
  title: "text-ink-on-dark",
  intro: "text-ink-muted-on-dark",
};
const autoDark = {
  eyebrow: "in-[.vcc-on-ink]:text-ink-muted-on-dark",
  title: "in-[.vcc-on-ink]:text-ink-on-dark",
  intro: "in-[.vcc-on-ink]:text-ink-muted-on-dark",
};

export type SectionHeaderProps = {
  /** The uppercase kicker above the heading (`HEALTHCARE · 14 CAREERS`). */
  eyebrow?: ReactNode;
  /** The heading. May hold one `.vcc-highlight` phrase per page. */
  title: ReactNode;
  /** Heading level. Bands use h2; a page header band uses h1. */
  as?: SectionHeadingLevel;
  /** Id for the heading, so a Band can point `aria-labelledby` at it. */
  id?: string;
  /** Optional `body-lg` intro, kept to `measure`. */
  intro?: ReactNode;
  /** Optional action, usually a ghost Button (`See the whole directory`). Right-aligned on desktop. */
  action?: ReactNode;
  /** Eyebrow ink on light grounds. */
  eyebrowTone?: SectionEyebrowTone;
  /**
   * `auto` follows the band: on-dark inks inside a `vcc-on-ink` ancestor, ink otherwise.
   * `ink` forces the on-dark inks.
   */
  tone?: "auto" | "ink";
  /** Drop the default bottom margin (space-8, space-10 from 768px). */
  flush?: boolean;
  className?: string;
};

/**
 * How a band opens (brand patterns.md "Band rhythm"): an eyebrow, an h2 and an optional body-lg
 * intro, left-aligned and at most `measure` wide, with an optional action on the right at desktop.
 */
export function SectionHeader({
  eyebrow,
  title,
  as: Heading = "h2",
  id,
  intro,
  action,
  eyebrowTone = "brand",
  tone = "auto",
  flush = false,
  className = "",
}: SectionHeaderProps) {
  const forced = tone === "ink";
  const eyebrowClass = forced ? onDark.eyebrow : `${eyebrowLight[eyebrowTone]} ${autoDark.eyebrow}`;
  const titleClass = forced ? onDark.title : `text-ink ${autoDark.title}`;
  const introClass = forced ? onDark.intro : `text-ink-muted ${autoDark.intro}`;

  return (
    <div
      className={`flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8 ${
        flush ? "" : "mb-8 md:mb-10"
      } ${className}`.trim()}
    >
      <div className="flex max-w-measure flex-col gap-3">
        {eyebrow ? <p className={`type-eyebrow ${eyebrowClass}`}>{eyebrow}</p> : null}
        <Heading id={id} className={`${headingType[Heading]} ${titleClass}`}>
          {title}
        </Heading>
        {intro ? <p className={`type-body-lg ${introClass}`}>{intro}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-3">{action}</div> : null}
    </div>
  );
}
