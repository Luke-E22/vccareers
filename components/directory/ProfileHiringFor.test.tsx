// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ProfileHiringFor, careerTypeHref } from "./ProfileHiringFor";

afterEach(cleanup);

const region = () => screen.getByRole("region", { name: "Hiring for" });

describe("ProfileHiringFor", () => {
  it("links each career type Tag to its career type page", () => {
    render(
      <ProfileHiringFor
        employerName="Curri"
        hiringFor={[
          { slug: "truck-driver-cdl", title: "Truck driver (CDL)", note: null },
          { slug: "dispatcher", title: "Dispatcher", note: null },
        ]}
      />,
    );
    const list = within(region()).getByRole("list", { name: "Career types Curri hires for" });
    expect(within(list).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/quiz/careers/truck-driver-cdl",
      "/quiz/careers/dispatcher",
    ]);
    expect(careerTypeHref("dispatcher")).toBe("/quiz/careers/dispatcher");
    // The page's one highlight phrase.
    expect(region().querySelectorAll(".vcc-highlight")).toHaveLength(1);
  });

  it("shows the employer's note under its Tag", () => {
    render(
      <ProfileHiringFor employerName="Curri" hiringFor={[{ slug: "dispatcher", title: "Dispatcher", note: " Night shifts " }]} />,
    );
    expect(within(region()).getByText("Night shifts")).toBeInTheDocument();
  });

  it("with none listed, links the next step it names", () => {
    render(<ProfileHiringFor employerName="Port of Hueneme" hiringFor={[]} />);
    expect(region()).toHaveTextContent(
      "No career types are listed for Port of Hueneme yet. Browse the directory to see who hires for the careers you want.",
    );
    expect(within(region()).getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
    expect(within(region()).queryByRole("list")).toBeNull();
  });
});
