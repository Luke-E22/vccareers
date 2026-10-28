import { formatCount } from "@/lib/format";
import type { StatsView } from "@/lib/data/dashboard";

/** Featured click-through rate as a percent with one decimal, or null with no appearances. */
export function clickThroughRate(clicks: number, appearances: number): string | null {
  if (!appearances || appearances <= 0) return null;
  const pct = (clicks / appearances) * 100;
  return `${pct.toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: pct > 0 && pct < 10 ? 1 : 0 })}%`;
}

/**
 * Last-30-day stat tiles (SPEC 10.4 "Stats", 9.2 featured appearances, clicks and click-through
 * rate). Counts come from employer_stats_daily / employer_events; nothing here is estimated.
 */
export function StatGrid({ stats, showFeatured }: { stats: StatsView; showFeatured: boolean }) {
  const ctr = clickThroughRate(stats.featuredClicks, stats.featuredAppearances);
  const tiles: { label: string; value: string; note?: string; words?: boolean }[] = [
    { label: "Profile views", value: formatCount(stats.profileViews) ?? "0" },
    { label: "Quiz results appearances", value: formatCount(stats.resultsAppearances) ?? "0" },
    { label: "Clicks to your website", value: formatCount(stats.outboundClicks) ?? "0" },
    { label: "Post views", value: formatCount(stats.postViews) ?? "0" },
  ];
  if (showFeatured) {
    tiles.push(
      { label: "Featured appearances", value: formatCount(stats.featuredAppearances) ?? "0" },
      { label: "Featured clicks", value: formatCount(stats.featuredClicks) ?? "0" },
      { label: "Featured click-through rate", value: ctr ?? "None yet", note: ctr ? undefined : "Shows after your first featured appearance.", words: !ctr },
    );
  }
  return (
    <dl className="m-0 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="flex min-w-0 flex-col-reverse justify-end gap-1 rounded-xl border-thin border-line bg-surface-raised p-4 md:p-5">
          <dt className="type-caption text-ink-muted">
            {t.label}
            {t.note ? <span className="block">{t.note}</span> : null}
          </dt>
          {/* A number is a stat; "None yet" is words, so it stays at heading size and never overflows the tile. */}
          <dd className={`${t.words ? "type-h4" : "type-stat"} m-0 break-words text-ink`}>{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}
