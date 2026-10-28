import type { ReactNode } from "react";
import { Container, type ContainerSize } from "./Container";

const tones = {
  surface: "bg-surface text-ink",
  warm: "bg-surface-warm text-ink",
  // vcc-on-ink switches focus rings to focus-on-dark inside the band.
  ink: "vcc-on-ink bg-surface-ink text-ink-on-dark",
} as const;

export type BandTone = keyof typeof tones;

export type BandProps = {
  children: ReactNode;
  /**
   * Ground. Alternate `surface` and `warm`, never two warm bands in a row; at most one `ink`
   * band per page (the home hero or the closing CTA strip).
   */
  tone?: BandTone;
  /** Element to render. A `section` with a label is a region landmark. */
  as?: "section" | "div" | "aside";
  id?: string;
  /** Id of the band's heading, usually the SectionHeader `id`. */
  "aria-labelledby"?: string;
  /** Use only when the band has no visible heading to point at. */
  "aria-label"?: string;
  /** Width of the inner column. */
  size?: ContainerSize;
  className?: string;
  /** Classes for the inner Container (layout of the band's content). */
  containerClassName?: string;
};

/**
 * A full-width page band (brand patterns.md "Band rhythm"): `space-12` vertical padding on mobile,
 * `space-20` on desktop, content inside Container.
 */
export function Band({
  children,
  tone = "surface",
  as: Tag = "section",
  id,
  "aria-labelledby": labelledBy,
  "aria-label": label,
  size,
  className = "",
  containerClassName = "",
}: BandProps) {
  return (
    <Tag
      id={id}
      aria-labelledby={labelledBy}
      aria-label={label}
      data-tone={tone}
      className={`py-12 md:py-20 ${tones[tone]} ${className}`.trim()}
    >
      <Container size={size} className={containerClassName}>
        {children}
      </Container>
    </Tag>
  );
}
