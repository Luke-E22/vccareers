import { Info } from "lucide-react";
import { Callout } from "@/components/ui/Callout";
import type { CareerType } from "@/lib/data/types";
import { NOT_PUBLISHED, careerSourceLines, careerStats, payCalloutBody } from "./format";

export type CareerStatsProps = {
  careerType: Pick<
    CareerType,
    | "median_pay_annual"
    | "entry_pay_annual"
    | "openings_annual"
    | "training_years_min"
    | "training_years_max"
    | "pay_source"
    | "pay_as_of"
    | "openings_source"
    | "openings_as_of"
  >;
};

/**
 * The career type stat row (brand patterns.md "Career type page"): median pay, entry pay (25th
 * percentile), openings a year and training time as `stat` numbers over `caption` labels. A null
 * figure says "Not published". Under the row: the sources caption, then the once-per-page brand
 * Callout `Pay figures are county medians` with its source.
 */
export function CareerStats({ careerType: ct }: CareerStatsProps) {
  const stats = careerStats(ct);
  const sources = careerSourceLines(ct);
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 gap-6 xs:grid-cols-2 lg:grid-cols-4" data-testid="career-stats">
        {stats.map((stat) => (
          // flex-col-reverse: the label (dt) comes first for screen readers, the number shows on top.
          <div key={stat.label} className="flex flex-col-reverse gap-1 border-t border-line pt-4">
            <dt className="type-caption text-ink-muted">{stat.label}</dt>
            <dd className={stat.value === null ? "type-h4 flex min-h-10 items-end text-ink-muted" : "type-stat text-ink"}>
              {stat.value ?? NOT_PUBLISHED}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex max-w-measure flex-col gap-1">
        {sources.map((line) => (
          <p key={line} className="type-caption text-ink-muted">
            {line}
          </p>
        ))}
        {/* [CONFIRM: is this caption an accurate summary of how training time is derived (education level plus the pathway programs)? See PROGRESS.md Phase 3.] */}
        <p className="type-caption text-ink-muted">
          Training time is based on the typical education for this job and the local programs in How to get there.
        </p>
      </div>
      <Callout
        variant="brand"
        icon={Info}
        headingLevel={2}
        title="Pay figures are county medians"
        body={payCalloutBody(ct)}
        className="max-w-measure"
      />
    </div>
  );
}
