"use client";

import { useState } from "react";
import { buttonClasses } from "@/components/ui/Button";

/**
 * Copies a campus link to the clipboard and says so in a polite live region. The link itself is
 * printed next to it, so it can be selected by hand where the clipboard is blocked (or without
 * JavaScript).
 */
export function CopyLinkButton({ url, context }: { url: string; context: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy link: ${context}`}
        className={buttonClasses({ variant: "secondary", className: "whitespace-nowrap" })}
      >
        Copy link
      </button>
      <span role="status" aria-live="polite" className="type-caption text-ink-muted">
        {state === "copied" ? "Copied" : state === "failed" ? "Could not copy. Select the link and copy it." : ""}
      </span>
    </span>
  );
}
