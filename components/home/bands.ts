import type { BandTone } from "@/components/layout/Band";

/**
 * The home bands in order, with their grounds (brand patterns.md "Home" and "Band rhythm"). The
 * City and County band (docs/public-careers/README.md) sits between Employers and News, so the tones
 * after it flip from patterns.md to keep the brand rule: surface and surface-warm alternate, never
 * two warm bands in a row, and the closing CTA strip is the page's one surface-ink band.
 */
export const HOME_BANDS = [
  { id: "home-hero", tone: "surface" },
  { id: "how-it-works", tone: "warm" },
  { id: "employers", tone: "surface" },
  { id: "city-and-county", tone: "warm" },
  { id: "latest-news", tone: "surface" },
  { id: "schools", tone: "warm" },
  { id: "join-cta", tone: "ink" },
] as const satisfies readonly { id: string; tone: BandTone }[];

export type HomeBandId = (typeof HOME_BANDS)[number]["id"];

/** The ground for one band. */
export function bandTone(id: HomeBandId): BandTone {
  return HOME_BANDS.find((b) => b.id === id)!.tone;
}
