import { CareerCard, type CareerCardStat } from "@/components/ui/CareerCard";
import type { GovStarterSeries } from "@/lib/data/gov-types";
import { formatUsdShort } from "@/lib/format";
import { GOV_COPY, agencyInSentence, isCardPay, lowestPaid, searchHref, shortAgencyName } from "./format";

/** "A, B and C". */
export function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The caption under the grid: what the starting pay figure is and where it comes from. */
export const STARTER_PAY_CAPTION =
  "Starting pay is the first step of the entry job at each agency, from that agency's own pay schedule. It leaves out proposed schedules and rates below the state minimum wage. Each job page shows the source and date.";

/**
 * The starting pay of the entry job (the lowest-paid class) at each agency that has the series, as a
 * range across agencies, from each agency's own schedule. A card has no room for a caveat, so it
 * counts only classes whose pay needs none (isCardPay: never withheld, proposed, below the state
 * minimum wage or volunteer; review finding 5). The label says when some or all of the figures are
 * full-time equivalents of an hourly rate.
 */
export function starterPayStat(series: Pick<GovStarterSeries, "agencies">): CareerCardStat {
  const entries = series.agencies.map((a) => lowestPaid(a.classes.filter(isCardPay))).filter((c) => c !== null);
  const label = "Starting pay a year";
  if (entries.length === 0) return { value: null, label };
  const mins = entries.map((c) => c.pay!.annualMin);
  const lo = formatUsdShort(Math.min(...mins));
  const hi = formatUsdShort(Math.max(...mins));
  const fte = entries.filter((c) => c.pay!.fullTimeEquivalent).length;
  const suffix = fte === 0 ? "" : fte === entries.length ? `, ${GOV_COPY.fullTimeEquivalent}` : `, some ${GOV_COPY.fullTimeEquivalent}`;
  return { value: lo === hi ? lo : `${lo} to ${hi}`, label: `${label}${suffix}` };
}

/**
 * "Good first jobs in government": each starter series as a CareerCard showing which agencies have
 * it and what its entry job starts at. The card links to every job in the family across agencies.
 */
export function StarterSeriesGrid({ series, headingLevel = 3 }: { series: readonly GovStarterSeries[]; headingLevel?: 3 | 4 }) {
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" data-testid="starter-series">
        {series.map((s) => {
          const names = s.agencies.map((a) => agencyInSentence(shortAgencyName(a.agencyName)));
          const jobs = s.agencies.reduce((n, a) => n + a.classes.length, 0);
          return (
            <li key={s.slug} className="flex">
              <CareerCard
                href={searchHref({ series: s.slug })}
                eyebrow={`${s.agencies.length} ${s.agencies.length === 1 ? "agency" : "agencies"}`}
                title={s.name}
                headingLevel={headingLevel}
                summary={`At ${listWords(names)}.`}
                stats={[starterPayStat(s), { value: String(jobs), label: jobs === 1 ? "Job in this family" : "Jobs in this family" }]}
                className="w-full"
              />
            </li>
          );
        })}
      </ul>
      <p className="type-caption max-w-measure text-ink-muted" data-testid="starter-pay-caption">
        {STARTER_PAY_CAPTION}
      </p>
    </div>
  );
}
