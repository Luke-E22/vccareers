import type { ReactNode } from "react";
import type { DatasetSource } from "./sources";

/** "March 31, 2026" from an ISO date, or the ISO text when it does not parse. */
export function longDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** "August 2026" from an ISO date (for releases dated by month only). */
export function monthYear(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface DatasetFactsProps {
  source: DatasetSource;
  /** Label and value for the as-of line, which means something different per dataset. */
  asOf: { label: string; value: string };
  /** Extra rows after the release. */
  extra?: ReadonlyArray<{ label: string; value: ReactNode }>;
  testId?: string;
}

/**
 * One dataset's provenance as a definition list: name, publisher, release, as-of date, when we
 * downloaded it, and links to the publisher's page and the file. Values come from data/sources/.
 */
export function DatasetFacts({ source, asOf, extra = [], testId }: DatasetFactsProps) {
  const rows: Array<{ label: string; value: ReactNode }> = [
    { label: "Dataset", value: source.dataset },
    { label: "Published by", value: source.publisher },
    { label: "Release", value: source.release },
    asOf,
    ...extra,
    { label: "We downloaded it", value: longDate(source.accessed) },
    {
      label: "Where to find it",
      value: (
        <>
          <a href={source.url} className="vcc-link">
            Dataset page
          </a>
          {" · "}
          <a href={source.fileUrl} className="vcc-link">
            The file we used
          </a>
        </>
      ),
    },
  ];
  return (
    <dl
      className="grid max-w-measure gap-x-6 gap-y-3 rounded-lg border-thin border-line bg-surface-raised p-5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]"
      data-testid={testId}
    >
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="type-label text-ink-muted">{row.label}</dt>
          <dd className="type-body-sm text-ink">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
