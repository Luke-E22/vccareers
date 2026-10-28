// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ProfileDescription } from "./ProfileDescription";

afterEach(cleanup);

const ALLOWED = new Set(["DIV", "P", "UL", "OL", "LI", "STRONG", "EM", "A"]);

describe("ProfileDescription", () => {
  it("renders paragraphs, lists, emphasis and nofollow links", () => {
    const { container } = render(
      <ProfileDescription
        markdown={"We build **parts** in *Oxnard*.\n\n- Machinists\n- Inspectors\n\n1. Apply\n2. Interview\n\nSee [our jobs](https://example.com/jobs)."}
      />,
    );
    expect(container.querySelectorAll("p")).toHaveLength(2);
    expect(container.querySelector("ul")?.children).toHaveLength(2);
    expect(container.querySelector("ol")?.children).toHaveLength(2);
    expect(screen.getByText("parts").tagName).toBe("STRONG");
    expect(screen.getByText("Oxnard").tagName).toBe("EM");
    const link = screen.getByRole("link", { name: "our jobs" });
    expect(link).toHaveAttribute("href", "https://example.com/jobs");
    expect(link).toHaveAttribute("rel", "nofollow");
  });

  it("renders no other element: headings, images, code, quotes and raw HTML are unwrapped or dropped", () => {
    const { container } = render(
      <ProfileDescription
        markdown={
          "# Big heading\n\n> A quote\n\n![logo](https://example.com/x.png)\n\n`code` and <script>alert(1)</script><b>bold</b>\n\n---\n\n| a | b |\n| - | - |\n| 1 | 2 |"
        }
      />,
    );
    for (const el of container.querySelectorAll("*")) expect(ALLOWED.has(el.tagName), el.tagName).toBe(true);
    expect(container.textContent).toContain("Big heading");
    // Raw HTML tags are skipped; text between them stays inert text, never a script.
    expect(container.querySelector("script, b, img, h1, blockquote, code, table, hr")).toBeNull();
  });

  it("drops javascript: link targets", () => {
    render(<ProfileDescription markdown={"[click](javascript:alert(1))"} />);
    const link = screen.getByText("click").closest("a");
    expect(link?.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
  });
});
