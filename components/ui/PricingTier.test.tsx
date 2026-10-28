// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PricingTier } from "./PricingTier";

const features = [
  { label: "Directory listing with logo and roles", included: true },
  { label: "12 news posts a year", included: true },
  { label: "Featured placement add-on", included: false },
];

afterEach(cleanup);

describe("PricingTier", () => {
  it("renders a regular tier with a secondary Button and no flag", () => {
    const { container } = render(
      <PricingTier
        name="Annual"
        cadence="Post news once a year"
        price="$X"
        period="per year"
        features={features}
        action={{ href: "/join/checkout?tier=annual", label: "Join at this level" }}
      />,
    );
    const tier = container.querySelector(".vcc-tier")!;
    expect(tier).not.toHaveClass("vcc-tier--popular");
    expect(screen.queryByText("Most popular")).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Annual" })).toHaveClass("vcc-tier__name");
    expect(container.querySelector(".vcc-tier__price")).toHaveTextContent("$Xper year");
    const link = screen.getByRole("link", { name: "Join at this level: Annual" });
    expect(link).toHaveAttribute("href", "/join/checkout?tier=annual");
    expect(link).toHaveClass("vcc-btn", "vcc-btn--secondary");
  });

  it("marks the popular tier with the class, the highlight Tag and a primary Button", () => {
    const { container } = render(
      <PricingTier
        name="Monthly"
        cadence="Post news every month"
        price="$X"
        period="per year"
        features={features}
        popular
        action={{ href: "/join/checkout?tier=monthly", label: "Join at this level" }}
      />,
    );
    expect(container.querySelector(".vcc-tier")).toHaveClass("vcc-tier--popular");
    expect(screen.getByText("Most popular")).toHaveClass("vcc-tier__flag", "vcc-tag", "vcc-tag--highlight");
    expect(screen.getByRole("link")).toHaveClass("vcc-btn--primary");
  });

  it("says Price coming soon when the price is null, without a period", () => {
    const { container } = render(
      <PricingTier
        name="Weekly"
        cadence="Post news every week"
        price={null}
        period="per year"
        features={features}
        action={{ href: "/join", label: "Join at this level" }}
      />,
    );
    expect(container.querySelector(".vcc-tier__price")).toHaveTextContent(/^Price coming soon$/);
  });

  it("lists features with checks and marks excluded ones off, in words too", () => {
    render(
      <PricingTier
        name="Annual"
        cadence="Post news once a year"
        price={null}
        features={features}
        action={{ href: "/join", label: "Join at this level" }}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).not.toHaveClass("off");
    expect(items[0]!.querySelector("svg")).toHaveClass("lucide-check");
    expect(items[2]).toHaveClass("off");
    expect(items[2]).toHaveTextContent("Not included: Featured placement add-on");
    // The dash is the non-color cue, so it is drawn in ink-muted (3:1 or more), not the bundle's --line.
    expect(items[2]!.querySelector("svg")).toHaveClass("lucide-minus", "text-ink-muted");
    items.forEach((item) => expect(item.querySelector("svg")).toHaveAttribute("aria-hidden", "true"));
  });

  it("uses a plain anchor for an external action", () => {
    render(
      <PricingTier
        name="Annual"
        cadence="Post news once a year"
        price="$X"
        features={features}
        action={{ href: "https://checkout.example.com/x", label: "Join at this level" }}
      />,
    );
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://checkout.example.com/x");
  });
});
