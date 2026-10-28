// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MapPin, TrendingUp } from "lucide-react";
import { Tag, TagGroup } from "./Tag";

afterEach(cleanup);

describe("Tag", () => {
  it("renders a read-only span by default", () => {
    render(<Tag>Oxnard</Tag>);
    const tag = screen.getByText("Oxnard");
    expect(tag.tagName).toBe("SPAN");
    expect(tag).toHaveClass("vcc-tag");
    expect(tag.className).not.toMatch(/vcc-tag--/);
  });

  it("lets a static Tag wrap inside its box instead of overflowing a narrow column", () => {
    render(<Tag variant="accent">Promise program covers tuition</Tag>);
    expect(screen.getByText("Promise program covers tuition")).toHaveClass("max-w-full", "whitespace-normal");
  });

  it.each([
    ["brand", "vcc-tag--brand"],
    ["accent", "vcc-tag--accent"],
    ["success", "vcc-tag--success"],
    ["highlight", "vcc-tag--highlight"],
    ["muted", "vcc-tag--muted"],
  ] as const)("maps the %s variant to %s", (variant, className) => {
    render(<Tag variant={variant}>Label</Tag>);
    expect(screen.getByText("Label")).toHaveClass("vcc-tag", className);
  });

  it("draws a leading 16px icon hidden from assistive tech", () => {
    render(
      <Tag variant="success" icon={TrendingUp}>
        In demand
      </Tag>,
    );
    const tag = screen.getByText("In demand");
    const svg = tag.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("width", "16");
    expect(tag.firstElementChild).toBe(svg);
  });

  it("supports the small size", () => {
    render(
      <Tag size="sm" icon={MapPin}>
        Camarillo
      </Tag>,
    );
    const tag = screen.getByText("Camarillo");
    expect(tag).toHaveClass("vcc-tag", "type-caption");
    expect(tag.querySelector("svg")).toHaveAttribute("width", "14");
  });

  it("passes className through", () => {
    render(<Tag className="ml-auto">2 years</Tag>);
    expect(screen.getByText("2 years")).toHaveClass("vcc-tag", "ml-auto");
  });
});

describe("filter Tag", () => {
  it("is a type=button with aria-pressed", () => {
    render(
      <Tag variant="filter" pressed={false}>
        Certificate
      </Tag>,
    );
    const chip = screen.getByRole("button", { name: "Certificate" });
    expect(chip).toHaveAttribute("type", "button");
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip).toHaveClass("vcc-tag", "vcc-tag--filter");
  });

  it("is at least 44px wide (min-w-11), so a one-word chip meets the target size", () => {
    render(
      <Tag variant="filter" pressed={false}>
        All
      </Tag>,
    );
    expect(screen.getByRole("button", { name: "All" })).toHaveClass("min-w-11", "justify-center");
  });

  it("reflects the pressed state and calls onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <Tag variant="filter" pressed={false} onClick={onClick}>
        High school
      </Tag>,
    );
    await user.click(screen.getByRole("button", { name: "High school" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Tag variant="filter" pressed onClick={onClick}>
        High school
      </Tag>,
    );
    expect(screen.getByRole("button", { name: "High school", pressed: true })).toBeInTheDocument();
  });

  it("is reachable and toggled from the keyboard", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Tag variant="filter" pressed={false} onClick={onClick}>
        All
      </Tag>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "All" })).toHaveFocus();
    await user.keyboard("[Space]");
    await user.keyboard("[Enter]");
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});

describe("TagGroup", () => {
  it("wraps chips in a labelled group with the space-2 gap", () => {
    render(
      <TagGroup label="Education level">
        <Tag variant="filter" pressed>
          All
        </Tag>
        <Tag variant="filter" pressed={false}>
          Bachelor&rsquo;s
        </Tag>
      </TagGroup>,
    );
    const group = screen.getByRole("group", { name: "Education level" });
    expect(group).toHaveClass("flex", "flex-wrap", "gap-2");
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});

// Type-level contract checks (compiled by tsc, never rendered).
export function _tagTypeContract() {
  return (
    <>
      {/* @ts-expect-error a filter Tag must say whether it is pressed */}
      <Tag variant="filter">All</Tag>
      {/* @ts-expect-error a read-only Tag has no pressed state */}
      <Tag variant="brand" pressed>
        Healthcare
      </Tag>
      {/* @ts-expect-error a TagGroup needs a label */}
      <TagGroup>
        <Tag>Oxnard</Tag>
      </TagGroup>
    </>
  );
}
