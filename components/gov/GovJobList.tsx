import { Landmark } from "lucide-react";
import { ResourceRow } from "@/components/ui/ResourceRow";
import { Tag } from "@/components/ui/Tag";
import type { GovClassSummary } from "@/lib/data/gov-types";
import { GOV_COPY, rowPayText, rowStatusText, shortAgencyName } from "./format";

/**
 * "County of Ventura · $47,840 to $66,976 a year · County payroll listing as of Sep 2026". Every pay
 * figure carries its schedule's status and date (rule 1; review finding 7). Rows with no amount
 * (withheld, not published, a rate that starts later) say why instead, with no status. The agency
 * is left out where the page names it.
 */
export function jobRowMeta(job: GovClassSummary, { showAgency = true }: { showAgency?: boolean } = {}): string {
  const parts = [rowPayText(job)];
  if (job.pay && !job.payWithheld) parts.push(rowStatusText(job));
  if (showAgency) parts.unshift(shortAgencyName(job.agencyName));
  return parts.join(" · ");
}

/** The title with the Proposed Tag when the class's pay comes from a proposed schedule. */
export function JobTitle({ job }: { job: Pick<GovClassSummary, "title" | "payStatus"> }) {
  return (
    <>
      {job.title}
      {job.payStatus === "proposed" ? (
        <>
          {" "}
          <Tag variant="accent" size="sm" className="ml-1 align-middle">
            {GOV_COPY.proposedTag}
          </Tag>
        </>
      ) : null}
    </>
  );
}

export type GovJobListProps = {
  jobs: readonly GovClassSummary[];
  /** Leave the agency out of each row's meta line when the page is already about one agency. */
  showAgency?: boolean;
  titleAs?: "h3" | "h4";
  id?: string;
  className?: string;
};

/** Job classes as link rows: title, agency, the pay (hourly first when full-time equivalent), status and date. */
export function GovJobList({ jobs, showAgency = true, titleAs = "h3", id, className = "" }: GovJobListProps) {
  return (
    <ul id={id} className={`flex flex-col gap-3 ${className}`.trim()}>
      {jobs.map((job) => (
        <li key={`${job.agencySlug}/${job.slug}`}>
          <ResourceRow
            href={job.href}
            icon={Landmark}
            title={<JobTitle job={job} />}
            meta={jobRowMeta(job, { showAgency })}
            action="View"
            titleAs={titleAs}
          />
        </li>
      ))}
    </ul>
  );
}
