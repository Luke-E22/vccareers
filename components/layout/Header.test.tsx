// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Header } from "./Header";
import { Footer } from "./Footer";

vi.mock("next/navigation", () => ({ usePathname: () => "/join" }));

afterEach(cleanup);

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
    expect(cta).toHaveClass("vcc-btn", "vcc-btn--accent", "min-h-11", "md:inline-flex");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveClass("md:hidden");
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("adds a ghost Dashboard Button for signed-in employers", () => {
    render(<Header signedIn />);
    const dashboard = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboard).toHaveAttribute("href", "/dashboard");
    expect(dashboard).toHaveClass("vcc-btn", "vcc-btn--ghost");
    expect(screen.getByRole("link", { name: "Take the quiz" })).toHaveClass("lg:inline-flex");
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
    expect(footer).toHaveTextContent("Founding partner: Curri");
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

  it("names each link list by its heading", () => {
    render(<Footer />);
    expect(screen.getByRole("list", { name: "Sections" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Contact and policies" })).toBeInTheDocument();
  });
});
