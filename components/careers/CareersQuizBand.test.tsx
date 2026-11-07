// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CareersQuizBand, toneAfter } from "./CareersQuizBand";
import { OnetAttribution } from "./OnetAttribution";

afterEach(cleanup);

describe("CareersQuizBand", () => {
  it("offers the quiz with the eyebrow, heading, body and a primary Button to /quiz", () => {
    const { container } = render(<CareersQuizBand tone="surface" />);
    const band = screen.getByRole("region", { name: "See which careers fit you" });
    expect(band).toHaveAttribute("id", "careers-quiz");
    expect(band).toHaveAttribute("data-tone", "surface");
    expect(screen.getByText("Not sure yet")).toHaveClass("type-eyebrow");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("See which careers fit you");
    expect(
      screen.getByText(
        "40 quick questions. About 6 minutes. No account, no email. You'll see your top career types and the employers here who hire for them.",
      ),
    ).toBeInTheDocument();
    const button = screen.getByRole("link", { name: "Take the quiz" });
    expect(button).toHaveAttribute("href", "/quiz");
    expect(button).toHaveClass("vcc-btn--primary");
    // The header's Button is the page's one accent.
    expect(container.querySelector(".vcc-btn--accent")).toBeNull();
  });

  it("keeps the O*NET credit last, after the Button", () => {
    render(
      <CareersQuizBand tone="warm">
        <OnetAttribution className="mt-12" />
      </CareersQuizBand>,
    );
    const button = screen.getByRole("link", { name: "Take the quiz" });
    const credit = screen.getByTestId("onet-attribution");
    expect(button.compareDocumentPosition(credit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("region", { name: "See which careers fit you" })).toHaveAttribute("data-tone", "warm");
  });

  it("toneAfter alternates the grounds, so two warm bands never meet", () => {
    expect(toneAfter("warm")).toBe("surface");
    expect(toneAfter("surface")).toBe("warm");
  });
});
