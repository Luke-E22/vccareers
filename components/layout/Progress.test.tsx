// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Progress } from "./Progress";

afterEach(cleanup);

describe("Progress", () => {
  it("is a progressbar from 1 to total with the current question as its value", () => {
    render(<Progress current={14} total={40} />);
    const bar = screen.getByRole("progressbar", { name: "Question 14 of 40" });
    expect(bar).toHaveClass("vcc-progress");
    expect(bar).toHaveAttribute("aria-valuemin", "1");
    expect(bar).toHaveAttribute("aria-valuemax", "40");
    expect(bar).toHaveAttribute("aria-valuenow", "14");
    // Without a value text, a 1-based range is announced as a percentage that disagrees with the bar.
    expect(bar).toHaveAttribute("aria-valuetext", "Question 14 of 40");
  });

  it("sizes the fill as current over total, like the preview", () => {
    const { container } = render(<Progress current={14} total={40} />);
    const fill = container.querySelector(".vcc-progress > span");
    expect(fill).toHaveStyle({ width: "35%" });
  });

  it("accepts a custom accessible name", () => {
    render(<Progress current={3} total={10} label="Quiz progress, question 3 of 10" />);
    expect(screen.getByRole("progressbar", { name: "Quiz progress, question 3 of 10" })).toHaveAttribute("aria-valuenow", "3");
  });

  it("clamps the value into range", () => {
    const { rerender, container } = render(<Progress current={0} total={40} />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "1");
    expect(bar).toHaveAccessibleName("Question 1 of 40");

    rerender(<Progress current={52} total={40} />);
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(container.querySelector(".vcc-progress > span")).toHaveStyle({ width: "100%" });

    rerender(<Progress current={1} total={0} />);
    expect(bar).toHaveAttribute("aria-valuemax", "1");
    expect(bar).toHaveAttribute("aria-valuenow", "1");
  });
});
