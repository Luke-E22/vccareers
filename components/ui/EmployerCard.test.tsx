// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MouseEvent } from "react";
import { EmployerCard, employerInitials, type ClaimedEmployerCardProps } from "./EmployerCard";

afterEach(cleanup);

const base: ClaimedEmployerCardProps = {
  href: "/directory/example-health",
  name: "Example Health",
  city: "Ventura",
  industry: "Healthcare",
  summary: "Hospitals and clinics across the county.",
  logoUrl: "/test/example-logo.png",
  hiringFor: ["Registered nurse", "Medical assistant"],
};

describe("EmployerCard", () => {
  it("is one link to the profile with no buttons inside", () => {
    render(<EmployerCard {...base} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/directory/example-health");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("defaults to the member variant: Member badge, logo, hiring tags, View profile", () => {
    const { container } = render(<EmployerCard {...base} />);
    const link = screen.getByRole("link");
    expect(link.className).toMatch(/^vcc-employer(\s|$)/);
    expect(link).not.toHaveClass("vcc-employer--featured");
    expect(link).not.toHaveClass("vcc-employer--basic");
    const badge = container.querySelector(".vcc-employer__badge");
    expect(badge).toHaveTextContent(/^Member$/);
    expect(badge).toHaveClass("vcc-tag", "vcc-tag--brand");
    expect(screen.getByRole("img", { name: "Example Health logo" })).toBeInTheDocument();
    expect(screen.getByText("Hiring for")).toBeInTheDocument();
    expect(container.querySelector(".vcc-employer__foot")).toHaveTextContent("View profile");
  });

  it("labels the featured variant exactly Featured employer with the highlight Tag", () => {
    const { container } = render(<EmployerCard {...base} status="featured" />);
    expect(screen.getByRole("link")).toHaveClass("vcc-employer", "vcc-employer--featured");
    const badge = container.querySelector(".vcc-employer__badge");
    expect(badge?.textContent).toBe("Featured employer");
    expect(badge).toHaveClass("vcc-tag", "vcc-tag--highlight");
    expect(container.querySelectorAll(".vcc-employer__badge")).toHaveLength(1);
    expect(screen.queryByText("Member")).toBeNull();
    expect(screen.queryByText(/top match/i)).toBeNull();
    expect(container.querySelector(".vcc-employer__foot")).toHaveTextContent("See open roles");
    expect(container.querySelectorAll(".vcc-employer__tags .vcc-tag")).toHaveLength(2);
  });

  it("renders a basic listing with initials, no hiring tags, the Basic listing line and the claim foot", () => {
    const { container } = render(<EmployerCard {...base} status="basic" claimHref="/join?claim=example-health" />);
    expect(screen.getByRole("link")).toHaveClass("vcc-employer", "vcc-employer--basic");
    expect(container.querySelector(".vcc-employer__badge")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    const logo = container.querySelector(".vcc-employer__logo");
    expect(logo).toHaveTextContent("EH");
    expect(logo).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByText("Hiring for")).toBeNull();
    expect(container.querySelector(".vcc-employer__summary")?.textContent).toBe(
      "Basic listing. Hospitals and clinics across the county.",
    );
    expect(container.querySelector(".vcc-employer__foot")).toHaveTextContent("Work here? Claim this listing");
  });

  it("does not repeat Basic listing when the summary already starts with it", () => {
    const { container } = render(
      <EmployerCard {...base} status="basic" claimHref="/join" summary="Basic listing. Machine shop." />,
    );
    expect(container.querySelector(".vcc-employer__summary")?.textContent).toBe("Basic listing. Machine shop.");
  });

  it("links a basic listing to its claimHref, the claim flow on Join, not to the profile", () => {
    render(<EmployerCard {...base} status="basic" claimHref="/join?claim=example-health" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/join?claim=example-health");
  });

  it("requires claimHref on basic listings only (types), and links claimed cards to the profile", () => {
    // @ts-expect-error a basic listing must say where its claim link goes
    const basic = <EmployerCard {...base} status="basic" />;
    expect(basic).toBeTruthy();
    // @ts-expect-error claimHref is for basic listings only
    render(<EmployerCard {...base} claimHref="/join?claim=example-health" />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/directory/example-health");
  });

  it("keeps the browser's 14px margins on the city line, as the preview does", () => {
    const { container } = render(<EmployerCard {...base} />);
    expect(container.querySelector(".vcc-employer__meta")).toHaveClass("my-3.5");
  });

  it("falls back to aria-hidden initials when there is no logo", () => {
    const { container } = render(<EmployerCard {...base} logoUrl={null} />);
    expect(screen.queryByRole("img")).toBeNull();
    const logo = container.querySelector(".vcc-employer__logo");
    expect(logo).toHaveTextContent("EH");
    expect(logo).toHaveAttribute("aria-hidden", "true");
  });

  it("shows the name as a heading, and the city and industry", () => {
    const { container } = render(<EmployerCard {...base} headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Example Health" })).toHaveClass("vcc-employer__name");
    const meta = container.querySelector(".vcc-employer__meta");
    expect(meta).toHaveTextContent("Ventura · Healthcare");
    expect(meta?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("lists at most four career types", () => {
    const { container } = render(<EmployerCard {...base} hiringFor={["A", "B", "C", "D", "E", "F"]} />);
    const tags = Array.from(container.querySelectorAll(".vcc-employer__tags .vcc-tag"));
    expect(tags.map((t) => t.textContent)).toEqual(["A", "B", "C", "D"]);
    tags.forEach((t) => expect(t).toHaveClass("vcc-tag--muted"));
  });

  it("omits the hiring block when there is nothing to list", () => {
    render(<EmployerCard {...base} hiringFor={[]} />);
    expect(screen.queryByText("Hiring for")).toBeNull();
  });

  it("calls onClick for analytics", async () => {
    const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
    render(<EmployerCard {...base} status="featured" onClick={onClick} />);
    await userEvent.click(screen.getByRole("link"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("employerInitials", () => {
  it.each([
    ["Curri", "Cu"],
    ["Community Memorial Health", "CM"],
    ["Haas Automation", "HA"],
    ["Ventura College", "VC"],
    ["The Trade Desk", "TD"],
    ["County of Ventura", "CV"],
    ["Amgen, Inc.", "Am"],
    ["  ", ""],
  ])("%s -> %s", (name, initials) => {
    expect(employerInitials(name)).toBe(initials);
  });
});
