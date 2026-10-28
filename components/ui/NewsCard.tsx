import Link from "next/link";
import Image from "next/image";
import type { MouseEventHandler } from "react";
import { ArrowRight } from "lucide-react";
import type { CardHeadingLevel } from "./CareerCard";
import { employerInitials } from "./EmployerCard";
import { Tag, type TagVariant } from "./Tag";

/** Post type, which picks the card's one Tag. */
export type NewsType = "opening" | "update" | "event";

/** The card's link line. */
export type NewsLinkLabel = "Read more" | "Apply" | "Register";

/** Post type to Tag: Opening accent, Update brand, Event success (brand/components/NewsCard/README.md). */
export const NEWS_TYPE_TAG: Record<NewsType, { label: string; variant: Exclude<TagVariant, "filter"> }> = {
  opening: { label: "Opening", variant: "accent" },
  update: { label: "Update", variant: "brand" },
  event: { label: "Event", variant: "success" },
};

/** Ventura County's time zone. Timestamps are read here so server and browser agree on the day. */
const NEWS_TIME_ZONE = "America/Los_Angeles";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

type CalendarDay = { year: number; month: number; day: number };

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The calendar day of a post date: `YYYY-MM-DD` strings as written, timestamps in Pacific time. */
function toCalendarDay(input: Date | string): CalendarDay | null {
  if (typeof input === "string") {
    const match = DATE_ONLY.exec(input.trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
      return { year, month, day };
    }
  }
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: NEWS_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

function dayKey({ year, month, day }: CalendarDay): number {
  return year * 10000 + month * 100 + day;
}

/** The same day 11 calendar months earlier, clamped to the end of a shorter month. */
function elevenMonthsBefore({ year, month, day }: CalendarDay): CalendarDay {
  const monthIndex = year * 12 + (month - 1) - 11;
  const y = Math.floor(monthIndex / 12);
  const m = (monthIndex % 12) + 1;
  return { year: y, month: m, day: Math.min(day, daysInMonth(y, m)) };
}

/**
 * Formats a post date for a NewsCard: short month and day (`Oct 24`), plus the year when the post
 * is older than 11 months (`Nov 3, 2025`). Pure: pass `now` to pin the comparison. Returns the label
 * and the `YYYY-MM-DD` value for `<time dateTime>`, or null for an invalid date.
 */
export function formatNewsDate(
  date: Date | string,
  now: Date = new Date(),
): { label: string; dateTime: string } | null {
  const posted = toCalendarDay(date);
  const today = toCalendarDay(now);
  if (!posted || !today) return null;
  const monthName = MONTHS[posted.month - 1];
  const showYear = dayKey(posted) < dayKey(elevenMonthsBefore(today));
  const label = showYear ? `${monthName} ${posted.day}, ${posted.year}` : `${monthName} ${posted.day}`;
  const dateTime = `${String(posted.year).padStart(4, "0")}-${String(posted.month).padStart(2, "0")}-${String(posted.day).padStart(2, "0")}`;
  return { label, dateTime };
}

export type NewsCardProps = {
  /** The post page. The whole card is this one link. */
  href: string;
  /** Who posted. Without a logo the avatar shows initials (given, or computed from the name). */
  employer: { name: string; logoUrl?: string | null; initials?: string };
  /** Post date, as a Date or an ISO string. */
  date: Date | string;
  /** Under 80 characters. Events carry their event date in the title or excerpt. */
  title: string;
  /**
   * Under 160 characters, plain text, shown in full: the employer's words are not cut. The 160-character
   * limit is enforced where posts are written (the Phase 5 composer), not by clamping here.
   */
  excerpt: string;
  /** `opening`, `update` or `event`; the card's one Tag. */
  type: NewsType;
  /** The link line. Default `Read more`. */
  linkLabel?: NewsLinkLabel;
  /** Heading level for the title. Default 3. */
  headingLevel?: CardHeadingLevel;
  /** The date the year rule compares against. Default: now. */
  now?: Date;
  /** For analytics (post_click). */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  className?: string;
};

/**
 * NewsCard: an employer's news post as one link card. Who posted and when, a title, a short
 * excerpt, one type Tag and one link line. Use it in the News feed, on employer profiles and for the
 * latest posts on the home page, newest first. The employer's words are theirs; no HTML in excerpts.
 */
export function NewsCard({
  href,
  employer,
  date,
  title,
  excerpt,
  type,
  linkLabel = "Read more",
  headingLevel = 3,
  now,
  onClick,
  className,
}: NewsCardProps) {
  const Heading = `h${headingLevel}` as const;
  const when = formatNewsDate(date, now);
  const tag = NEWS_TYPE_TAG[type];
  const logo = employer.logoUrl || null;

  return (
    <Link
      href={href}
      onClick={onClick}
      // Workaround: `.vcc-root :focus-visible` in bundle.css shrinks the card radius to 12px on focus.
      className={["vcc-news focus-visible:rounded-lg", className].filter(Boolean).join(" ")}
    >
      <div className="vcc-news__by">
        {logo ? (
          <span className="vcc-news__avatar shrink-0 overflow-hidden">
            <Image src={logo} alt={`${employer.name} logo`} width={32} height={32} className="size-full object-contain p-0.5" />
          </span>
        ) : (
          <span className="vcc-news__avatar shrink-0" aria-hidden="true">
            {employer.initials || employerInitials(employer.name)}
          </span>
        )}
        {/* Name and date are one flex item (basis 0, so it never drops below the avatar): a long name wraps
            beside the avatar and the date follows it, instead of the date starting its own row. */}
        <span className="min-w-0 flex-1">
          {employer.name}
          {when && (
            <>
              {" "}
              <span className="vcc-news__date ml-1">
                <span aria-hidden="true">· </span>
                <time dateTime={when.dateTime}>{when.label}</time>
              </span>
            </>
          )}
        </span>
      </div>
      <Heading className="vcc-news__title">{title}</Heading>
      <p className="vcc-news__excerpt">{excerpt}</p>
      <div className="vcc-news__foot">
        <Tag variant={tag.variant}>{tag.label}</Tag>
        <span className="vcc-news__link">
          {linkLabel}
          <ArrowRight size={18} strokeWidth={2.5} aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
