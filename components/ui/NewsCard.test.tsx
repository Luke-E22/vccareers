// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MouseEvent } from "react";
import { NewsCard, formatNewsDate, type NewsCardProps } from "./NewsCard";

afterEach(cleanup);

// 10am Pacific, October 27 2026.
const NOW = new Date("2026-10-27T17:00:00Z");

describe("formatNewsDate", () => {
  it("shows short month and day for a recent post", () => {
    expect(formatNewsDate("2026-10-24", NOW)).toEqual({ label: "Oct 24", dateTime: "2026-10-24" });
  });

  it("accepts a Date and reads timestamps in Pacific time", () => {
    // 3am UTC on the 24th is the evening of the 23rd in Ventura County.
    expect(formatNewsDate(new Date("2026-10-24T03:00:00Z"), NOW)).toEqual({ label: "Oct 23", dateTime: "2026-10-23" });
    expect(formatNewsDate("2026-10-24T03:00:00Z", NOW)?.label).toBe("Oct 23");
    expect(formatNewsDate("2026-10-24T19:30:00-07:00", NOW)?.label).toBe("Oct 24");
  });

  it("leaves the year off posts up to 11 months old, even across a year boundary", () => {
    expect(formatNewsDate("2025-12-15", NOW)?.label).toBe("Dec 15");
    expect(formatNewsDate("2025-11-27", NOW)?.label).toBe("Nov 27");
  });

  it("adds the year to posts older than 11 months", () => {
    expect(formatNewsDate("2025-11-26", NOW)).toEqual({ label: "Nov 26, 2025", dateTime: "2025-11-26" });
    expect(formatNewsDate("2024-03-01", NOW)?.label).toBe("Mar 1, 2024");
  });

  it("clamps the 11-month threshold to the end of a short month", () => {
    // 11 months before Jan 31 2027 is Feb 28 2026.
    const jan31 = new Date("2027-01-31T20:00:00Z");
    expect(formatNewsDate("2026-02-28", jan31)?.label).toBe("Feb 28");
    expect(formatNewsDate("2026-02-27", jan31)?.label).toBe("Feb 27, 2026");
  });

  it("uses the current time when now is not given", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    try {
      expect(formatNewsDate("2025-10-01")?.label).toBe("Oct 1, 2025");
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns null for an invalid date", () => {
    expect(formatNewsDate("not a date", NOW)).toBeNull();
    expect(formatNewsDate("2026-02-30", NOW)).toBeNull();
    expect(formatNewsDate(new Date(Number.NaN), NOW)).toBeNull();
  });
});

const base: NewsCardProps = {
  href: "/news/example-post",
  employer: { name: "Example Logistics" },
  date: "2026-10-24",
  title: "Hiring drivers in Ventura and Oxnard",
  excerpt: "Paid onboarding, local routes.",
  type: "opening",
  now: NOW,
};

describe("NewsCard", () => {
  it("is one link to the post with no buttons inside", () => {
    render(<NewsCard {...base} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/news/example-post");
    expect(links[0]).toHaveClass("vcc-news");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the employer and the date in a time element", () => {
    const { container } = render(<NewsCard {...base} />);
    expect(container.querySelector(".vcc-news__by")).toHaveTextContent("Example Logistics");
    const time = container.querySelector("time");
    expect(time).toHaveAttribute("dateTime", "2026-10-24");
    expect(time).toHaveTextContent(/^Oct 24$/);
  });

  it("keeps the name and the date in one flex item, so the date follows a long name", () => {
    const { container } = render(<NewsCard {...base} />);
    const item = container.querySelector(".vcc-news__date")?.parentElement;
    expect(item?.parentElement).toBe(container.querySelector(".vcc-news__by"));
    expect(item).toHaveClass("min-w-0", "flex-1");
    expect(item).toHaveTextContent("Example Logistics · Oct 24");
  });

  it("adds the year for an old post", () => {
    const { container } = render(<NewsCard {...base} date="2025-06-02" />);
    expect(container.querySelector("time")).toHaveTextContent("Jun 2, 2025");
  });

  it("renders the title as an h3 by default and at the level given", () => {
    render(<NewsCard {...base} />);
    expect(screen.getByRole("heading", { level: 3, name: base.title })).toHaveClass("vcc-news__title");
    cleanup();
    render(<NewsCard {...base} headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: base.title })).toBeInTheDocument();
  });

  it("shows the whole excerpt, unclamped, as plain text", () => {
    const { container } = render(<NewsCard {...base} excerpt="<b>Bold</b> claim" />);
    const excerpt = container.querySelector(".vcc-news__excerpt");
    expect(excerpt?.className).toBe("vcc-news__excerpt");
    expect(excerpt?.textContent).toBe("<b>Bold</b> claim");
    expect(excerpt?.querySelector("b")).toBeNull();
  });

  it.each([
    ["opening", "Opening", "vcc-tag--accent"],
    ["update", "Update", "vcc-tag--brand"],
    ["event", "Event", "vcc-tag--success"],
  ] as const)("maps type %s to the %s Tag", (type, label, variant) => {
    const { container } = render(<NewsCard {...base} type={type} />);
    const tags = container.querySelectorAll(".vcc-tag");
    expect(tags).toHaveLength(1);
    expect(tags[0]?.textContent).toBe(label);
    expect(tags[0]).toHaveClass("vcc-tag", variant);
  });

  it("uses Read more by default and the link label given", () => {
    const { container } = render(<NewsCard {...base} />);
    expect(container.querySelector(".vcc-news__link")).toHaveTextContent(/^Read more$/);
    cleanup();
    const event = render(<NewsCard {...base} type="event" linkLabel="Register" />);
    expect(event.container.querySelector(".vcc-news__link")).toHaveTextContent(/^Register$/);
  });

  it("shows aria-hidden initials without a logo, and the logo with its alt when given", () => {
    const { container } = render(<NewsCard {...base} />);
    const avatar = container.querySelector(".vcc-news__avatar");
    expect(avatar).toHaveTextContent("EL");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    cleanup();
    render(<NewsCard {...base} employer={{ name: "Example Logistics", logoUrl: "/test/logo.png" }} />);
    expect(screen.getByRole("img", { name: "Example Logistics logo" })).toBeInTheDocument();
  });

  it("uses initials given by the consumer", () => {
    const { container } = render(<NewsCard {...base} employer={{ name: "Example Logistics", initials: "Ex" }} />);
    expect(container.querySelector(".vcc-news__avatar")).toHaveTextContent("Ex");
  });

  it("omits the date line for an invalid date rather than crash", () => {
    const { container } = render(<NewsCard {...base} date="bad" />);
    expect(container.querySelector("time")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("calls onClick for analytics", async () => {
    const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
    render(<NewsCard {...base} onClick={onClick} />);
    await userEvent.click(screen.getByRole("link"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
