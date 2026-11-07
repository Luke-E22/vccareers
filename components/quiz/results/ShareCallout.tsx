"use client";

import { useState } from "react";
import { Printer, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { track } from "@/lib/analytics";
import { RESULTS_LINK_NOTE } from "./copy";

type ShareStatus = "idle" | "shared" | "copied" | "failed";

const STATUS_TEXT: Record<ShareStatus, string> = {
  idle: "",
  shared: "Shared.",
  copied: "Link copied. Paste it into a text or an email.",
  failed: "We couldn't copy the link. Copy it from your browser's address bar.",
};

/** The page's own address without query or hash: the results id is the whole link. */
function resultsLink(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection copy.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * "Share with a counselor or parent" (brand patterns.md "Quiz" results): a highlight Callout with
 * Print and Share, and under it the line that the results have their own link (audit Q20). Share uses the Web Share API when the device has it, else copies the link. The
 * outcome is announced in a polite live region. No answers or identifiers go to analytics.
 */
export function ShareCallout({ body }: { body: string }) {
  const [status, setStatus] = useState<ShareStatus>("idle");

  async function share() {
    const url = resultsLink();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My VC Careers quiz results", url });
        setStatus("shared");
        track("share", { what: "results", method: "native" });
        return;
      } catch (err) {
        // The person closed the share sheet: do nothing. Any other failure falls back to copying.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    const copied = await copyText(url);
    setStatus(copied ? "copied" : "failed");
    if (copied) track("share", { what: "results", method: "copy" });
  }

  return (
    <div className="flex flex-col gap-3">
      <Callout
        variant="highlight"
        headingLevel={2}
        title="Share with a counselor or parent"
        body={body}
        actions={
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              Print
            </Button>
            <Button variant="primary" icon={Share2} onClick={share}>
              Share
            </Button>
          </>
        }
      />
      <p className="type-body-sm text-ink-muted">{RESULTS_LINK_NOTE}</p>
      <p role="status" aria-live="polite" className="type-body-sm min-h-[1lh] text-ink-muted">
        {STATUS_TEXT[status]}
      </p>
    </div>
  );
}
