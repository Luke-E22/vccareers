"use client";

import type { FormEvent, ReactNode } from "react";
import { track } from "@/lib/analytics";

/**
 * The City and County search filter form (a plain GET form, so it works with no JavaScript) that
 * also sends filter_apply (SPEC 13.4) on submit: one event per filter, its name and the chosen
 * slug ("all" when cleared). Slugs only, never the search text.
 */
export function GovFilterForm({ action, label, className, children }: { action: string; label: string; className?: string; children: ReactNode }) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    for (const name of ["agency", "series"] as const) {
      const value = data.get(name);
      track("filter_apply", { filter: `gov_${name}:${typeof value === "string" && value ? value : "all"}` });
    }
  }
  return (
    <form method="get" action={action} aria-label={label} onSubmit={onSubmit} className={className}>
      {children}
    </form>
  );
}
