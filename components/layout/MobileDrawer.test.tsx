// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileDrawer } from "./MobileDrawer";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

beforeEach(() => {
  nav.pathname = "/";
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

function setup(props: Parameters<typeof MobileDrawer>[0] = {}) {
  const user = userEvent.setup();
  const view = render(
    <div>
      <a href="/before">Before</a>
      <MobileDrawer {...props} />
      <a href="/after">After</a>
    </div>,
  );
  const menuButton = screen.getByRole("button", { name: "Menu" });
  return { user, menuButton, ...view };
}

async function openDrawer() {
  const ctx = setup();
  await ctx.user.click(ctx.menuButton);
  return { ...ctx, dialog: screen.getByRole("dialog", { name: "Menu" }) };
}

describe("MobileDrawer", () => {
  it("starts closed with a collapsed Menu button", () => {
    const { menuButton } = setup();
    expect(menuButton).toHaveAttribute("type", "button");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(menuButton).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a labelled modal dialog with the five sections and the quiz CTA", async () => {
    const { menuButton, dialog } = await openDrawer();
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(menuButton).toHaveAttribute("aria-controls", dialog.id);
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("bg-surface", "shadow-md");

    const primary = within(dialog).getByRole("navigation", { name: "Primary" });
    const labels = within(primary)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(labels).toEqual(["Quiz", "Directory", "News", "Join", "About"]);

    const cta = within(dialog).getByRole("link", { name: "Take the quiz" });
    expect(cta).toHaveClass("vcc-btn", "vcc-btn--accent");
    expect(cta).toHaveAttribute("href", "/quiz");
    expect(within(dialog).queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });

  it("draws the overlay scrim behind the panel", async () => {
    await openDrawer();
    const overlay = document.querySelector("[data-drawer-overlay]");
    expect(overlay).toHaveClass("bg-overlay");
    expect(overlay).toHaveAttribute("aria-hidden", "true");
  });

  it("moves focus into the dialog and traps Tab and Shift+Tab inside it", async () => {
    const { user, dialog } = await openDrawer();
    const close = within(dialog).getByRole("button", { name: "Close" });
    const cta = within(dialog).getByRole("link", { name: "Take the quiz" });
    expect(close).toHaveFocus();

    await user.tab({ shift: true });
    expect(cta).toHaveFocus();

    await user.tab();
    expect(close).toHaveFocus();

    // Walk forward through every item: focus never leaves the dialog.
    for (let i = 0; i < 10; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it("pulls focus back inside if it lands outside while open", async () => {
    const { dialog } = await openDrawer();
    screen.getByRole("link", { name: "After" }).focus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("closes on Escape and returns focus to the Menu button", async () => {
    const { user, menuButton } = await openDrawer();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(menuButton).toHaveFocus();
  });

  it("closes from the Close button and returns focus", async () => {
    const { user, menuButton, dialog } = await openDrawer();
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();
  });

  it("closes when the overlay is clicked", async () => {
    const { user, menuButton } = await openDrawer();
    const overlay = document.querySelector<HTMLElement>("[data-drawer-overlay]");
    expect(overlay).not.toBeNull();
    await user.click(overlay as HTMLElement);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();
  });

  it("closes when a link is chosen", async () => {
    const { user, dialog, menuButton } = await openDrawer();
    const link = within(dialog).getByRole("link", { name: "Directory" });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();
  });

  it("closes on navigation", async () => {
    const { user, menuButton, rerender } = setup();
    await user.click(menuButton);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    nav.pathname = "/news";
    rerender(
      <div>
        <a href="/before">Before</a>
        <MobileDrawer />
        <a href="/after">After</a>
      </div>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("locks body scroll while open and restores it on close", async () => {
    document.body.style.overflow = "auto";
    const { user } = await openDrawer();
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("auto");
  });

  it("adds the Dashboard link for signed-in employers", async () => {
    const { user, menuButton } = setup({ signedIn: true });
    await user.click(menuButton);
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(within(dialog).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
  });
});
