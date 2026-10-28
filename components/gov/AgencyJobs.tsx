import Link from "next/link";
import type { GovClassSummary, GovSeries } from "@/lib/data/gov-types";
import { formatMonthYear } from "@/lib/format";
import { GOV_COPY, annualRange, formatCount, rowPayText, searchHref } from "./format";
import { JobTitle } from "./GovJobList";

/**
 * Agencies with more job families than this list each family as a card that links to its jobs on
 * the search page, instead of every job inline (review finding 19: the County's 237 families and
 * 1,134 job links made a 478 KB page with 5,690 elements).
 */
export const LINK_OUT_SERIES_OVER = 24;

/** "$54,583 to $66,341 a year", plus "as of Oct 2026" when the agency's pay dates vary by section (finding 4). */
export function jobLinePay(job: GovClassSummary, showDate: boolean): string {
  const pay = rowPayText(job);
  const date = showDate && job.pay && !job.payWithheld ? formatMonthYear(job.payAsOf) : null;
  return date ? `${pay} · as of ${date}` : pay;
}

function JobLine({ job, showDate }: { job: GovClassSummary; showDate: boolean }) {
  return (
    <li className="flex flex-col py-2">
      {/* No prefetch: an agency page lists hundreds of these. */}
      <Link href={job.href} prefetch={false} className="vcc-link type-body inline-flex min-h-11 flex-wrap items-center gap-x-1">
        <JobTitle job={job} />
      </Link>
      <span className="type-body-sm text-ink-muted">{jobLinePay(job, showDate)}</span>
    </li>
  );
}

/**
 * "$47,840 to $81,859 a year" across a family's jobs that show pay, labeled when any figure is a
 * full-time equivalent or from a proposed schedule; null when none has pay. Withheld, volunteer and
 * below-minimum-wage rates never count: a family line has no room for their caveats (each job's own
 * line and page carry them).
 */
export function seriesPayText(
  classes: readonly Pick<GovClassSummary, "pay" | "payWithheld" | "employmentType" | "flags" | "payStatus">[],
): string | null {
  const paid = classes.filter((c) => !c.payWithheld && c.pay !== null && c.employmentType !== "volunteer" && !c.flags.belowStateMinimumWage);
  if (paid.length === 0) return null;
  const range = annualRange(Math.min(...paid.map((c) => c.pay!.annualMin)), Math.max(...paid.map((c) => c.pay!.annualMax)));
  if (!range) return null;
  const labels = [
    paid.some((c) => c.pay!.fullTimeEquivalent) ? `some ${GOV_COPY.fullTimeEquivalent}` : null,
    paid.some((c) => c.payStatus === "proposed") ? "proposed schedule" : null,
  ].filter(Boolean);
  return `${range} a year${labels.length > 0 ? `, ${labels.join(", ")}` : ""}`;
}

export type AgencySeriesGroupsProps = {
  agencySlug: string;
  series: readonly GovSeries[];
  /** Show each job's pay date (the agency's dates vary by section). */
  showDate?: boolean;
};

/**
 * The agency's job families: each series as a group with its classes in pay order, lowest first.
 * Past LINK_OUT_SERIES_OVER families (the County has 237), each family is a card with its count and
 * pay range that links to its jobs on the search page, in the same pay order.
 */
export function AgencySeriesGroups({ agencySlug, series, showDate = false }: AgencySeriesGroupsProps) {
  const linkOut = series.length > LINK_OUT_SERIES_OVER;
  return (
    <ul
      className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-3"
      data-testid="agency-series"
      data-layout={linkOut ? "links" : "inline"}
    >
      {series.map((s) => {
        const count = `${formatCount(s.classes.length)} ${s.classes.length === 1 ? "job" : "jobs"}`;
        const pay = seriesPayText(s.classes);
        return (
          <li key={s.slug} className="flex flex-col gap-2 rounded-lg border-thin border-line bg-surface-raised p-5">
            <h3 className="type-h4 text-ink">{s.name}</h3>
            <p className="type-body-sm text-ink-muted">{pay ? `${count} · ${pay}` : count}</p>
            {linkOut ? (
              <Link
                href={searchHref({ agency: agencySlug, family: s.slug })}
                prefetch={false}
                className="vcc-link type-body-sm inline-flex min-h-11 items-center"
              >
                {s.classes.length === 1 ? "See the job" : `See the ${count}`}
                <span className="sr-only">{` in ${s.name}`}</span>
              </Link>
            ) : (
              <ol className="flex flex-col divide-y divide-line" aria-label={`${s.name} jobs, lowest pay first`}>
                {s.classes.map((job) => (
                  <JobLine key={job.slug} job={job} showDate={showDate} />
                ))}
              </ol>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Every class that is not in a family, A to Z, in columns from 768px. */
export function AgencyOtherJobs({ jobs, showDate = false }: { jobs: readonly GovClassSummary[]; showDate?: boolean }) {
  return (
    <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2 lg:grid-cols-3" data-testid="agency-other">
      {jobs.map((job) => (
        <JobLine key={job.slug} job={job} showDate={showDate} />
      ))}
    </ul>
  );
}
