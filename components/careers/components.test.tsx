// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { EmployerMatch, Institution, PathwayStep } from "@/lib/data/types";
import { CareerDescription } from "./CareerDescription";
import { CareerEmployers, directoryHref, employerCardProps, orderForCareerPage } from "./CareerEmployers";
import { CareerPathway, stepLinks, stepMeta } from "./CareerPathway";
import { CareerStats } from "./CareerStats";
import { publicJobMeta } from "./PublicJobs";

afterEach(cleanup);

const college: Institution = {
  id: "i1",
  slug: "ventura-college",
  name: "Ventura College",
  type: "community_college",
  city: "Ventura",
  url: "https://www.venturacollege.edu/",
  source_url: null,
};

function step(position: number, extra: Partial<PathwayStep> = {}): PathwayStep {
  return {
    position,
    title: `Step title ${position}`,
    body: `Step body ${position}.`,
    duration_text: null,
    cost_text: null,
    url: null,
    source_url: null,
    institution: null,
    ...extra,
  };
}

describe("CareerPathway helpers", () => {
  it("makes meta Tags from duration and cost, skipping empty ones", () => {
    expect(stepMeta({ duration_text: "2 years", cost_text: "$46 per unit" })).toEqual(["2 years", "$46 per unit"]);
    expect(stepMeta({ duration_text: null, cost_text: "  " })).toEqual([]);
  });
  it("links the institution and a separate program page", () => {
    const links = stepLinks({ url: "https://www.venturacollege.edu/nursing", institution: college });
    expect(links.institution).toEqual({ name: "Ventura College", href: "https://www.venturacollege.edu/" });
    expect(links.details).toBe("https://www.venturacollege.edu/nursing");
  });
  it("does not repeat a program link that is the institution's own page", () => {
    expect(stepLinks({ url: "https://www.venturacollege.edu", institution: college }).details).toBeNull();
  });
  it("names an institution without a site and links a step with no institution", () => {
    const noUrl = stepLinks({ url: null, institution: { ...college, url: null } });
    expect(noUrl.institution).toBeNull();
    expect(noUrl.institutionName).toBe("Ventura College");
    expect(stepLinks({ url: "https://www.dmv.ca.gov/", institution: null }).details).toBe("https://www.dmv.ca.gov/");
  });
});

describe("CareerPathway", () => {
  it("renders every step in order with its Tags and links", () => {
    render(
      <>
        <h2 id="path">How to get there</h2>
        <CareerPathway
          labelledBy="path"
          steps={[
            step(3, { title: "Pass the NCLEX" }),
            step(1, {
              title: "Take prerequisites at Ventura College",
              institution: college,
              url: "https://www.venturacollege.edu/nursing",
              duration_text: "1 year",
              cost_text: "$46 per unit",
            }),
            step(2, { body: null }),
          ]}
        />
      </>,
    );
    const list = screen.getByRole("list", { name: "How to get there" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByRole("heading", { level: 3 })).toHaveTextContent("Take prerequisites at Ventura College");
    expect(within(items[0]!).getByText("1 year")).toBeInTheDocument();
    expect(within(items[0]!).getByText("$46 per unit")).toBeInTheDocument();
    expect(within(items[0]!).getByRole("link", { name: "Ventura College" })).toHaveAttribute("href", "https://www.venturacollege.edu/");
    expect(within(items[0]!).getByRole("link", { name: "More details about step 1" })).toBeInTheDocument();
    expect(within(items[2]!).getByRole("heading", { level: 3 })).toHaveTextContent("Pass the NCLEX");
  });
});

function match(slug: string, status: "member" | "basic", extra: Partial<EmployerMatch> = {}): EmployerMatch {
  return {
    slug,
    href: `/directory/${slug}`,
    name: slug.replace(/-/g, " "),
    city: "Oxnard",
    cities: ["Oxnard"],
    region: ["west"],
    industry: "Healthcare",
    industrySlug: "healthcare",
    summary: "A local employer.",
    logoUrl: null,
    status,
    hiringFor: ["Registered nurse"],
    matchedCareerTypes: ["registered-nurse"],
    inRegion: false,
    ...extra,
  };
}

describe("CareerEmployers", () => {
  it("builds member and basic cards, never featured", () => {
    expect(employerCardProps(match("cmh", "member")).status).toBe("member");
    const basic = employerCardProps(match("haas-automation", "basic"));
    expect(basic).toMatchObject({ status: "basic", href: "/directory/haas-automation" });
    expect("claimHref" in basic).toBe(false);
    expect(directoryHref("registered-nurse")).toBe("/directory?career_type=registered-nurse");
  });
  it("puts members first and caps the grid", () => {
    const list = [match("b1", "basic"), match("m1", "member"), match("b2", "basic"), match("m2", "member")];
    expect(orderForCareerPage(list).map((e) => e.slug)).toEqual(["m1", "m2", "b1", "b2"]);
    expect(orderForCareerPage(list, 3)).toHaveLength(3);
  });
  it("links every card to its profile with View profile, and no Featured employer label", () => {
    render(<CareerEmployers careerTypeSlug="registered-nurse" employers={[match("haas", "basic"), match("cmh", "member")]} />);
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/directory/cmh");
    expect(links[1]).toHaveAttribute("href", "/directory/haas");
    expect(links[1]).toHaveTextContent("Basic listing");
    expect(links[1]).toHaveTextContent("View profile");
    expect(links[1]).not.toHaveTextContent("Claim this listing");
    expect(screen.queryByText("Featured employer")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all in the directory" })).toHaveAttribute(
      "href",
      "/directory?career_type=registered-nurse",
    );
  });
  it("says what to do next when no employer lists the career", () => {
    render(<CareerEmployers careerTypeSlug="product-designer" employers={[]} />);
    expect(screen.getByText(/No employers in our directory list this career yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
  });
});

describe("CareerDescription", () => {
  it("renders paragraphs, lists, emphasis and links only", () => {
    const { container } = render(
      <CareerDescription
        markdown={"# Heading\n\nFirst **bold** and *em* with a [link](https://example.org).\n\n- one\n- two\n\n![img](x.png)\n\n<b>raw</b>"}
      />,
    );
    expect(container.querySelector("h1")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("strong")).toHaveTextContent("bold");
    expect(container.querySelector("em")).toHaveTextContent("em");
    expect(screen.getByRole("link", { name: "link" })).toHaveAttribute("href", "https://example.org");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container).toHaveTextContent("Heading");
  });
});

describe("CareerStats", () => {
  const sourced = {
    median_pay_annual: 134832,
    entry_pay_annual: 109831,
    openings_annual: 306,
    training_years_min: 3,
    training_years_max: 4,
    pay_source: "California EDD LMI, OEWS, Oxnard-Thousand Oaks-Ventura MSA, SOC 29-1141 Registered Nurses",
    pay_as_of: "2026-03-31",
    openings_source: "California EDD LMI, Long-Term Occupational Employment Projections 2023-2033",
    openings_as_of: "2023-01-01",
  };
  it("shows each figure under its label, the sources and the medians Callout", () => {
    render(<CareerStats careerType={sourced} />);
    const stats = screen.getByTestId("career-stats");
    expect(within(stats).getByText("$134,832")).toBeInTheDocument();
    expect(within(stats).getByText("Entry pay a year (25th percentile)")).toBeInTheDocument();
    expect(within(stats).getByText("3 to 4 years")).toBeInTheDocument();
    expect(screen.getByText(/^Pay: California EDD LMI, OEWS/)).toHaveTextContent("As of Mar 2026.");
    expect(screen.getByRole("heading", { name: "Pay figures are county medians" })).toBeInTheDocument();
  });
  it("says Not published for each missing figure", () => {
    render(
      <CareerStats
        careerType={{ ...sourced, median_pay_annual: null, entry_pay_annual: null, pay_as_of: null, openings_annual: null }}
      />,
    );
    expect(within(screen.getByTestId("career-stats")).getAllByText("Not published")).toHaveLength(3);
    expect(screen.getByText(/No county median is published/)).toBeInTheDocument();
  });
});

describe("publicJobMeta", () => {
  it("names the agency and its published pay range with the as-of month", () => {
    expect(
      publicJobMeta({ agencyName: "County of Ventura", annualMin: 52000, annualMax: 70000, payAsOf: "2026-07-01" }),
    ).toBe("County of Ventura · $52,000 to $70,000 a year (as of Jul 2026)");
    expect(publicJobMeta({ agencyName: "City of Oxnard", annualMin: null, annualMax: null, payAsOf: null })).toBe(
      "City of Oxnard · Pay not published",
    );
  });
});
