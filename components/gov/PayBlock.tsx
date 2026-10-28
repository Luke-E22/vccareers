import { FileText } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import type { GovJobClass, GovPayVariant } from "@/lib/data/gov-types";
import { GOV_COPY, effectiveText, formatLongDate, payDisplay, payStatusShort, payText, statusText } from "./format";

/**
 * "Prior year: $49,000 to $60,000 a year ($23.56 to $28.85 an hour). City HR salary table, from
 * July 1, 2024." Every variant carries its own schedule's status and date (rule 1); a volunteer
 * class shows the rate only, a full-time equivalent the hourly rate first.
 */
export function variantText(v: GovPayVariant, cls: Pick<GovJobClass, "employmentType" | "agency">): string {
  const pay = payText(v.pay, cls.employmentType, { withPublished: true }) ?? "Rate not readable";
  const from = formatLongDate(v.pay.effectiveFrom ?? v.source.effectiveDate);
  const status = payStatusShort(v.source.status, cls.agency.kind);
  return `${pay}. ${status}${from ? `, from ${from}` : ", no date printed"}.`;
}

/**
 * The class page pay block (docs/public-careers/README.md rule 1): the annual range in `type-stat`,
 * the published unit and values in `caption` under it, hours per year when the schedule prints other
 * than 2,080 for an hourly rate, the effective date, the source document link and the schedule's
 * status. A Proposed schedule carries the Proposed Tag and says it is not adopted yet. Withheld
 * classes (single_incumbent, court_position) show the sentence from the rules and the source link,
 * never an amount. A class with no current rate says when the rate on file starts.
 */
export function PayBlock({ cls, headingId }: { cls: GovJobClass; headingId: string }) {
  const display = payDisplay(cls);
  const source = cls.source;
  const adopted = formatLongDate(source.adoptedDate);
  const documentName = source.title ? `${source.title}` : `${cls.agency.name} pay schedule`;

  return (
    <section
      aria-labelledby={headingId}
      className="flex max-w-measure flex-col gap-4 rounded-lg border-thin border-line bg-surface-raised p-5 md:p-6"
      data-testid="pay-block"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={headingId} className="type-h4 text-ink">
          Pay
        </h2>
        {cls.payStatus === "proposed" ? <Tag variant="accent">{GOV_COPY.proposedTag}</Tag> : null}
      </div>

      {display.kind === "shown" && display.headline ? (
        <p className="flex flex-col gap-1">
          <span className="type-stat text-ink" data-testid="pay-amount">
            {display.headline}
          </span>
          <span className="type-caption text-ink-muted">{display.headlineUnit}</span>
        </p>
      ) : (
        <p className="type-body text-ink" data-testid={display.kind === "withheld" ? "pay-withheld" : "pay-none"}>
          {display.lines[0]}
        </p>
      )}

      {display.kind === "shown" && display.lines.length > 0 ? (
        <ul className="flex flex-col gap-1" data-testid="pay-lines">
          {display.lines.map((line) => (
            <li key={line} className="type-caption text-ink-muted">
              {line}
            </li>
          ))}
        </ul>
      ) : null}

      <dl className="grid grid-cols-1 items-baseline gap-x-6 gap-y-2 border-t border-line pt-4 xs:grid-cols-[auto_1fr]">
        <dt className="type-label text-ink">Effective</dt>
        <dd className="type-body-sm text-ink-muted" data-testid="pay-effective">
          {effectiveText(cls, source)}
        </dd>
        <dt className="type-label text-ink">Status</dt>
        <dd className="type-body-sm text-ink-muted" data-testid="pay-status">
          {statusText(cls.payStatus, cls.agency.kind, adopted, source.adoptionRef)}
        </dd>
        <dt className="type-label text-ink">Source</dt>
        <dd className="type-body-sm text-ink-muted">
          <a href={source.url} className="vcc-link inline-flex min-h-11 items-center gap-1" data-testid="pay-source">
            <FileText aria-hidden="true" size={16} className="shrink-0" />
            {documentName}
            <span className="sr-only">{` (${cls.agency.name} website)`}</span>
          </a>
        </dd>
      </dl>

      {cls.payVariants.length > 0 && display.kind !== "withheld" ? (
        <div className="flex flex-col gap-2 border-t border-line pt-4" data-testid="pay-variants">
          <h3 className="type-label text-ink">{cls.pay ? "Other rates on file" : "Rates on file"}</h3>
          <ul className="flex flex-col gap-2">
            {cls.payVariants.map((v, i) => (
              <li key={`${v.label}-${i}`} className="type-body-sm text-ink-muted">
                <span className="text-ink">{v.label}:</span> {variantText(v, cls)}{" "}
                {v.source.status === "proposed" ? (
                  <>
                    <Tag variant="accent" size="sm" className="align-middle">
                      {GOV_COPY.proposedTag}
                    </Tag>{" "}
                  </>
                ) : null}
                {v.source.url !== source.url ? (
                  <a href={v.source.url} className="vcc-link inline-flex min-h-11 items-center">
                    {v.source.title ?? "Source"}
                    <span className="sr-only">{` for ${v.label}`}</span>
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
