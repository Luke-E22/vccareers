"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent, type ReactNode } from "react";
import { track } from "@/lib/analytics";

const PARAM_ORDER = ["type", "industry"] as const;

export type NewsFilterFormProps = {
  /** Params from the other filter group, carried along as hidden inputs (null leaves one out). */
  keep: Partial<Record<(typeof PARAM_ORDER)[number], string | null>>;
  children: ReactNode;
  className?: string;
};

/**
 * A GET form to /news around one row of filter chips. Without JavaScript the browser submits it
 * (the chip that was pressed adds its name and value). With JavaScript the submit becomes a
 * client-side navigation to the same URL, without the empty params, keeping the scroll position.
 * Filters reset "Load more" to the first page.
 */
export function NewsFilterForm({ keep, children, className }: NewsFilterFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | HTMLInputElement | null;
    event.preventDefault();

    const values = new Map<string, string>();
    for (const [name, value] of new FormData(form)) {
      if (typeof value === "string" && value) values.set(name, value);
    }
    if (submitter?.name) {
      if (submitter.value) values.set(submitter.name, submitter.value);
      else values.delete(submitter.name);
      track("filter_apply", { filter: `${submitter.name}:${submitter.value || "all"}` });
    }
    const params = new URLSearchParams();
    for (const name of PARAM_ORDER) {
      const value = values.get(name);
      if (value) params.set(name, value);
    }
    const qs = params.toString();
    startTransition(() => router.push(qs ? `/news?${qs}` : "/news", { scroll: false }));
  }

  return (
    <form method="get" action="/news" onSubmit={onSubmit} aria-busy={pending || undefined} className={className}>
      {PARAM_ORDER.map((name) => {
        const value = keep[name];
        return value ? <input key={name} type="hidden" name={name} value={value} /> : null;
      })}
      {children}
    </form>
  );
}
