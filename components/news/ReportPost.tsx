"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Flag } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { INITIAL_REPORT_STATE, REPORT_HONEYPOT_FIELD, type ReportAction } from "./report-state";

export type ReportPostProps = {
  postId: string;
  postSlug: string;
  /** The report Server Action (app/news/[slug]/actions.ts). */
  action: ReportAction;
};

/**
 * "Report this post" (SPEC 10.3 moderation): a small button that opens a confirmation step, then a
 * form to the report Server Action. Built on <details>, so the confirmation step and the form both
 * work without JavaScript. After a report the form is replaced by the result, and focus moves to it.
 */
export function ReportPost({ postId, postSlug, action }: ReportPostProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_REPORT_STATE);
  const [hydrated, setHydrated] = useState(false);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const done = state.status === "done";

  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (done) statusRef.current?.focus();
  }, [done]);

  function cancel() {
    if (detailsRef.current) detailsRef.current.open = false;
    summaryRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-3">
      {done ? null : (
        <details ref={detailsRef}>
          <summary
            ref={summaryRef}
            className={buttonClasses({
              variant: "ghost",
              size: "sm",
              className: "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden",
            })}
          >
            <Flag size={20} aria-hidden="true" className="size-5 shrink-0" />
            Report this post
          </summary>
          <form
            action={formAction}
            className="mt-3 flex max-w-measure flex-col gap-4 rounded-lg border border-line bg-surface-raised p-5"
          >
            <p className="type-body-sm text-ink">
              Report this post if it breaks our{" "}
              <a href="/employer-terms" className="text-link underline underline-offset-2">
                employer terms
              </a>
              , for example discriminatory language, a multi-level marketing pitch or an ad for an unpaid internship. We review
              every report.
            </p>
            <input type="hidden" name="postId" value={postId} />
            <input type="hidden" name="slug" value={postSlug} />
            {/* Honeypot: off screen and out of the tab order; people never fill it. */}
            <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
              <label>
                Leave this field empty
                <input type="text" name={REPORT_HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={pending} className={buttonClasses({ variant: "secondary", size: "sm" })}>
                {pending ? "Sending report" : "Send report"}
              </button>
              {hydrated ? (
                <button type="button" onClick={cancel} className={buttonClasses({ variant: "ghost", size: "sm" })}>
                  Cancel
                </button>
              ) : null}
            </div>
          </form>
        </details>
      )}
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={[
          "flex items-start gap-2 type-body-sm outline-none",
          state.status === "error" ? "text-danger" : "text-ink",
          state.message ? "" : "sr-only",
        ].join(" ")}
      >
        {state.status === "error" ? (
          <CircleAlert size={20} aria-hidden="true" className="mt-px size-5 shrink-0" />
        ) : state.status === "done" ? (
          <CircleCheck size={20} aria-hidden="true" className="mt-px size-5 shrink-0 text-success" />
        ) : null}
        <span>{state.message}</span>
      </p>
    </div>
  );
}
