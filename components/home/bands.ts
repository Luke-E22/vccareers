import type { BandTone } from "@/components/layout/Band";

/** The home bands in order (brand patterns.md "Home"; City and County after Employers). */
const HOME_BAND_IDS = [
  "home-hero",
  "how-it-works",
  "employers",
  "city-and-county",
  "latest-news",
  "schools",
  "join-cta",
] as const;

export type HomeBandId = (typeof HOME_BAND_IDS)[number];

export interface HomeBand {
  id: HomeBandId;
  tone: BandTone;
}

/**
 * The bands the home page shows, with their grounds (brand patterns.md "Home" and "Band rhythm").
 * The tones are counted over the bands actually shown, so the brand rule holds whichever are left
 * out: surface and surface-warm alternate from a surface hero, never two warm bands in a row, and
 * the closing CTA strip is the page's one surface-ink band. Latest news is left out until the
 * first post (audit Q14/G9), which turns Schools from warm to surface.
 */
export function homeBands(opts: { news: boolean }): HomeBand[] {
  const ids = HOME_BAND_IDS.filter((id) => id !== "latest-news" || opts.news);
  let light = 0;
  return ids.map((id) => {
    if (id === "join-cta") return { id, tone: "ink" };
    const tone: BandTone = light % 2 === 0 ? "surface" : "warm";
    light += 1;
    return { id, tone };
  });
}

/** Every band, news included: the page once the feed has posts. */
export const HOME_BANDS: readonly HomeBand[] = homeBands({ news: true });

/** The ground for one band among `bands` (default: every band, news included). */
export function bandTone(id: HomeBandId, bands: readonly HomeBand[] = HOME_BANDS): BandTone {
  const band = bands.find((b) => b.id === id);
  if (!band) throw new Error(`Home band ${id} is not shown`);
  return band.tone;
}
