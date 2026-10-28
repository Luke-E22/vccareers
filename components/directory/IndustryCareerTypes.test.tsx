// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { CareerType, EmployerCardData } from "@/lib/data/types";
import { IndustryCareerTypes, industryCareerCardProps, payNote, trainingStat } from "./IndustryCareerTypes";
import { IndustryEmployers } from "./IndustryEmployers";

afterEach(cleanup);

const career = (over: Partial<CareerType>): CareerType => ({
  id: "c1",
  slug: "dispatcher",
  title: "Dispatcher",
  industry: "transportation-logistics",
  summary: "Plan where drivers go.",
  description: null,
  day_in_life: [],
  skills: [],
  onet_codes: [],
  riasec: null,
  riasec_source: null,
  education_level: "high_school",
  training_years_min: 0.1,
  training_years_max: 1,
  paid_training: true,
  setting: "office",
  schedule: "shifts",
  median_pay_annual: 51685,
  entry_pay_annual: 46003,
  pay_source: "EDD",
  pay_as_of: "2026-03-31",
  openings_annual: 45,
  openings_source: "EDD",
  openings_as_of: "2023-01-01",
  in_demand: false,
  in_demand_basis: null,
  related_slugs: [],
  published: true,
  ...over,
});

describe("industry career cards", () => {
  it("formats training as whole years a reader can scan", () => {
    expect(trainingStat(0.1, 1)).toBe("Up to 1 yr");
    expect(trainingStat(0.5, 2)).toBe("Up to 2 yrs");
    expect(trainingStat(0.1, 0.5)).toBe("Under 1 yr");
    expect(trainingStat(4, 4.5)).toBe("4 to 4.5 yrs");
    expect(trainingStat(null, null)).toBeNull();
  });

  it("links to the career type page with pay, training and at most three Tags", () => {
    const props = industryCareerCardProps(career({ in_demand: true }), "Transportation and logistics");
    expect(props.href).toBe("/quiz/careers/dispatcher");
    expect(props.stats).toEqual([
      { value: "$52k", label: "Median pay" },
      { value: "Up to 1 yr", label: "Training" },
    ]);
    expect(props.tags?.map((t) => t.label)).toEqual(["In demand", "Paid training", "High school diploma"]);
  });

  it("notes the pay date only when every shown figure shares one", () => {
    expect(payNote([career({})])).toBe("Median pay in Ventura County, as of Mar 2026. Each career page names its source.");
    expect(payNote([career({}), career({ slug: "b", pay_as_of: "2025-03-31" })])).toBe(
      "Median pay in Ventura County. Each career page names its source and date.",
    );
    expect(payNote([career({ median_pay_annual: null, pay_as_of: null })])).toBeNull();
  });

  it("shows an empty state with a next step", () => {
    render(<IndustryCareerTypes industryName="Agriculture and food" careerTypes={[]} />);
    expect(screen.getByText(/No career types in Agriculture and food yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all career types" })).toHaveAttribute("href", "/quiz/careers");
  });
});

describe("IndustryEmployers", () => {
  const card = (over: Partial<EmployerCardData>): EmployerCardData => ({
    slug: "port-of-hueneme",
    href: "/directory/port-of-hueneme",
    name: "Port of Hueneme",
    city: "Port Hueneme",
    cities: ["Port Hueneme"],
    region: ["west"],
    industry: "Transportation and logistics",
    industrySlug: "transportation-logistics",
    summary: "Trade port.",
    logoUrl: null,
    status: "basic",
    hiringFor: [],
    ...over,
  });

  it("links members to their profile and basic listings to the claim flow, never as featured", () => {
    render(
      <IndustryEmployers
        industrySlug="transportation-logistics"
        industryName="Transportation and logistics"
        employers={[card({ slug: "curri", href: "/directory/curri", name: "Curri", status: "member" }), card({})]}
        total={2}
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/directory/curri");
    expect(links[0]).toHaveTextContent("Member");
    expect(links[1]).toHaveAttribute("href", "/join?employer=port-of-hueneme");
    expect(links[1]).toHaveTextContent("Basic listing");
    expect(screen.queryByText("Featured employer")).toBeNull();
  });
});
