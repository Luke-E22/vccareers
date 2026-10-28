// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Info, Lightbulb } from "lucide-react";
import { Button } from "./Button";
import { Callout } from "./Callout";

afterEach(cleanup);

describe("Callout", () => {
  it("defaults to the highlight variant with an h3 title and a body paragraph", () => {
    const { container } = render(<Callout title="Did you know" body="A short tip." />);
    const callout = container.firstElementChild;
    expect(callout?.className).toBe("vcc-callout");
    const heading = screen.getByRole("heading", { level: 3, name: "Did you know" });
    expect(heading).toHaveClass("vcc-callout__title");
    const body = screen.getByText("A short tip.");
    expect(body.tagName).toBe("P");
    expect(body).toHaveClass("vcc-callout__body");
    expect(container.querySelector(".vcc-callout__actions")).toBeNull();
  });

  it("maps the brand and accent variants", () => {
    const { container, rerender } = render(<Callout variant="brand" title="Pay figures are county medians" />);
    expect(container.firstElementChild).toHaveClass("vcc-callout", "vcc-callout--brand");
    rerender(<Callout variant="accent" title="New program" />);
    expect(container.firstElementChild).toHaveClass("vcc-callout", "vcc-callout--accent");
  });

  it("adds vcc-on-ink to the ink variant so focus rings switch", () => {
    const { container } = render(
      <Callout
        variant="ink"
        title="Not sure where to start?"
        body="A short quiz."
        actions={
          <>
            <Button variant="accent" href="/quiz">
              Take the quiz
            </Button>
            <Button variant="on-ink" href="/careers">
              Browse careers
            </Button>
          </>
        }
      />,
    );
    expect(container.firstElementChild).toHaveClass("vcc-callout", "vcc-callout--ink", "vcc-on-ink");
    const actions = container.querySelector(".vcc-callout__actions");
    expect(actions?.querySelectorAll("a.vcc-btn")).toHaveLength(2);
  });

  it("draws an optional 24px icon hidden from assistive tech", () => {
    const { container } = render(<Callout icon={Lightbulb} title="Did you know" />);
    const svg = container.firstElementChild?.firstElementChild;
    expect(svg?.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("width", "24");
  });

  it("omits the body paragraph when there is no body", () => {
    const { container } = render(<Callout icon={Info} title="Pay figures are county medians" />);
    expect(container.querySelector(".vcc-callout__body")).toBeNull();
    // A title-only callout drops the title's bottom margin, so it centers on the icon.
    expect(container.querySelector(".vcc-callout__title")).toHaveClass("last:mb-0");
  });

  it("uses the requested heading level", () => {
    render(<Callout title="Did you know" headingLevel={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Did you know" })).toBeInTheDocument();
  });

  it("passes id and other attributes through", () => {
    const { container } = render(<Callout id="pay-note" className="mt-8" title="Pay figures are county medians" />);
    expect(container.firstElementChild).toHaveAttribute("id", "pay-note");
    expect(container.firstElementChild).toHaveClass("mt-8");
  });
});
