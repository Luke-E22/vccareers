/**
 * Post and event dates in Ventura County time, so the server render and the browser agree.
 * Pure. Invalid input returns null and the caller shows nothing.
 */
const TIME_ZONE = "America/Los_Angeles";

function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "October 24, 2026" */
export function formatPostDate(iso: string | null | undefined): string | null {
  const d = toDate(iso);
  if (!d) return null;
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "long", day: "numeric", year: "numeric" }).format(d);
}

/** "Thursday, November 12, 2026 at 6:00 PM PST" */
export function formatEventStart(iso: string | null | undefined): string | null {
  const d = toDate(iso);
  if (!d) return null;
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
  return `${day} at ${time}`;
}
