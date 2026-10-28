// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Pathway, PathwayStep } from "./PathwayStep";

function Example({ layout }: { layout?: "rail" | "columns" }) {
  return (
    <Pathway layout={layout} aria-label="How to get there">
      <PathwayStep number={1} state="done" title="Finish high school or a GED" body="Take biology and chemistry if you can." meta={["Free"]} />
      <PathwayStep
        number={2}
        state="current"
        title="Earn your prerequisites at Ventura, Oxnard or Moorpark College"
        meta={["1 to 1.5 yrs", { label: "Promise program covers tuition", tone: "accent" }]}
      />
      <PathwayStep number={3} title="Complete the ADN program and pass the NCLEX" meta={["2 yrs"]} />
    </Pathway>
  );
}

afterEach(cleanup);

describe("Pathway and PathwayStep", () => {
  it("renders an ordered list of steps with state classes", () => {
    render(<Example />);
    const list = screen.getByRole("list", { name: "How to get there" });
    expect(list.tagName).toBe("OL");
    expect(list).toHaveClass("vcc-pathway");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveClass("vcc-step", "vcc-step--done");
    expect(items[1]).toHaveClass("vcc-step", "vcc-step--current");
    expect(items[2]).toHaveClass("vcc-step");
    expect(items[2]).not.toHaveClass("vcc-step--done");
    expect(items[2]).not.toHaveClass("vcc-step--current");
  });

  it("shows a check for done, the number otherwise, and says the state in words", () => {
    render(<Example />);
    const [done, current, upcoming] = screen.getAllByRole("listitem");
    const doneNum = done!.querySelector(".vcc-step__num")!;
    expect(doneNum.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(doneNum).toHaveTextContent("Step 1, done");
    expect(current!.querySelector(".vcc-step__num")).toHaveTextContent("2Step 2, current step");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(upcoming!.querySelector(".vcc-step__num")).toHaveTextContent("3Step 3");
    expect(upcoming).not.toHaveAttribute("aria-current");
  });

  it("renders titles as headings and meta as Tags", () => {
    render(<Example />);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
    expect(screen.getByText("Free")).toHaveClass("vcc-tag", "vcc-tag--muted");
    expect(screen.getByText("Promise program covers tuition")).toHaveClass("vcc-tag", "vcc-tag--accent");
  });

  it("lets the step content shrink and long Tags wrap, so the step reflows at 320px", () => {
    render(<Example />);
    const title = screen.getByRole("heading", { level: 3, name: "Finish high school or a GED" });
    expect(title.parentElement).toHaveClass("min-w-0");
    expect(screen.getByText("Promise program covers tuition")).toHaveClass("max-w-full", "whitespace-normal");
  });

  it("supports a different title level", () => {
    render(
      <Pathway>
        <PathwayStep number={1} title="Take the quiz" titleAs="h4" />
      </Pathway>,
    );
    expect(screen.getByRole("heading", { level: 4, name: "Take the quiz" })).toHaveClass("vcc-step__title");
  });

  it("switches to columns from 768px for the How it works strip", () => {
    const { rerender } = render(<Example />);
    expect(screen.getByRole("list")).not.toHaveClass("md:grid");
    rerender(<Example layout="columns" />);
    expect(screen.getByRole("list")).toHaveClass("vcc-pathway", "md:grid", "md:grid-flow-col");
  });
});
