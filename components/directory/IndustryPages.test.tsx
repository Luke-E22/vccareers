// @vitest-environment jsdom
/** Industry page employers band (24 cards, then See all) and the industries index. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { EmployerCardData } from "@/lib/data/types";
import { INDUSTRY_EMPLOYER_LIMIT, IndustryEmployers } from "./IndustryEmployers";
import { IndustryIndex, IndustryIndexHeader, industryCountLine } from "./IndustryIndex";

afterEach(cleanup);

function employers(n: number, members = 0): EmployerCardData[] {
  return Array.from({ length: n }, (_, i) => ({
    slug: `employer-${i}`,
    href: `/directory/employer-${i}`,
    name: `Employer ${i}`,
    city: "Ventura",
    cities: ["Ventura"],
    region: ["west"],
    industry: "Healthcare",
    industrySlug: "healthcare",
    summary: "Cares for people in Ventura.",
    logoUrl: null,
    status: i < members ? "member" : "basic",
    hiringFor: [],
  }));
}

describe("IndustryEmployers", () => {
  it("shows at most 24 cards and sends the rest to the filtered directory", () => {
    render(<IndustryEmployers industrySlug="healthcare" industryName="Healthcare" employers={employers(30, 2)} total={61} />);
    const band = screen.getByRole("region", { name: "Employers" });
    expect(within(band).getAllByRole("listitem")).toHaveLength(INDUSTRY_EMPLOYER_LIMIT);
    expect(within(band).getByText("61 employers")).toBeInTheDocument();
    expect(within(band).getByRole("link", { name: "See all 61 in the directory" })).toHaveAttribute(
      "href",
      "/directory?industry=healthcare",
    );
    // Members first, linking to their profile; basic listings link to the claim flow.
    const links = within(band).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/directory/employer-0");
    expect(links[2]).toHaveAttribute("href", "/join?employer=employer-2");
    expect(band).toHaveTextContent("Members first.");
    expect(screen.queryByText("Featured employer")).toBeNull();
  });

  it("has no See all when every employer fits", () => {
    render(<IndustryEmployers industrySlug="healthcare" industryName="Healthcare" employers={employers(3)} total={3} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("link", { name: /See all/ })).toBeNull();
  });

  it("with none, says so and links to the directory", () => {
    render(<IndustryEmployers industrySlug="energy" industryName="Energy" employers={[]} total={0} />);
    expect(screen.getByText("No employers are listed in Energy yet. Browse the whole directory or try a city name.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
  });
});

describe("industries index", () => {
  const rows = [
    { slug: "healthcare", name: "Healthcare", description: "Hospitals and clinics.", employers: 4, careerTypes: 3 },
    { slug: "energy", name: "Energy", description: null, employers: 0, careerTypes: 1 },
  ];

  it("links every industry to its page with live counts", () => {
    render(<IndustryIndex industries={rows} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByRole("link")).toHaveAttribute("href", "/directory/industries/healthcare");
    expect(within(items[0]!).getByRole("heading", { level: 3, name: "Healthcare" })).toBeInTheDocument();
    expect(items[0]).toHaveTextContent("4 employers · 3 career types");
    expect(within(items[1]!).getByRole("link")).toHaveAttribute("href", "/directory/industries/energy");
    expect(items[1]).toHaveTextContent("No employers listed yet · 1 career type");
  });

  it("words the counts", () => {
    expect(industryCountLine({ employers: 1, careerTypes: 0 })).toBe("1 employer · 0 career types");
    expect(industryCountLine({ employers: 12, careerTypes: 2 })).toBe("12 employers · 2 career types");
  });

  it("has the h1 with one highlight, the breadcrumb and a way back to search", () => {
    const { container } = render(<IndustryIndexHeader industryCount={13} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Employers by industry in Ventura County");
    expect(container.querySelectorAll(".vcc-highlight")).toHaveLength(1);
    expect(screen.getByText("13 industries")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/", "/directory"]);
    expect(within(nav).getByText("Industries")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Search the directory" })).toHaveAttribute("href", "/directory");
  });
});
