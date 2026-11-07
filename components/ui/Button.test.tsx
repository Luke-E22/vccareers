// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArrowRight } from "lucide-react";
import { Button, buttonClasses } from "./Button";

afterEach(cleanup);

describe("buttonClasses", () => {
  it("defaults to a medium primary button", () => {
    const classes = buttonClasses().split(" ");
    expect(classes).toContain("vcc-btn");
    expect(classes).toContain("vcc-btn--primary");
    expect(classes.some((c) => c === "vcc-btn--sm" || c === "vcc-btn--lg")).toBe(false);
  });

  it("maps every variant and size to its vcc- modifier", () => {
    expect(buttonClasses({ variant: "accent" })).toContain("vcc-btn--accent");
    expect(buttonClasses({ variant: "secondary" })).toContain("vcc-btn--secondary");
    expect(buttonClasses({ variant: "ghost" })).toContain("vcc-btn--ghost");
    expect(buttonClasses({ variant: "on-ink" })).toContain("vcc-btn--on-ink");
    expect(buttonClasses({ size: "sm" })).toContain("vcc-btn--sm");
    expect(buttonClasses({ size: "lg" })).toContain("vcc-btn--lg");
  });

  it("extends the small button's hit area toward 44px and appends className", () => {
    const classes = buttonClasses({ size: "sm", className: "w-full" }).split(" ");
    expect(classes).toEqual(expect.arrayContaining(["relative", "before:absolute", "before:-inset-y-1"]));
    expect(classes.at(-1)).toBe("w-full");
  });
});

describe("Button", () => {
  it("renders a button with type=button by default", () => {
    render(<Button>Take the quiz</Button>);
    const button = screen.getByRole("button", { name: "Take the quiz" });
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("vcc-btn", "vcc-btn--primary");
  });

  it("respects an explicit type", () => {
    render(<Button type="submit">Search</Button>);
    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute("type", "submit");
  });

  it("applies variant, size and className", () => {
    render(
      <Button variant="secondary" size="lg" className="w-full">
        Save for later
      </Button>,
    );
    expect(screen.getByRole("button")).toHaveClass("vcc-btn--secondary", "vcc-btn--lg", "w-full");
  });

  it("draws a trailing 20px icon hidden from assistive tech", () => {
    render(<Button icon={ArrowRight}>Take the quiz</Button>);
    const button = screen.getByRole("button", { name: "Take the quiz" });
    const svg = button.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("width", "20");
    expect(button.lastElementChild).toBe(svg);
  });

  it("calls onClick, and not when disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save this career</Button>);
    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        Loading
      </Button>,
    );
    expect(screen.getByRole("button")).toBeDisabled();
    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders an internal href as a next/link anchor", () => {
    render(<Button href="/careers">Explore careers</Button>);
    const link = screen.getByRole("link", { name: "Explore careers" });
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("href", "/careers");
    expect(link).toHaveClass("vcc-btn", "vcc-btn--primary");
    expect(link).not.toHaveAttribute("rel");
  });

  it("renders an external URL as a plain anchor with rel=noopener", () => {
    render(
      <Button href="https://www.example.org/jobs" variant="secondary" rel="external">
        Visit site
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Visit site" });
    expect(link).toHaveAttribute("href", "https://www.example.org/jobs");
    expect(link.getAttribute("rel")?.split(" ")).toEqual(expect.arrayContaining(["external", "noopener"]));
    expect(link.querySelector("svg")).toBeNull();
  });

  it("shows the arrow-up-right icon for external links when asked", () => {
    render(
      <Button href="https://www.example.org/jobs" externalIcon>
        Visit site
      </Button>,
    );
    const svg = screen.getByRole("link").querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg?.getAttribute("class")).toContain("arrow-up-right");
  });

  it("announces links that open a new tab", () => {
    render(
      <Button href="https://www.example.org/jobs" target="_blank">
        Visit site
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Visit site (opens in a new tab)" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("keeps mailto links plain without adding rel", () => {
    render(<Button href="mailto:hello@venturacountycareers.com">Email us</Button>);
    const link = screen.getByRole("link", { name: "Email us" });
    expect(link).toHaveAttribute("href", "mailto:hello@venturacountycareers.com");
    expect(link).not.toHaveAttribute("rel");
  });

  it("renders a disabled link with aria-disabled and no href", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button href="/join" disabled onClick={onClick}>
        Join now
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Join now" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
    await user.click(link);
    expect(onClick).not.toHaveBeenCalled();
  });
});

// Type-level contract checks (compiled by tsc, never rendered).
export function _buttonTypeContract() {
  return (
    <>
      {/* @ts-expect-error externalIcon only applies to a Button with href */}
      <Button externalIcon>Visit site</Button>
      {/* @ts-expect-error variants are the five brand variants */}
      <Button variant="danger">Delete</Button>
    </>
  );
}
