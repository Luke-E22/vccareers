import { Landmark } from "lucide-react";
import { ResourceRow } from "@/components/ui/ResourceRow";
import type { GovAgency } from "@/lib/data/gov-types";
import { agencyPayDateText, formatCount, payStatusLabel, unavailableReason } from "./format";

/** "1,134 jobs · Pay as of September 13, 2026 · County payroll salary listing". */
export function agencyMeta(
  a: Pick<GovAgency, "classCount" | "payAsOf" | "payAsOfKind" | "payDatesVary" | "payDatesFrom" | "payDatesTo" | "payStatus" | "kind">,
): string {
  const parts = [`${formatCount(a.classCount)} ${a.classCount === 1 ? "job" : "jobs"}`, agencyPayDateText(a, "short")];
  if (a.payStatus) parts.push(payStatusLabel(a.payStatus, a.kind));
  return parts.join(" · ");
}

/**
 * Every agency: the ones with data link to their page with the class count and the pay schedule's
 * date and status; the rest are listed with the plain reason they are not here yet (the data
 * module's note; review finding 14: no promise of "soon").
 */
export function AgencyList({ agencies }: { agencies: readonly GovAgency[] }) {
  const ready = agencies.filter((a) => a.available);
  const waiting = agencies.filter((a) => !a.available);
  return (
    <div className="flex flex-col gap-10">
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" data-testid="agency-list">
        {ready.map((a) => (
          <li key={a.slug}>
            <ResourceRow href={a.href} icon={Landmark} title={a.name} meta={agencyMeta(a)} action="See jobs" titleAs="h3" />
          </li>
        ))}
      </ul>
      {waiting.length > 0 ? (
        <div className="flex max-w-measure flex-col gap-3">
          <h3 className="type-h4 text-ink">Waiting on a pay schedule</h3>
          <ul className="flex flex-col divide-y divide-line border-y border-line" data-testid="agency-waiting">
            {waiting.map((a) => (
              <li key={a.slug} className="flex flex-col gap-1 py-3">
                <span className="type-body text-ink">{a.name}</span>
                <span className="type-body-sm text-ink-muted">{a.note ?? unavailableReason(a.access)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
