// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { DashboardLink } from "./DashboardLink";
import { Header } from "@/components/layout/Header";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

function clearHint() {
  document.cookie = "vcc_employer=; Max-Age=0; path=/";
}

afterEach(() => {
  cleanup();
  clearHint();
});

describe("DashboardLink", () => {
  it("renders nothing without the employer hint cookie", () => {
    const { container } = render(<DashboardLink />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a ghost Dashboard Button when vcc_employer=1 is set", () => {
    document.cookie = "vcc_employer=1; path=/";
    render(<DashboardLink />);
    const link = screen.getByRole("link", { name: "Dashboard" });
    expect(link).toHaveAttribute("href", "/dashboard");
    expect(link).toHaveClass("vcc-btn", "vcc-btn--ghost", "min-h-11");
  });

  it("hides again when the cookie is cleared and the tab regains focus", () => {
    document.cookie = "vcc_employer=1; path=/";
    render(<DashboardLink />);
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    clearHint();
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("is what the header shows for a signed-in employer", () => {
    document.cookie = "vcc_employer=1; path=/";
    render(<Header />);
    expect(screen.getByRole("banner")).toContainElement(screen.getByRole("link", { name: "Dashboard" }));
  });
});
