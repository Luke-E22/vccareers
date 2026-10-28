import Link from "next/link";
import { agencyPayDateText, statusText } from "@/components/gov/format";
import type { GovAgency } from "@/lib/data/gov-types";

/**
 * Every City and County agency's pay schedule on /about/data, from getGovAgencies: the date the pay
 * takes effect (or its adoption date), the schedule's status in plain words, and a link to the
 * agency's own document. Agencies not in the catalog say only that: this page is read by the cities
 * the County pitch is asking to take part, so the reasons (a site that blocks downloads, a records
 * request) stay on /directory/government. Nothing is typed here.
 */
export function AgencyPaySources({ agencies }: { agencies: readonly GovAgency[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line" data-testid="agency-pay-sources">
      {agencies.map((a) => (
        <li
          key={a.slug}
          className="grid gap-1 py-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-6"
          data-agency={a.slug}
        >
          <h3 className="type-body font-bold text-ink">
            {a.available ? (
              <Link href={a.href} className="vcc-link inline-flex min-h-11 items-center">
                {a.name}
              </Link>
            ) : (
              a.name
            )}
          </h3>
          {a.available ? (
            <div className="flex flex-col gap-1">
              <p className="type-body-sm text-ink">{agencyPayDateText(a, "long")}</p>
              {a.payStatus ? (
                <p className="type-body-sm text-ink-muted">{statusText(a.payStatus, a.kind, null, null)}</p>
              ) : null}
              {a.sourceUrl ? (
                <p className="type-body-sm">
                  <a href={a.sourceUrl} className="vcc-link inline-flex min-h-11 items-center">
                    Official pay schedule<span className="sr-only"> for {a.name}</span>
                  </a>
                </p>
              ) : null}
            </div>
          ) : (
            <p className="type-body-sm text-ink-muted">Not in our catalog yet.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
