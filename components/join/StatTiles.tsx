export interface StatTile {
  /**
   * A live count, already formatted ("20"). The caller leaves out a tile whose count is null or 0
   * (joinStatTiles in join-model.ts), and passes no tiles when fewer than two are left.
   */
  value: string;
  label: string;
}

export interface StatTilesProps {
  tiles: readonly StatTile[];
  /** Source and as-of line under the tiles (CLAUDE.md: every number carries a source and a date). */
  caption: string;
  className?: string;
}

/**
 * Join hero stat tiles (brand patterns.md "Join"): one `stat` number with a `caption` label each,
 * on radius-xl tiles. Renders nothing when there are no tiles, so a missing count never shows as 0.
 */
export function StatTiles({ tiles, caption, className = "" }: StatTilesProps) {
  if (tiles.length === 0) return null;
  return (
    <div className={`flex flex-col gap-3 ${className}`.trim()}>
      <dl className="grid grid-cols-1 gap-4 xs:grid-cols-2 md:grid-cols-3">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="flex flex-col-reverse gap-2 rounded-xl border-thin border-line bg-surface-raised p-6"
          >
            <dt className="type-caption text-ink-muted">{tile.label}</dt>
            <dd className="type-stat text-ink">{tile.value}</dd>
          </div>
        ))}
      </dl>
      <p className="type-caption text-ink-muted">{caption}</p>
    </div>
  );
}
