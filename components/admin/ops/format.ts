/**
 * Display helpers for the operations admin pages that lib/admin/format.ts does not cover. Days
 * are county days as YYYY-MM-DD, so they are formatted as calendar dates (no time zone shift).
 */

/** "Wed, Oct 28" for a YYYY-MM-DD day (stats rows). */
export function formatShortDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "1,234" */
export function formatInt(n: number): string {
  return n.toLocaleString("en-US");
}
