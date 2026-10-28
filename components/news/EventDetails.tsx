import { CalendarDays, MapPin } from "lucide-react";
import { formatEventStart } from "./dates";

export type EventDetailsProps = {
  startsAt: string | null;
  location: string | null;
  /** The event's date is before today in Ventura County. */
  passed: boolean;
};

/** When and where an event post happens, as the employer entered them. */
export function EventDetails({ startsAt, location, passed }: EventDetailsProps) {
  const when = formatEventStart(startsAt);
  if (!when && !location) return null;
  // dt and dd are direct children of each group div, as a <dl> requires; the icon sits inside the dt.
  return (
    <dl className="flex flex-col gap-3 rounded-lg border border-line bg-surface-raised p-5">
      {when ? (
        <div className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-3 type-label text-ink">
            <CalendarDays size={24} aria-hidden="true" className="shrink-0 text-brand-deep" />
            {passed ? "This event has passed" : "When"}
          </dt>
          <dd className="pl-9 type-body text-ink-muted">
            <time dateTime={startsAt ?? undefined}>{when}</time>
          </dd>
        </div>
      ) : null}
      {location ? (
        <div className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-3 type-label text-ink">
            <MapPin size={24} aria-hidden="true" className="shrink-0 text-brand-deep" />
            Where
          </dt>
          <dd className="pl-9 type-body text-ink-muted">{location}</dd>
        </div>
      ) : null}
    </dl>
  );
}
