// @vitest-environment jsdom
/** Industry page employers band (24 cards, then See all) and the industries index. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { EmployerCardData } from "@/lib/data/types";
import type { Industry } from "@/lib/data/types";
import { IndustryHeader, industryEyebrow } from "./IndustryHeader";
import { INDUSTRY_EMPLOYER_LIMIT, IndustryEmployers, industryEmployersIntro } from "./IndustryEmployers";
import {
  GOVERNMENT_INDUSTRY_SLUG,
  IndustryIndex,
  IndustryIndexHeader,
  industriesWithEmployers,
  industryCountLine,
} from "./IndustryIndex";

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
    // Members first; every card links to its profile.
    const links = within(band).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/directory/employer-0");
    expect(links[2]).toHaveAttribute("href", "/directory/employer-2");
    expect(band).toHaveTextContent("Members first. Employers in healthcare that hire here. Open one to see its careers page.");
    expect(band).not.toHaveTextContent(/Members keep/);
    expect(screen.queryByText("Featured employer")).toBeNull();
  });

  it("says what the reader finds, true for any industry, with or without members (audit D7)", () => {
    expect(industryEmployersIntro("Government and public safety", false)).toBe(
      "Employers in government and public safety that hire here. Open one to see its careers page.",
    );
    expect(industryEmployersIntro("Healthcare", true)).toBe(
      "Members first. Employers in healthcare that hire here. Open one to see its careers page.",
    );
    render(<IndustryEmployers industrySlug="education" industryName="Education" employers={employers(4)} total={4} />);
    expect(screen.getByText("Employers in education that hire here. Open one to see its careers page.")).toBeInTheDocument();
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
    { slug: GOVERNMENT_INDUSTRY_SLUG, name: "Government and public safety", description: null, employers: 4, careerTypes: 0 },
    { slug: "energy", name: "Energy", description: null, employers: 0, careerTypes: 1 },
  ];

  it("links every industry it is given to its page with live counts, and no zero half (audit D10)", () => {
    render(<IndustryIndex industries={rows} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByRole("link")).toHaveAttribute("href", "/directory/industries/healthcare");
    expect(within(items[0]!).getByRole("heading", { level: 3, name: "Healthcare" })).toBeInTheDocument();
    expect(items[0]).toHaveTextContent("4 employers · 3 career types");
    expect(items[1]).toHaveTextContent("4 employers");
    expect(items[1]).not.toHaveTextContent("career type");
    expect(items[2]).toHaveTextContent("1 career type");
    for (const item of items) {
      expect(item).not.toHaveTextContent(/No employers listed yet|\b0 /);
    }
  });

  it("adds a link to every City and County job under the government card only", () => {
    render(<IndustryIndex industries={rows} />);
    const links = screen.getAllByRole("link", { name: "Plus every City and County job with its pay" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/directory/government");
    const gov = screen.getAllByRole("listitem")[1]!;
    expect(within(gov).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      `/directory/industries/${GOVERNMENT_INDUSTRY_SLUG}`,
      "/directory/government",
    ]);
  });

  it("words the counts, leaving out a 0", () => {
    expect(industryCountLine({ employers: 1, careerTypes: 0 })).toBe("1 employer");
    expect(industryCountLine({ employers: 0, careerTypes: 2 })).toBe("2 career types");
    expect(industryCountLine({ employers: 12, careerTypes: 2 })).toBe("12 employers · 2 career types");
    expect(industryCountLine({ employers: 0, careerTypes: 0 })).toBe("");
  });

  it("shows only industries with at least one employer", () => {
    expect(industriesWithEmployers(rows).map((r) => r.slug)).toEqual(["healthcare", GOVERNMENT_INDUSTRY_SLUG]);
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

describe("IndustryHeader", () => {
  const industry: Industry = {
    id: "i1",
    slug: "aerospace-defense",
    name: "Aerospace and defense",
    description: "Military bases, defense contractors and aerospace suppliers.",
    icon: null,
    sort_order: 12,
  };

  it("leaves a 0 out of the eyebrow (audit D10)", () => {
    expect(industryEyebrow(4, 0)).toBe("Industry · 4 employers");
    expect(industryEyebrow(0, 0)).toBe("Industry");
    expect(industryEyebrow(1, 1)).toBe("Industry · 1 employer · 1 career type");
    render(<IndustryHeader industry={industry} employerCount={0} careerTypeCount={0} />);
    expect(screen.getByText("Industry")).toBeInTheDocument();
    expect(screen.queryByText(/\b0 /)).toBeNull();
  });
});
