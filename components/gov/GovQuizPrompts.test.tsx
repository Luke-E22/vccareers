// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GovQuizCallout, GovQuizLink } from "./GovQuizPrompts";

afterEach(cleanup);

describe("GovQuizLink", () => {
  it("is a text link to the quiz with a 44px target", () => {
    render(<GovQuizLink />);
    expect(screen.getByTestId("gov-quiz-link")).toHaveTextContent(
      /^Not sure what you'd like to do\? Take the 6-minute quiz first$/,
    );
    const link = screen.getByRole("link", { name: "Take the 6-minute quiz first" });
    expect(link).toHaveAttribute("href", "/quiz");
    expect(link).toHaveClass("min-h-11", "underline");
    expect(link).not.toHaveClass("vcc-btn");
  });
});

describe("GovQuizCallout", () => {
  it("is a brand Callout with a primary Take the quiz Button", () => {
    const { container } = render(<GovQuizCallout />);
    const callout = screen.getByTestId("gov-quiz-callout");
    expect(callout).toHaveClass("vcc-callout", "vcc-callout--brand");
    expect(screen.getByRole("heading", { name: "Not sure which of these fits you?" })).toBeInTheDocument();
    expect(callout).toHaveTextContent(
      "Take the free career quiz: 40 quick questions, about 6 minutes, no account. Then search here for jobs on your top career types.",
    );
    const button = screen.getByRole("link", { name: "Take the quiz" });
    expect(button).toHaveAttribute("href", "/quiz");
    expect(button).toHaveClass("vcc-btn--primary");
    expect(container.querySelector(".vcc-btn--accent")).toBeNull();
  });
});
