import { tierInfo, type Cadence, type Tier } from "./tiers";

/**
 * News posting quotas (SPEC 10.1, 10.3). One post per period; the period is a calendar week, month,
 * quarter or year in Pacific time, stored on the post as period_key (2026-W44, 2026-11, 2026-Q4,
 * 2026). Unused posts do not roll over. Editing a published post keeps its period_key, so edits do
 * not consume a post.
 */
export const TIME_ZONE = "America/Los_Angeles";
export const POSTS_PER_PERIOD = 1;

interface LocalDate {
  year: number;
  month: number; // 1-12
  day: number;
}

/** The calendar date in Pacific time for an instant. */
export function localDate(at: Date, timeZone = TIME_ZONE): LocalDate {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** ISO 8601 week-numbering year and week for a calendar date. */
export function isoWeek({ year, month, day }: LocalDate): { year: number; week: number } {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // Thursday of this week decides the year
  const isoYear = d.getUTCFullYear();
  const yearStart = Date.UTC(isoYear, 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return { year: isoYear, week };
}

export function periodKeyFor(cadence: Cadence, at: Date): string {
  const local = localDate(at);
  switch (cadence) {
    case "year":
      return String(local.year);
    case "quarter":
      return `${local.year}-Q${Math.ceil(local.month / 3)}`;
    case "month":
      return `${local.year}-${String(local.month).padStart(2, "0")}`;
    case "week": {
      const { year, week } = isoWeek(local);
      return `${year}-W${String(week).padStart(2, "0")}`;
    }
  }
}

export function periodKey(tier: Tier, at: Date): string {
  return periodKeyFor(tierInfo(tier).cadence, at);
}

/** The Pacific UTC offset in hours (-7 or -8) in effect at an instant. */
function offsetHoursAt(instant: number): number {
  const tzName = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "shortOffset" })
    .formatToParts(new Date(instant))
    .find((p) => p.type === "timeZoneName")?.value; // e.g. "GMT-7"
  return Number((tzName ?? "GMT-8").replace("GMT", "")) || -8;
}

/** Midnight Pacific at the start of a local calendar date, as an instant (DST-safe). */
function pacificMidnight(year: number, month: number, day: number): Date {
  const utcMidnight = Date.UTC(year, month - 1, day);
  // Guess with the offset at noon, then correct with the offset in effect at the guessed instant,
  // which matters on the days DST starts or ends.
  const guess = utcMidnight - offsetHoursAt(utcMidnight + 12 * 3_600_000) * 3_600_000;
  return new Date(utcMidnight - offsetHoursAt(guess) * 3_600_000);
}

/** When the next period opens (the date Publish re-enables), as an instant. */
export function nextPeriodStart(cadence: Cadence, at: Date): Date {
  const { year, month, day } = localDate(at);
  switch (cadence) {
    case "year":
      return pacificMidnight(year + 1, 1, 1);
    case "quarter": {
      const nextQuarterMonth = Math.ceil(month / 3) * 3 + 1;
      return nextQuarterMonth > 12 ? pacificMidnight(year + 1, 1, 1) : pacificMidnight(year, nextQuarterMonth, 1);
    }
    case "month":
      return month === 12 ? pacificMidnight(year + 1, 1, 1) : pacificMidnight(year, month + 1, 1);
    case "week": {
      const d = new Date(Date.UTC(year, month - 1, day));
      const dayNum = d.getUTCDay() || 7;
      d.setUTCDate(d.getUTCDate() + (8 - dayNum)); // next Monday
      return pacificMidnight(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
}

export type MembershipStatus = "trialing" | "active" | "past_due" | "canceled" | "lapsed";

export interface QuotaInput {
  tier: Tier;
  status: MembershipStatus;
  graceUntil: Date | null;
  now: Date;
  /** period_key of every published post this employer has (any period). */
  publishedPeriodKeys: readonly string[];
}

export interface QuotaState {
  periodKey: string;
  used: number;
  allowed: number;
  remaining: number;
  canPublish: boolean;
  /** Why publishing is blocked, in plain words for the composer. */
  reason: string | null;
  nextOpensAt: Date;
}

/** Membership counts for posting while active or trialing, or past due but within grace. */
export function membershipAllowsPosting(status: MembershipStatus, graceUntil: Date | null, now: Date): boolean {
  if (status === "active" || status === "trialing") return true;
  if (status === "past_due" && graceUntil) return now.getTime() <= graceUntil.getTime();
  return false;
}

export function quotaState(input: QuotaInput): QuotaState {
  const cadence = tierInfo(input.tier).cadence;
  const key = periodKeyFor(cadence, input.now);
  const used = input.publishedPeriodKeys.filter((k) => k === key).length;
  const remaining = Math.max(0, POSTS_PER_PERIOD - used);
  const nextOpensAt = nextPeriodStart(cadence, input.now);
  const allowed = membershipAllowsPosting(input.status, input.graceUntil, input.now);
  const reason = !allowed
    ? "Your membership is not active. Renew it to post again."
    : remaining === 0
      ? `You've used this ${cadence}'s post.`
      : null;
  return { periodKey: key, used, allowed: POSTS_PER_PERIOD, remaining, canPublish: allowed && remaining > 0, reason, nextOpensAt };
}

/** "1 of 1 posts left this month" for the composer Callout. */
export function remainingLine(state: QuotaState, cadence: Cadence): string {
  return `${state.remaining} of ${state.allowed} post${state.allowed === 1 ? "" : "s"} left this ${cadence}`;
}
