// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { hidesHeaderQuizCta } from "./HeaderQuizCta";

const nav = vi.hoisted(() => ({ pathname: "/join" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

afterEach(() => {
  cleanup();
  nav.pathname = "/join";
  document.cookie = "vcc_employer=; Max-Age=0; path=/";
});

describe("Header", () => {
  it("links the logo home as a named link (e2e smoke expects this name)", () => {
    render(<Header />);
    const banner = screen.getByRole("banner");
    const home = within(banner).getByRole("link", { name: "VC Careers home" });
    expect(home).toHaveAttribute("href", "/");
    // Mark alone under 480px, the no-tagline lockup above; both decorative inside the named link.
    const images = home.querySelectorAll("img");
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute("alt", "");
    expect(images[0]).toHaveClass("xs:hidden");
    expect(images[1]).toHaveClass("hidden", "xs:block");
  });

  it("has the Primary nav with the current section marked", () => {
    render(<Header />);
    const primary = screen.getByRole("navigation", { name: "Primary" });
    expect(primary).toHaveClass("hidden", "md:block");
    expect(within(primary).getByRole("link", { name: "Join" })).toHaveAttribute("aria-current", "page");
  });

  it("puts the accent quiz CTA and the mobile Menu button on the right", () => {
    render(<Header />);
    const cta = screen.getByRole("link", { name: "Take the quiz" });
    expect(cta).toHaveAttribute("href", "/quiz");
    expect(cta).toHaveClass("vcc-btn", "vcc-btn--accent", "min-h-11");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveClass("md:hidden");
    // The CTA comes right before Menu.
    expect(cta.nextElementSibling).toBe(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("shows the quiz CTA at phone widths too, compact, beside Menu (audit Q5)", () => {
    render(<Header />);
    const cta = screen.getByRole("link", { name: "Take the quiz" });
    // Shown from the smallest width: no `hidden` at any breakpoint.
    expect(cta).toHaveClass("inline-flex");
    expect(cta.className.split(/\s+/).some((c) => /(^|:)hidden$/.test(c))).toBe(false);
    // Compact on phones (tighter side padding under 768px), 44px tall (min-h-11) at every width.
    expect(cta).toHaveClass("vcc-btn--sm", "px-3", "md:px-4", "min-h-11");
  });

  it.each(["/", "/quiz", "/quiz/results/11111111-2222-4333-8444-555555555555", "/quiz/results/l1-x"])(
    "leaves the quiz CTA out on %s, where the page has its own main action",
    (pathname) => {
      nav.pathname = pathname;
      render(<Header />);
      expect(within(screen.getByRole("banner")).queryByRole("link", { name: "Take the quiz" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
    },
  );

  it.each(["/quiz/careers", "/quiz/careers/electrician", "/directory/government", "/about", "/news", "/privacy"])(
    "shows the quiz CTA on %s",
    (pathname) => {
      nav.pathname = pathname;
      render(<Header />);
      expect(within(screen.getByRole("banner")).getByRole("link", { name: "Take the quiz" })).toHaveClass("inline-flex");
    },
  );

  it("hidesHeaderQuizCta matches home, the quiz and results only", () => {
    expect(hidesHeaderQuizCta("/")).toBe(true);
    expect(hidesHeaderQuizCta("/quiz")).toBe(true);
    expect(hidesHeaderQuizCta("/quiz/results/abc")).toBe(true);
    expect(hidesHeaderQuizCta("/quiz/careers")).toBe(false);
    expect(hidesHeaderQuizCta("/directory")).toBe(false);
  });

  it("adds a ghost Dashboard Button for signed-in employers", () => {
    render(<Header signedIn />);
    const dashboard = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboard).toHaveAttribute("href", "/dashboard");
    expect(dashboard).toHaveClass("vcc-btn", "vcc-btn--ghost");
    // Dashboard is in the bar from 768px, so the CTA steps aside from 768px to 1023px only.
    expect(screen.getByRole("link", { name: "Take the quiz" })).toHaveClass("inline-flex", "md:hidden", "lg:inline-flex");
  });

  it("gives a hinted employer's Dashboard the phone row: the CTA shows from 768px", () => {
    document.cookie = "vcc_employer=1; path=/";
    render(<Header />);
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveClass("min-h-11", "md:hidden", "lg:inline-flex");
    expect(screen.getByRole("link", { name: "Take the quiz" })).toHaveClass("hidden", "md:inline-flex");
  });
});

describe("Footer", () => {
  it("sits on surface-ink with on-dark focus rings", () => {
    render(<Footer />);
    expect(screen.getByRole("contentinfo")).toHaveClass("vcc-on-ink", "bg-surface-ink", "text-ink-on-dark");
  });

  it("keeps the Phase 0 content", () => {
    render(<Footer />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Keeping Ventura County talent in Ventura County.");
    // No employer is named in the footer (Luke, 2026-11-07).
    expect(footer).not.toHaveTextContent(/founding partner|curri/i);
    expect(within(footer).getByRole("img", { name: "VC Careers" })).toHaveAttribute(
      "src",
      expect.stringContaining("reverse"),
    );
    const links = within(screen.getByRole("navigation", { name: "Footer" }))
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(links).toEqual([
      "Quiz",
      "Directory",
      "News",
      "Join",
      "About",
      "Contact",
      "Privacy",
      "Terms",
      "Employer terms",
      "How featured results work",
    ]);
  });

  it("credits Luke Erickson via The Website Grant, with plain links to both", () => {
    render(<Footer />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Website by Luke Erickson via The Website Grant");
    for (const [name, href] of [
      ["Luke Erickson", "https://lukeerickson.com"],
      ["The Website Grant", "https://thewebsitegrant.com"],
    ]) {
      const link = within(footer).getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).not.toHaveAttribute("rel");
      expect(link).not.toHaveAttribute("target");
    }
  });

  it("names each link list by its heading", () => {
    render(<Footer />);
    expect(screen.getByRole("list", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Contact and policies" })).toBeInTheDocument();
  });
});
