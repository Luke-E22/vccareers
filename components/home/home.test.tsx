// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { GovAgency } from "@/lib/data/gov-types";
import type { NewsCardData } from "@/lib/data/news";
import type { EmployerCardData } from "@/lib/data/types";
import { HOME_BANDS, bandTone, homeBands } from "./bands";
import { HomeClosingCta } from "./HomeClosingCta";
import { HomeEmployers, homeEmployers } from "./HomeEmployers";
import { HomeGovernment, govIntro } from "./HomeGovernment";
import { HomeHero } from "./HomeHero";
import { HomeNews } from "./HomeNews";
import { HomeSchools } from "./HomeSchools";
import { HomeStatTiles } from "./HomeStatTiles";
import { HowItWorks } from "./HowItWorks";
import { homeStatTiles } from "./stat-tiles";

afterEach(cleanup);

function employer(partial: Partial<EmployerCardData> & Pick<EmployerCardData, "slug" | "name" | "status">): EmployerCardData {
  return {
    href: `/directory/${partial.slug}`,
    city: "Oxnard",
    cities: ["Oxnard"],
    region: ["west"],
    industry: "Manufacturing",
    industrySlug: "manufacturing",
    summary: "Builds machines in Oxnard.",
    logoUrl: null,
    hiringFor: [],
    ...partial,
  };
}

function post(n: number): NewsCardData {
  return {
    id: `p${n}`,
    slug: `post-${n}`,
    href: `/news/post-${n}`,
    employer: { name: `Employer ${n}`, logoUrl: null },
    date: "2026-10-20T17:00:00Z",
    title: `Post ${n}`,
    excerpt: `Excerpt ${n}`,
    type: "update",
    linkLabel: "Read more",
  };
}

describe("home bands", () => {
  it("alternate surface and surface-warm, never two warm in a row, with one ink band last", () => {
    const tones = HOME_BANDS.map((b) => b.tone);
    expect(tones.filter((t) => t === "ink")).toEqual(["ink"]);
    expect(tones.at(-1)).toBe("ink");
    const light = tones.filter((t) => t !== "ink");
    for (let i = 1; i < light.length; i++) expect(light[i]).not.toBe(light[i - 1]);
    expect(light[0]).toBe("surface");
  });

  it("are in the order of brand patterns.md, with City and County after Employers", () => {
    expect(HOME_BANDS.map((b) => b.id)).toEqual([
      "home-hero",
      "how-it-works",
      "employers",
      "city-and-county",
      "latest-news",
      "schools",
      "join-cta",
    ]);
    expect(bandTone("how-it-works")).toBe("warm");
  });

  it("leave out Latest news before the first post and re-count the tones, so Schools turns surface (audit Q14/G9)", () => {
    const bands = homeBands({ news: false });
    expect(bands.map((b) => b.id)).toEqual(["home-hero", "how-it-works", "employers", "city-and-county", "schools", "join-cta"]);
    expect(bands.map((b) => b.tone)).toEqual(["surface", "warm", "surface", "warm", "surface", "ink"]);
    expect(bandTone("schools", bands)).toBe("surface");
    expect(() => bandTone("latest-news", bands)).toThrow();
    expect(homeBands({ news: true })).toEqual(HOME_BANDS);
    expect(bandTone("schools")).toBe("warm");
  });
});

describe("HomeStatTiles", () => {
  it("renders the numbers it is given, each with its label and source, and the as-of date", () => {
    const tiles = homeStatTiles({ employersListed: 20, careerTypes: 18, govJobsWithPay: 1528, govAgencies: 6, quizzesTaken: null });
    render(<HomeStatTiles tiles={tiles} asOf="Oct 28, 2026" />);
    const stats = screen.getByTestId("home-stats");
    expect(within(stats).getByText("1,528")).toBeInTheDocument();
    expect(within(stats).getByText("City and County jobs with pay")).toBeInTheDocument();
    expect(within(stats).getByText("From the pay schedules of 6 agencies")).toBeInTheDocument();
    expect(within(stats).getByText("18")).toBeInTheDocument();
    expect(within(stats).queryByText(/Quizzes taken/)).not.toBeInTheDocument();
    expect(within(stats).getByText("Live counts as of Oct 28, 2026.")).toBeInTheDocument();
    expect(stats.querySelectorAll("[data-stat]")).toHaveLength(3);
  });

  it("renders nothing when no count is available", () => {
    const { container } = render(<HomeStatTiles tiles={[]} asOf="Oct 28, 2026" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("HomeHero", () => {
  it("has the page h1 with one highlighted phrase, one accent Button and the founding partner caption", () => {
    const { container } = render(<HomeHero tiles={[]} asOf="Oct 28, 2026" />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Find the job you want. Right here.");
    expect(h1.querySelectorAll(".vcc-highlight")).toHaveLength(1);
    expect(container.querySelectorAll(".vcc-btn--accent")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Take the quiz" })).toHaveAttribute("href", "/quiz");
    expect(screen.getByRole("link", { name: "Browse the directory" })).toHaveClass("vcc-btn--secondary");
    expect(screen.getByTestId("founding-partner")).toHaveTextContent("Founding partner: Curri");
    expect(screen.getByRole("link", { name: "Curri" })).toHaveAttribute("href", "/directory/curri");
    expect(screen.getByRole("img", { name: "VC Careers logo" })).toBeInTheDocument();
  });

  it("says who the quiz is for and how long it takes (audit Q11)", () => {
    render(<HomeHero tiles={[]} asOf="Oct 28, 2026" />);
    expect(
      screen.getByText(
        "A free 6-minute career quiz for Ventura County students. See which jobs fit you, what they pay here and who hires for them, from Oxnard to Simi Valley. No account, no email.",
      ),
    ).toBeInTheDocument();
  });
});

describe("HowItWorks", () => {
  it("shows the three steps as columns, none in the accent current state", () => {
    const { container } = render(<HowItWorks tone="warm" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => within(s).getByRole("heading", { level: 3 }).textContent)).toEqual([
      "Take the quiz",
      "See your career types",
      "Meet the employers hiring for them",
    ]);
    expect(container.querySelector(".vcc-step--current")).toBeNull();
  });

  it("offers the quiz again under the steps with a primary, not accent, Button (audit Q5)", () => {
    const { container } = render(<HowItWorks tone="warm" />);
    const button = screen.getByRole("link", { name: "Take the quiz" });
    expect(button).toHaveAttribute("href", "/quiz");
    expect(button).toHaveClass("vcc-btn", "vcc-btn--primary");
    expect(container.querySelector(".vcc-btn--accent")).toBeNull();
    const steps = screen.getByRole("list");
    expect(steps.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("homeEmployers and HomeEmployers", () => {
  it("says what a reader finds, without claiming members keep listings current (audit D7)", () => {
    render(<HomeEmployers tone="surface" employers={[]} />);
    expect(screen.getByText("Public and private employers across the county. Open one to see its careers page.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Members keep/);
  });

  const members = [employer({ slug: "curri", name: "Curri", status: "member" })];
  const basic = Array.from({ length: 7 }, (_, i) => employer({ slug: `basic-${i}`, name: `Basic ${i}`, status: "basic" }));

  it("puts members first, then basic listings, and shows six", () => {
    const shown = homeEmployers([...basic.slice(0, 2), ...members, ...basic.slice(2)]);
    expect(shown).toHaveLength(6);
    expect(shown[0]!.slug).toBe("curri");
    expect(shown.slice(1).every((e) => e.status === "basic")).toBe(true);
  });

  it("links every card, member or basic, to its profile, never to Join", () => {
    render(<HomeEmployers tone="surface" employers={[...members, ...basic]} />);
    const list = screen.getByTestId("home-employers");
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveAttribute("href", "/directory/curri");
    expect(links[1]).toHaveAttribute("href", "/directory/basic-0");
    expect(links[1]).toHaveTextContent("Basic listing");
    expect(links[1]).toHaveTextContent("View profile");
    expect(list.querySelector('a[href*="/join"]')).toBeNull();
    expect(list).toHaveClass("items-start");
    expect(list).not.toHaveTextContent("Featured employer");
    expect(screen.getByRole("link", { name: "See the whole directory" })).toHaveAttribute("href", "/directory");
  });

  it("says what to do when no employer is listed", () => {
    render(<HomeEmployers tone="surface" employers={[]} />);
    expect(screen.queryByTestId("home-employers")).not.toBeInTheDocument();
    expect(screen.getByText(/No employers are listed yet/)).toBeInTheDocument();
  });
});

describe("govIntro and HomeGovernment", () => {
  const agency = (kind: GovAgency["kind"], available: boolean) => ({ kind, available });

  it("names only the agencies in the catalog", () => {
    expect(govIntro([agency("county", true), ...Array(5).fill(agency("city", true)), agency("city", false)])).toBe(
      "Public agencies publish every job they have and what it pays, posted or not. We list them for the County of Ventura and 5 cities so far, with the pay from each agency's own schedule.",
    );
    expect(govIntro([agency("city", true)])).toContain("We list them for 1 city so far");
    expect(govIntro([agency("county", false)])).toBe("Public agencies publish every job they have and what it pays, posted or not.");
  });

  it("links to City and County careers and shows no cards when there are no starter families", () => {
    render(<HomeGovernment tone="warm" agencies={[]} starters={[]} />);
    expect(screen.getByRole("link", { name: "See City and County careers" })).toHaveAttribute("href", "/directory/government");
    expect(screen.queryByTestId("starter-series")).not.toBeInTheDocument();
  });
});

describe("HomeNews", () => {
  it("shows the three newest posts it is given", () => {
    render(<HomeNews tone="surface" posts={[post(1), post(2), post(3), post(4)]} />);
    const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles).toEqual(["Post 1", "Post 2", "Post 3"]);
    expect(screen.queryByTestId("home-news-empty")).not.toBeInTheDocument();
  });

  it("links to all news", () => {
    render(<HomeNews tone="surface" posts={[post(1)]} />);
    expect(screen.getByRole("link", { name: "All news" })).toHaveAttribute("href", "/news");
  });

  it("renders nothing before the first post (audit Q14/G9)", () => {
    const { container } = render(<HomeNews tone="surface" posts={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("HomeSchools and HomeClosingCta", () => {
  it("pitches schools in a brand Callout with a secondary Button to /about/schools", () => {
    const { container } = render(<HomeSchools tone="warm" />);
    expect(container.querySelector(".vcc-callout--brand")).not.toBeNull();
    const button = screen.getByRole("link", { name: "Read the plan for schools" });
    expect(button).toHaveAttribute("href", "/about/schools");
    expect(button).toHaveClass("vcc-btn--secondary");
  });

  it("closes with the ink Callout, an accent Join and an on-ink See membership, both to Join", () => {
    const { container } = render(<HomeClosingCta />);
    expect(container.querySelector("section")).toHaveAttribute("data-tone", "ink");
    expect(screen.getByRole("heading", { level: 2, name: "Hire local. Get listed." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join" })).toHaveClass("vcc-btn--accent");
    expect(screen.getByRole("link", { name: "Join" })).toHaveAttribute("href", "/join");
    expect(screen.getByRole("link", { name: "See membership" })).toHaveClass("vcc-btn--on-ink");
    expect(screen.getByRole("link", { name: "See membership" }).getAttribute("href")).toMatch(/^\/join/);
  });
});
