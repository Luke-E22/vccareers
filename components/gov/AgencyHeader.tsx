import { ArrowUpRight } from "lucide-react";
import { OutboundClicks } from "@/components/analytics/OutboundClicks";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Tag";
import type { GovAgency } from "@/lib/data/gov-types";
import { GovBreadcrumbs, type GovCrumb } from "./GovBreadcrumbs";
import {
  GOV_COPY,
  agencyInSentence,
  agencyKindLabel,
  agencyPayDateText,
  formatCount,
  formatLongDate,
  sentenceStart,
  statusText,
} from "./format";

/**
 * Agency page header: kind, name, the official jobs board and class specs, the pay schedule source
 * with its date and status, and the employer profile when the directory has one. No agency logo or
 * branding (rule 7): this is a VC Careers summary.
 */
export function AgencyHeader({ agency, crumbs }: { agency: GovAgency; crumbs: readonly GovCrumb[] }) {
  const main = agency.sourceDocuments.find((d) => d.url === agency.sourceUrl) ?? null;
  const name = agencyInSentence(agency.name);
  return (
    <Band tone="surface" aria-labelledby="agency-heading">
      <div className="flex flex-col gap-8">
        <GovBreadcrumbs items={crumbs} />
        <div className="flex max-w-measure flex-col gap-4">
          <p className="type-eyebrow text-brand-deep">{`${agencyKindLabel(agency.kind)} · ${formatCount(agency.classCount)} jobs`}</p>
          <h1 id="agency-heading" className="type-h1 text-ink">
            <span className="vcc-highlight">Every job</span> at {name}
          </h1>
          <p className="type-body-lg text-ink-muted">
            {`${sentenceStart(name)} publishes every job it has and what each one pays. We grouped them into job families, lowest pay first, so you can see the ladder.`}
          </p>
        </div>

        <dl
          className="grid max-w-measure grid-cols-1 items-baseline gap-x-6 gap-y-3 border-t border-line pt-6 sm:grid-cols-[auto_1fr]"
          data-testid="agency-facts"
        >
          <dt className="type-label text-ink">Pay schedule</dt>
          <dd className="type-body-sm flex flex-col gap-1 text-ink-muted">
            <span className="flex flex-wrap items-center gap-2">
              {agency.sourceUrl ? (
                <a href={agency.sourceUrl} className="vcc-link inline-flex min-h-11 items-center">
                  {main?.title ?? `${agency.name} pay schedule`}
                  <span className="sr-only">{` (${agency.name} website)`}</span>
                </a>
              ) : (
                <span>Not published online</span>
              )}
              {agency.payStatus === "proposed" ? <Tag variant="accent">{GOV_COPY.proposedTag}</Tag> : null}
            </span>
            <span data-testid="agency-pay-date">{agencyPayDateText(agency, "long")}</span>
            {agency.payStatus ? (
              <span>{statusText(agency.payStatus, agency.kind, formatLongDate(main?.adoptedDate), main?.adoptionRef ?? null)}</span>
            ) : null}
          </dd>
          <dt className="type-label text-ink">Jobs with pay</dt>
          <dd className="type-body-sm text-ink-muted">
            {`${formatCount(agency.withPayCount)} of ${formatCount(agency.classCount)} jobs have a current rate we could read exactly.`}
          </dd>
        </dl>

        {/* outbound_click for the jobs board and job descriptions (the profile link stays in the site). */}
        <OutboundClicks employer={agency.employerSlug ?? agency.slug} className="flex flex-wrap gap-3">
          <Button href={agency.jobsUrl} variant="primary" icon={ArrowUpRight}>
            See open jobs
          </Button>
          {agency.classSpecsUrl ? (
            <Button href={agency.classSpecsUrl} variant="secondary" icon={ArrowUpRight}>
              Official job descriptions
            </Button>
          ) : null}
          {agency.employerSlug ? (
            <Button href={`/directory/${agency.employerSlug}`} variant="ghost">
              Employer profile
            </Button>
          ) : null}
        </OutboundClicks>
      </div>
    </Band>
  );
}
