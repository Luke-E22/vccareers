import type { HomeStatTile } from "./stat-tiles";

/** Static class names per tile count, so Tailwind sees each one (a row of 1 to 4 tiles at 1024px). */
const LG_COLUMNS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
};

export interface HomeStatTilesProps {
  tiles: readonly HomeStatTile[];
  /** The as-of date for every count ("Oct 28, 2026"). */
  asOf: string;
}

/**
 * The live-count tiles under the home hero: one `stat` number with its `caption` label and a source
 * line each, on radius-xl tiles, then the as-of date. Renders nothing when no count is available, so
 * a missing count never shows as 0 or as a made-up number.
 */
export function HomeStatTiles({ tiles, asOf }: HomeStatTilesProps) {
  if (tiles.length === 0) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="home-stats">
      <dl className={`grid grid-cols-1 gap-4 xs:grid-cols-2 ${LG_COLUMNS[tiles.length] ?? "lg:grid-cols-4"}`}>
        {tiles.map((t) => (
          <div
            key={t.id}
            data-stat={t.id}
            data-count={t.count}
            className="flex flex-col gap-1 rounded-xl border-thin border-line bg-surface-raised p-6"
          >
            {/* The number reads first on screen; in the markup the dt comes first, as a dl needs. */}
            <dt className="type-label order-2 text-ink">{t.label}</dt>
            <dd className="type-stat order-1 text-ink">{t.value}</dd>
            <dd className="type-caption order-3 text-ink-muted">{t.source}</dd>
          </div>
        ))}
      </dl>
      <p className="type-caption text-ink-muted">{`Live counts as of ${asOf}.`}</p>
    </div>
  );
}
