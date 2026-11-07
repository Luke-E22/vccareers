// @vitest-environment jsdom
/**
 * News components rendered with fixture posts (seed mode has none): the grid, the filters, the
 * empty states, the post body's markdown limits, the by-line, event details and JSON-LD.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));
vi.mock("server-only", () => ({}));
vi.mock("@/app/newsletter/actions", () => ({ subscribeToNewsletter: vi.fn() }));

import { toNewsCardData } from "@/lib/data/news";
import { EventDetails } from "./EventDetails";
import { NewsFeedEmpty } from "./NewsFeedEmpty";
import { NewsFilters } from "./NewsFilters";
import { NewsStartsSoon } from "./NewsStartsSoon";
import { NewsGrid } from "./NewsGrid";
import { PostBody } from "./PostBody";
import { PostByline } from "./PostByline";
import { PostJsonLd } from "./PostJsonLd";
import { formatEventStart, formatPostDate } from "./dates";
import { EVENT, NEWS_NOW, OPENING, UPDATE } from "./fixtures";

afterEach(() => {
  cleanup();
  push.mockReset();
  track.mockReset();
});

const INDUSTRIES = [
  { slug: "healthcare", name: "Healthcare" },
  { slug: "manufacturing", name: "Manufacturing" },
];

describe("NewsGrid", () => {
  it("renders one NewsCard per post, in the order given, as a list", () => {
    render(<NewsGrid items={[OPENING, EVENT, UPDATE].map(toNewsCardData)} headingLevel={2} numbered now={NEWS_NOW} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items.map((li) => li.id)).toEqual(["post-1", "post-2", "post-3"]);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Now hiring medical assistants", "Open house for students", "New clinic hours"]);
    const first = within(items[0]!).getByRole("link");
    expect(first).toHaveAttribute("href", "/news/now-hiring-medical-assistants-2026-10-26");
    expect(first).toHaveTextContent("Example Clinic");
    expect(first).toHaveTextContent("Oct 26");
    expect(first).toHaveTextContent("Opening");
    expect(first).toHaveTextContent("Apply");
    // An event that links out says Register; an update with no excerpt shows one made from its body.
    expect(items[1]).toHaveTextContent("Register");
    expect(items[2]).toHaveTextContent("Our Ventura clinic now opens at 7am.");
    expect(items[2]).toHaveTextContent("Read more");
  });

  it("leaves ids off when not numbered", () => {
    render(<NewsGrid items={[OPENING].map(toNewsCardData)} />);
    expect(screen.getByRole("listitem")).not.toHaveAttribute("id");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Now hiring medical assistants");
  });
});

describe("NewsFilters", () => {
  it("shows a Type group and an Industry group of aria-pressed submit buttons, All first", () => {
    render(<NewsFilters type="event" industry={null} industries={INDUSTRIES} />);
    const type = screen.getByRole("group", { name: "Type" });
    const typeButtons = within(type).getAllByRole("button");
    expect(typeButtons.map((b) => b.textContent)).toEqual(["All", "Openings", "Updates", "Events"]);
    for (const b of typeButtons) expect(b).toHaveAttribute("type", "submit");
    expect(within(type).getByRole("button", { name: "Events" })).toHaveAttribute("aria-pressed", "true");
    expect(within(type).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    // A pressed chip submits an empty value, so pressing it again clears the filter.
    expect(within(type).getByRole("button", { name: "Events" })).toHaveAttribute("value", "");
    expect(within(type).getByRole("button", { name: "Openings" })).toHaveAttribute("value", "opening");

    const industry = screen.getByRole("group", { name: "Industry" });
    expect(within(industry).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "Healthcare", "Manufacturing"]);
    expect(within(industry).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  });

  it("each group is a GET form to /news that carries the other group's filter", () => {
    const { container } = render(<NewsFilters type="opening" industry="healthcare" industries={INDUSTRIES} />);
    const forms = [...container.querySelectorAll("form")];
    expect(forms).toHaveLength(2);
    for (const f of forms) {
      expect(f).toHaveAttribute("method", "get");
      expect(f).toHaveAttribute("action", "/news");
    }
    expect(forms[0]!.querySelector('input[type="hidden"]')).toHaveAttribute("name", "industry");
    expect(forms[0]!.querySelector('input[type="hidden"]')).toHaveAttribute("value", "healthcare");
    expect(forms[1]!.querySelector('input[type="hidden"]')).toHaveAttribute("name", "type");
    expect(forms[1]!.querySelector('input[type="hidden"]')).toHaveAttribute("value", "opening");
  });

  it("with JavaScript, a chip navigates to a clean URL without reloading", () => {
    render(<NewsFilters type={null} industry="healthcare" industries={INDUSTRIES} />);
    fireEvent.click(screen.getByRole("button", { name: "Events" }));
    expect(push).toHaveBeenCalledWith("/news?type=event&industry=healthcare", { scroll: false });
    expect(track).toHaveBeenCalledWith("filter_apply", { filter: "type:event" });
  });

  it("pressing All or a pressed chip clears that filter only", () => {
    render(<NewsFilters type="update" industry="healthcare" industries={INDUSTRIES} />);
    fireEvent.click(within(screen.getByRole("group", { name: "Industry" })).getByRole("button", { name: "Healthcare" }));
    expect(push).toHaveBeenLastCalledWith("/news?type=update", { scroll: false });
    fireEvent.click(within(screen.getByRole("group", { name: "Type" })).getByRole("button", { name: "All" }));
    expect(push).toHaveBeenLastCalledWith("/news?industry=healthcare", { scroll: false });
  });

  it("leaves the industry row out when there are no industries", () => {
    render(<NewsFilters type={null} industry={null} industries={[]} />);
    expect(screen.queryByRole("group", { name: "Industry" })).toBeNull();
  });
});

describe("NewsStartsSoon", () => {
  it("before the first post, says the feed is coming and what to do until then (audit Q14/G9)", () => {
    render(<NewsStartsSoon />);
    const card = screen.getByRole("region", { name: "Employer news starts soon" });
    expect(within(card).getByRole("heading", { level: 2, name: "Employer news starts soon" })).toBeInTheDocument();
    expect(card).toHaveTextContent(
      "Local employers will post their openings, events and updates here, in their own words. Until then:",
    );
    const quiz = within(card).getByRole("link", { name: "Take the career quiz" });
    expect(quiz).toHaveAttribute("href", "/quiz");
    expect(quiz).toHaveClass("vcc-btn--primary");
    expect(within(card).getByRole("link", { name: "See City and County jobs and pay" })).toHaveAttribute(
      "href",
      "/directory/government",
    );
    expect(within(card).getByRole("link", { name: "Browse local employers" })).toHaveAttribute("href", "/directory");
    expect(within(card).getByRole("heading", { level: 3, name: "Get local career news" })).toBeInTheDocument();
    expect(card.querySelector('input[name="source"]')).toHaveValue("news");
    expect(card).toHaveTextContent("Employers: membership opens soon. Tell us you want to post.");
    expect(within(card).getByRole("link", { name: "Tell us you want to post." })).toHaveAttribute(
      "href",
      "/contact?topic=employers",
    );
    // Never the closed Join checkout, and never an accent Button (the header keeps the page's one).
    expect(card.querySelector('a[href^="/join"]')).toBeNull();
    expect(card.querySelector(".vcc-btn--accent")).toBeNull();
  });
});

describe("NewsFeedEmpty", () => {
  it("with filters on, offers to clear them", () => {
    render(<NewsFeedEmpty />);
    expect(screen.getByRole("heading", { name: "No posts match these filters" })).toBeInTheDocument();
    expect(screen.getByText(/Clear a filter/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all news" })).toHaveAttribute("href", "/news");
  });
});

describe("PostBody", () => {
  it("renders paragraphs, lists, links, bold and italic", () => {
    const { container } = render(<PostBody markdown={OPENING.body} />);
    expect(container.querySelector("strong")).toHaveTextContent("two full-time openings");
    expect(container.querySelectorAll("ul > li")).toHaveLength(2);
    const link = screen.getByRole("link", { name: "Read the job description" });
    expect(link).toHaveAttribute("href", "https://example.com/jobs/ma");
    expect(link).toHaveAttribute("rel", "nofollow ugc");
  });

  it("keeps only the allowed elements and their text", () => {
    const md = [
      "# A heading",
      "",
      "> A quote",
      "",
      "1. One",
      "2. Two",
      "",
      "`code` and ~~struck~~ and an image ![alt text](https://example.com/x.png)",
      "",
      "<script>alert(1)</script><b>raw html</b>",
      "",
      "| a | b |",
      "|---|---|",
    ].join("\n");
    const { container } = render(<PostBody markdown={md} />);
    const tags = new Set([...container.firstElementChild!.querySelectorAll("*")].map((el) => el.tagName.toLowerCase()));
    for (const tag of tags) expect(["p", "ul", "ol", "li", "a", "strong", "em"]).toContain(tag);
    expect(container.querySelector("ol")?.querySelectorAll("li")).toHaveLength(2);
    expect(container).toHaveTextContent("A heading");
    expect(container).toHaveTextContent("A quote");
    expect(container).toHaveTextContent("code and ~~struck~~");
    expect(container.querySelector("img, script, b, h1, blockquote, code")).toBeNull();
    expect(container.innerHTML).not.toContain("<script");
    expect(container.textContent).not.toContain("raw html");
  });

  it("drops unsafe link targets", () => {
    render(<PostBody markdown="[Click](javascript:alert(1)) and [ok](https://example.com)" />);
    expect(screen.getByText("Click").closest("a")?.getAttribute("href") ?? "").not.toMatch(/javascript/i);
    expect(screen.getByRole("link", { name: "ok" })).toHaveAttribute("href", "https://example.com");
  });
});

describe("PostByline, EventDetails, dates and JSON-LD", () => {
  it("by-line links the employer to their profile and shows the type", () => {
    render(<PostByline employer={{ slug: "example-works", name: "Example Works", logoUrl: null }} type="event" />);
    expect(screen.getByRole("link", { name: "Example Works" })).toHaveAttribute("href", "/directory/example-works");
    expect(screen.getByText("Event")).toBeInTheDocument();
  });

  it("by-line shows the logo with its alt text", () => {
    render(<PostByline employer={{ slug: "example-works", name: "Example Works", logoUrl: "/test/logo.png" }} type="opening" />);
    expect(screen.getByRole("img", { name: "Example Works logo" })).toBeInTheDocument();
  });

  it("formats dates in Ventura County time", () => {
    expect(formatPostDate("2026-10-26T18:00:00Z")).toBe("October 26, 2026");
    expect(formatPostDate("2026-10-27T03:00:00Z")).toBe("October 26, 2026");
    expect(formatEventStart(EVENT.event_starts_at)).toBe("Wednesday, November 11, 2026 at 6:00 PM PST");
    expect(formatPostDate("nope")).toBeNull();
  });

  it("event details show when and where, and say when the event has passed", () => {
    const { rerender } = render(<EventDetails startsAt={EVENT.event_starts_at} location={EVENT.event_location} passed={false} />);
    expect(screen.getByText("When")).toBeInTheDocument();
    expect(screen.getByText("Wednesday, November 11, 2026 at 6:00 PM PST")).toBeInTheDocument();
    expect(screen.getByText("Example Works, 100 Example Way, Camarillo")).toBeInTheDocument();
    rerender(<EventDetails startsAt={EVENT.event_starts_at} location={null} passed />);
    expect(screen.getByText("This event has passed")).toBeInTheDocument();
    expect(screen.queryByText("Where")).toBeNull();
  });

  it("JSON-LD has breadcrumbs for every post and an Event for events", () => {
    const { container, rerender } = render(
      <PostJsonLd
        slug={EVENT.slug}
        title={EVENT.title}
        excerpt={EVENT.excerpt!}
        type="event"
        eventStartsAt={EVENT.event_starts_at}
        eventLocation={EVENT.event_location}
        employerName={EVENT.employer.name}
      />,
    );
    const data = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.innerHTML) as Array<Record<string, unknown>>;
    expect(data.map((d) => d["@type"])).toEqual(["BreadcrumbList", "Event"]);
    expect(data[1]).toMatchObject({ name: "Open house for students", startDate: EVENT.event_starts_at, organizer: { name: "Example Works" } });
    expect(String(data[1]!.url)).toMatch(/\/news\/open-house-2026-10-25$/);

    rerender(
      <PostJsonLd
        slug={OPENING.slug}
        title="Tag </script><b>x</b>"
        excerpt="e"
        type="opening"
        eventStartsAt={null}
        eventLocation={null}
        employerName="Example Clinic"
      />,
    );
    const script = container.querySelector('script[type="application/ld+json"]')!;
    expect(script.innerHTML).not.toContain("</script>");
    expect((JSON.parse(script.innerHTML) as unknown[]).length).toBe(1);
  });
});
