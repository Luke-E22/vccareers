"use client";

import type { AnchorHTMLAttributes, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { directoryHref, type DirectoryQuery } from "@/lib/data/directory";
import { useDirectory, type DirectoryFocusTarget } from "./DirectoryProvider";

/** Let the browser handle new-tab and new-window clicks. */
function isModified(e: MouseEvent<HTMLAnchorElement>): boolean {
  return e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}

export type DirectoryLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & {
  /** The directory state this link goes to. */
  to: DirectoryQuery;
  children: ReactNode;
  /** Where focus goes once the new results render. */
  focus?: DirectoryFocusTarget;
  /** Runs before navigating (analytics). */
  onNavigate?: () => void;
  /**
   * `button`: a toggle drawn as a filter Tag. The link gets `role="button"` and `aria-pressed`, and
   * Space activates it as it would a button. Without JavaScript Enter still follows the link.
   */
  pressed?: boolean;
};

/**
 * A link to a directory URL. With no JavaScript it is a plain link that reloads the page with the new
 * params; with it, the click pushes the URL through DirectoryProvider (no full reload).
 */
export function DirectoryLink({ to, children, focus, onNavigate, pressed, onKeyDown, ...rest }: DirectoryLinkProps) {
  const { navigate } = useDirectory();
  const href = directoryHref(to);
  const isToggle = pressed !== undefined;

  function activate() {
    onNavigate?.();
    navigate(to, { focus });
  }

  return (
    <a
      {...rest}
      href={href}
      role={isToggle ? "button" : rest.role}
      aria-pressed={isToggle ? pressed : undefined}
      onClick={(e) => {
        if (isModified(e)) return;
        e.preventDefault();
        activate();
      }}
      onKeyDown={(e: KeyboardEvent<HTMLAnchorElement>) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (isToggle && (e.key === " " || e.key === "Spacebar")) {
          e.preventDefault();
          activate();
        }
      }}
    >
      {children}
    </a>
  );
}
