// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavLinks, isActiveSection } from "./NavLinks";

const nav = vi.hoisted(() => ({ pathname: "/" as string | null }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

beforeEach(() => {
  nav.pathname = "/";
});
afterEach(cleanup);

function renderNav(props: Parameters<typeof NavLinks>[0] = {}) {
  return render(
    <nav aria-label="Primary">
      <NavLinks {...props} />
    </nav>,
  );
}

describe("isActiveSection", () => {
  it.each([
    ["/quiz", "/quiz", true],
    ["/quiz/careers/registered-nurse", "/quiz", true],
    ["/quizzes", "/quiz", false],
    ["/", "/quiz", false],
    [null, "/quiz", false],
  ] as const)("%s in %s is %s", (pathname, href, expected) => {
    expect(isActiveSection(pathname, href)).toBe(expected);
  });
});

describe("NavLinks", () => {
  it("renders the five sections in order", () => {
    renderNav();
    const labels = screen.getAllByRole("link").map((link) => link.textContent);
    expect(labels).toEqual(["Quiz", "Directory", "News", "Join", "About"]);
    expect(screen.getByRole("link", { name: "Directory" })).toHaveAttribute("href", "/directory");
  });

  it("marks no link as current on the home page", () => {
    renderNav();
    for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("aria-current");
  });

  it("marks the current section with aria-current=page and the brand fill", () => {
    nav.pathname = "/directory";
    renderNav();
    const current = screen.getByRole("link", { name: "Directory" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveClass("bg-brand", "text-on-brand");
    expect(screen.getByRole("link", { name: "Quiz" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Quiz" })).not.toHaveClass("bg-brand");
  });

  it("keeps the section marked on pages inside it", () => {
    nav.pathname = "/about/featured";
    renderNav();
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link").filter((link) => link.hasAttribute("aria-current"))).toHaveLength(1);
  });

  it("uses 44px targets in both orientations", () => {
    const { unmount } = renderNav();
    expect(screen.getByRole("link", { name: "Quiz" })).toHaveClass("min-h-11", "type-label");
    unmount();
    renderNav({ orientation: "vertical" });
    expect(screen.getByRole("link", { name: "Quiz" })).toHaveClass("min-h-12", "type-h4");
  });

  it("calls onNavigate when a link is chosen", async () => {
    const onNavigate = vi.fn();
    renderNav({ onNavigate });
    const link = screen.getByRole("link", { name: "News" });
    // Stop jsdom from attempting a real navigation; the handler still runs.
    link.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(link);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
