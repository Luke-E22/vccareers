/**
 * Pacific-time date helpers for the dashboard and composer. Pure: every function takes its inputs,
 * so tests can pin the clock. Ventura County is America/Los_Angeles (lib/billing/quotas TIME_ZONE).
 */
import { TIME_ZONE } from "@/lib/billing/quotas";

const DATETIME_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallClock(at: Date): WallClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/** Minutes the Pacific wall clock is ahead of UTC at an instant (-420 or -480). */
function offsetMinutesAt(instantMs: number): number {
  const w = wallClock(new Date(instantMs));
  const wallAsUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  return Math.round((wallAsUtc - Math.floor(instantMs / 60_000) * 60_000) / 60_000);
}

/**
 * A `datetime-local` value ("2026-11-14T18:00"), read as Pacific wall-clock time, to an instant.
 * Returns null for anything that is not a real calendar date and time. In the hour skipped when DST
 * starts the result lands an hour later, as a clock would read it.
 */
export function parsePacificLocal(value: string): Date | null {
  const m = DATETIME_LOCAL.exec(value.trim());
  if (!m) return null;
  const [year, month, day, hour, minute] = [m[1], m[2], m[3], m[4], m[5]].map(Number) as [number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return null;
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  // Guess with the offset at the wall time read as UTC, then correct with the offset at the guess.
  const guess = wallAsUtc - offsetMinutesAt(wallAsUtc) * 60_000;
  return new Date(wallAsUtc - offsetMinutesAt(guess) * 60_000);
}

/** An instant as a `datetime-local` value in Pacific time, for editing a saved event date. */
export function toPacificLocalInput(at: Date | string | null | undefined): string {
  const d = toDate(at);
  if (!d) return "";
  const w = wallClock(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}`;
}

/** Accepts an ISO string, a Date or nothing (the auth context may carry either). */
export function toDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Oct 28, 2026" in Pacific time. */
export function formatDay(value: Date | string | null | undefined): string | null {
  const d = toDate(value);
  if (!d) return null;
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "short", day: "numeric", year: "numeric" }).format(d);
}

/** "Monday, November 2" (with the year when it is not the current Pacific year). */
export function formatOpensOn(at: Date, now: Date): string {
  const sameYear = wallClock(at).year === wallClock(now).year;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(at);
}

/** "Sat, Nov 14, 2026, 6:00 PM" in Pacific time, for event dates in the post list. */
export function formatEventDate(value: Date | string | null | undefined): string | null {
  const d = toDate(value);
  if (!d) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** YYYY-MM-DD in Pacific time, for <time dateTime>. */
export function isoDay(value: Date | string | null | undefined): string | undefined {
  const d = toDate(value);
  if (!d) return undefined;
  const w = wallClock(d);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** A period_key in words: "Week 44, 2026", "October 2026", "Q4 2026", "2026". */
export function periodLabel(key: string | null | undefined): string | null {
  if (!key) return null;
  let m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (m) return `Week ${Number(m[2])}, ${m[1]}`;
  m = /^(\d{4})-(\d{2})$/.exec(key);
  if (m) return `${MONTH_NAMES[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
  m = /^(\d{4})-Q([1-4])$/.exec(key);
  if (m) return `Q${m[2]} ${m[1]}`;
  if (/^\d{4}$/.test(key)) return key;
  return key;
}
