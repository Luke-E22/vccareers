import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { DIRECTORY_PATH, industriesTrail, industryPagePath } from "@/lib/data/directory";
import { GOV_BASE_PATH } from "@/lib/data/gov-types";
import { ProfileBreadcrumbs } from "./ProfileBreadcrumbs";

export interface IndustryIndexRow {
  slug: string;
  name: string;
  description: string | null;
  /** Public employers listed in the industry. */
  employers: number;
  /** Published career types in the industry. */
  careerTypes: number;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * `12 employers · 3 career types`. A count of 0 is left out rather than shown (audit D10: zeros
 * advertise emptiness), so Government reads `4 employers`; with both at 0 the line is empty.
 */
export function industryCountLine(row: Pick<IndustryIndexRow, "employers" | "careerTypes">): string {
  const parts: string[] = [];
  if (row.employers > 0) parts.push(plural(row.employers, "employer", "employers"));
  if (row.careerTypes > 0) parts.push(plural(row.careerTypes, "career type", "career types"));
  return parts.join(" · ");
}

/**
 * The industries the index shows: those with at least one listed employer (audit D10 hides, for
 * example, Aerospace and defense until it has one). Its page still works by URL.
 */
export function industriesWithEmployers<T extends Pick<IndustryIndexRow, "employers">>(rows: readonly T[]): T[] {
  return rows.filter((row) => row.employers > 0);
}

/** The government industry, whose card also links to every City and County job (audit D10). */
export const GOVERNMENT_INDUSTRY_SLUG = "government-public-safety";
export const GOVERNMENT_JOBS_LINK_LABEL = "Plus every City and County job with its pay";

/**
 * The industries index header band: breadcrumb, eyebrow with the count, the h1 with the page's one
 * `.vcc-highlight` phrase, a body-lg line, and a secondary Button back to the searchable directory.
 */
export function IndustryIndexHeader({ industryCount }: { industryCount: number }) {
  return (
    <Band tone="surface" aria-labelledby="industries-heading">
      <ProfileBreadcrumbs items={industriesTrail()} className="mb-6" />
      <SectionHeader
        as="h1"
        id="industries-heading"
        flush
        eyebrow={plural(industryCount, "industry", "industries")}
        title={
          <>
            Employers by industry in <span className="vcc-highlight">Ventura County</span>
          </>
        }
        intro="Pick an industry to see who hires for it here and the careers it offers."
        action={
          <Button href={DIRECTORY_PATH} variant="secondary">
            Search the directory
          </Button>
        }
      />
    </Band>
  );
}

/**
 * Every industry it is given as a linked card, 3/2/1 across: the name, its description, and the
 * live counts. Each card is one link to /directory/industries/<slug>. The government card gets a
 * second link under it to /directory/government (a link cannot sit inside the card's link).
 */
export function IndustryIndex({ industries }: { industries: readonly IndustryIndexRow[] }) {
  return (
    <Band tone="warm" aria-labelledby="industries-list-heading">
      <h2 id="industries-list-heading" className="sr-only">
        Industries
      </h2>
      <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {industries.map((row) => (
          <li key={row.slug} className="flex min-w-0 flex-col gap-2">
            <Link href={industryPagePath(row.slug)} className="vcc-card flex-1">
              <h3 className="type-h3 text-ink">{row.name}</h3>
              {row.description ? <p className="type-body text-ink-muted">{row.description}</p> : null}
              <p className="type-body-sm mt-auto flex items-center justify-between gap-3 pt-2 text-ink-muted">
                <span>{industryCountLine(row)}</span>
                <ArrowRight size={20} aria-hidden="true" className="shrink-0 text-brand-deep" />
              </p>
            </Link>
            {row.slug === GOVERNMENT_INDUSTRY_SLUG ? (
              <Link
                href={GOV_BASE_PATH}
                className="vcc-link type-body-sm inline-flex min-h-11 items-center gap-2 self-start rounded-md px-1"
                data-testid="government-jobs-link"
              >
                {GOVERNMENT_JOBS_LINK_LABEL}
                <ArrowRight size={16} aria-hidden="true" className="shrink-0" />
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Band>
  );
}
