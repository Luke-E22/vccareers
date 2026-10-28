"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { NavLinks } from "./NavLinks";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The drawer is for the mobile header only; at 768px and up the header nav shows instead. */
const DESKTOP_QUERY = "(min-width: 768px)";

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
}

export type MobileDrawerProps = {
  /** Signed-in employers also get the `Dashboard` link (Phase 5 wires auth). */
  signedIn?: boolean;
};

/**
 * The mobile navigation (under 768px): a `Menu` button that opens a modal drawer over an `overlay`
 * scrim, on `surface` with `shadow-md`. The drawer holds the five sections and the accent
 * `Take the quiz` Button. Focus is trapped while it is open; Escape, the scrim, `Close` and choosing
 * a link close it, and focus returns to the `Menu` button. The page behind does not scroll.
 */
export function MobileDrawer({ signedIn = false }: MobileDrawerProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const dialogId = useId();
  const titleId = useId();
  const pathname = usePathname();

  const close = useCallback(() => setOpen(false), []);

  // Close on navigation (including back and forward), adjusting state during render.
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (open) setOpen(false);
  }

  // Move focus in on open; give it back to the Menu button on close.
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      const panel = panelRef.current;
      if (panel) (focusables(panel)[0] ?? panel).focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      buttonRef.current?.focus();
    }
  }, [open]);

  // While open: lock body scroll, close on Escape from anywhere, pull stray focus back inside,
  // and close if the viewport grows past the drawer breakpoint.
  useEffect(() => {
    if (!open) return;
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    }
    function onFocusIn(event: FocusEvent) {
      const panel = panelRef.current;
      if (panel && event.target instanceof Node && !panel.contains(event.target)) {
        (focusables(panel)[0] ?? panel).focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);

    const media = typeof window.matchMedia === "function" ? window.matchMedia(DESKTOP_QUERY) : null;
    function onMediaChange(event: MediaQueryListEvent) {
      if (event.matches) setOpen(false);
    }
    media?.addEventListener("change", onMediaChange);

    return () => {
      body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      media?.removeEventListener("change", onMediaChange);
    };
  }, [open]);

  // Trap Tab and Shift+Tab inside the panel.
  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = focusables(panel);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const current = document.activeElement;
    if (event.shiftKey && (current === first || current === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const drawer = open ? (
    <div className="fixed inset-0 z-50 md:hidden">
      <div className="absolute inset-0 bg-overlay" aria-hidden="true" data-drawer-overlay="" onClick={close} />
      <div
        ref={panelRef}
        id={dialogId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className="absolute inset-y-0 right-0 flex w-[min(24rem,calc(100%-3rem))] flex-col gap-6 overflow-y-auto bg-surface px-4 pb-8 text-ink shadow-md"
      >
        <div className="flex min-h-[72px] items-center justify-between gap-4">
          <h2 id={titleId} className="type-h4">
            Menu
          </h2>
          <button
            type="button"
            className={buttonClasses({ variant: "ghost", size: "sm", className: "min-h-11" })}
            onClick={close}
          >
            Close
            <X aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Primary">
          <NavLinks orientation="vertical" onNavigate={close} />
        </nav>

        <div className="flex flex-col gap-3">
          {signedIn ? (
            <Link href="/dashboard" className={buttonClasses({ variant: "secondary" })} onClick={close}>
              Dashboard
            </Link>
          ) : null}
          <Link href="/quiz" className={buttonClasses({ variant: "accent" })} onClick={close}>
            Take the quiz
          </Link>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClasses({ variant: "secondary", size: "sm", className: "min-h-11 md:hidden" })}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => setOpen(true)}
      >
        Menu
        <Menu aria-hidden="true" />
      </button>
      {/* Portaled to body so the dialog sits outside the banner landmark. Only rendered on the client, after a click. */}
      {drawer ? createPortal(drawer, document.body) : null}
    </>
  );
}
