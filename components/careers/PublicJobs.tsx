import { Landmark } from "lucide-react";
import { ResourceRow } from "@/components/ui/ResourceRow";
import type { PublicJobMatch } from "@/lib/data/gov";
import { formatMonthYear } from "@/lib/format";
import { payRangeText } from "./format";

/** The meta line for a public job: the agency and its published pay range with the as-of month. */
export function publicJobMeta(job: Pick<PublicJobMatch, "agencyName" | "annualMin" | "annualMax" | "payAsOf">): string {
  const pay = payRangeText(job.annualMin, job.annualMax);
  const asOf = formatMonthYear(job.payAsOf);
  const payText = pay ? `${pay}${asOf ? ` (as of ${asOf})` : ""}` : "Pay not published";
  return `${job.agencyName} · ${payText}`;
}

/**
 * "Public jobs on this path": City and County job classes linked to this career type
 * (lib/data/gov). The page renders this only when there are rows.
 */
export function PublicJobs({ jobs }: { jobs: readonly PublicJobMatch[] }) {
  return (
    <ul className="flex max-w-measure flex-col gap-3">
      {jobs.map((job) => (
        <li key={`${job.agencySlug}-${job.classKey}`}>
          <ResourceRow href={job.href} icon={Landmark} title={job.title} meta={publicJobMeta(job)} action="View" titleAs="h3" />
        </li>
      ))}
    </ul>
  );
}
