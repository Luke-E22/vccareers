// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Band } from "./Band";
import { Container } from "./Container";
import { SectionHeader } from "./SectionHeader";

afterEach(cleanup);

describe("Container", () => {
  it("is the 1200px column with responsive gutters by default", () => {
    render(<Container>Content</Container>);
    expect(screen.getByText("Content")).toHaveClass("mx-auto", "w-full", "max-w-content", "px-4", "md:px-6");
  });

  it("has a 640px quiz column", () => {
    render(<Container size="quiz">Question</Container>);
    expect(screen.getByText("Question")).toHaveClass("max-w-quiz");
    expect(screen.getByText("Question")).not.toHaveClass("max-w-content");
  });
});

describe("Band", () => {
  it.each([
    ["surface", ["bg-surface", "text-ink"]],
    ["warm", ["bg-surface-warm", "text-ink"]],
    ["ink", ["vcc-on-ink", "bg-surface-ink", "text-ink-on-dark"]],
  ] as const)("renders the %s tone", (tone, classes) => {
    const { container } = render(<Band tone={tone}>Body</Band>);
    const band = container.firstElementChild;
    expect(band?.tagName).toBe("SECTION");
    expect(band).toHaveClass("py-12", "md:py-20", ...classes);
  });

  it("only the ink tone switches focus rings to focus-on-dark", () => {
    const { container } = render(<Band tone="warm">Body</Band>);
    expect(container.firstElementChild).not.toHaveClass("vcc-on-ink");
  });

  it("puts its content inside Container", () => {
    render(<Band>Body</Band>);
    expect(screen.getByText("Body")).toHaveClass("max-w-content");
  });

  it("is a region named by its heading", () => {
    render(
      <Band id="how-it-works" aria-labelledby="how-it-works-title">
        <SectionHeader id="how-it-works-title" eyebrow="How it works" title="Three steps to a local career" />
      </Band>,
    );
    const region = screen.getByRole("region", { name: "Three steps to a local career" });
    expect(region).toHaveAttribute("id", "how-it-works");
  });
});

describe("SectionHeader", () => {
  it("renders an eyebrow, an h2 and a body-lg intro", () => {
    render(<SectionHeader eyebrow="Latest news" title="From local employers" intro="Openings and events." />);
    const heading = screen.getByRole("heading", { level: 2, name: "From local employers" });
    expect(heading).toHaveClass("type-h2", "text-ink");
    expect(screen.getByText("Latest news")).toHaveClass("type-eyebrow", "text-brand-deep");
    expect(screen.getByText("Openings and events.")).toHaveClass("type-body-lg", "text-ink-muted");
    expect(heading.parentElement).toHaveClass("max-w-measure");
  });

  it("takes a heading level", () => {
    render(<SectionHeader as="h1" title="Employers in Ventura County" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass("type-h1");
  });

  it("omits the optional parts", () => {
    const { container } = render(<SectionHeader title="Title only" />);
    expect(container.querySelectorAll("p")).toHaveLength(0);
  });

  it("places the action beside the text, right-aligned from 768px", () => {
    const { container } = render(
      <SectionHeader title="Employers hiring here" action={<a href="/directory">See the whole directory</a>} />,
    );
    expect(screen.getByRole("link", { name: "See the whole directory" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("md:flex-row", "md:justify-between");
  });

  it("switches to the on-dark inks inside an ink band automatically", () => {
    render(<SectionHeader eyebrow="For employers" title="Hire local" intro="Get listed." />);
    expect(screen.getByRole("heading")).toHaveClass("in-[.vcc-on-ink]:text-ink-on-dark");
    expect(screen.getByText("For employers")).toHaveClass("in-[.vcc-on-ink]:text-ink-muted-on-dark");
    expect(screen.getByText("Get listed.")).toHaveClass("in-[.vcc-on-ink]:text-ink-muted-on-dark");
  });

  it("can force the on-dark inks, and never puts brand ink on them", () => {
    render(<SectionHeader tone="ink" eyebrowTone="brand" eyebrow="For employers" title="Hire local" />);
    expect(screen.getByRole("heading")).toHaveClass("text-ink-on-dark");
    expect(screen.getByText("For employers")).toHaveClass("text-ink-muted-on-dark");
    expect(screen.getByText("For employers")).not.toHaveClass("text-brand-deep");
  });

  it("has a bottom margin unless flush", () => {
    const { container, rerender } = render(<SectionHeader title="Spaced" />);
    expect(container.firstElementChild).toHaveClass("mb-8", "md:mb-10");
    rerender(<SectionHeader title="Spaced" flush />);
    expect(container.firstElementChild).not.toHaveClass("mb-8");
  });
});
