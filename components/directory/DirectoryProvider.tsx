"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useOptimistic, useRef, useTransition } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { directoryHref, sameDirectoryQuery, type DirectoryQuery } from "@/lib/data/directory";
import { DIRECTORY_RESULTS_HEADING_ID, DIRECTORY_RESULTS_LIST_ID } from "./DirectoryIds";

/**
 * Where focus goes once the new results render:
 * - `results`: the results heading (after `Clear filters` or removing the career type chip, which disappear);
 * - a number: the card at that index, the first new one after `Load more`.
 * Without it focus stays where it is (a filter Tag stays on the page and keeps it).
 */
export type DirectoryFocusTarget = "results" | number;

interface DirectoryContextValue {
  /** The query the controls show: the clicked state at once, then the server's once it renders. */
  query: DirectoryQuery;
  /** The query the server rendered (what the grid and count show right now). */
  serverQuery: DirectoryQuery;
  /** A navigation is in flight. */
  isPending: boolean;
  /** Push the URL for `next` without a full reload; the server page renders the new results. */
  navigate: (next: DirectoryQuery, opts?: { focus?: DirectoryFocusTarget }) => void;
}

const DirectoryContext = createContext<DirectoryContextValue | null>(null);

export function useDirectory(): DirectoryContextValue {
  const ctx = useContext(DirectoryContext);
  if (!ctx) throw new Error("useDirectory must be used inside <DirectoryProvider>");
  return ctx;
}

function focusTarget(target: DirectoryFocusTarget) {
  const el =
    target === "results"
      ? document.getElementById(DIRECTORY_RESULTS_HEADING_ID)
      : (document.querySelector<HTMLElement>(`#${DIRECTORY_RESULTS_LIST_ID} [data-directory-index="${target}"] a`) ??
        document.getElementById(DIRECTORY_RESULTS_HEADING_ID));
  el?.focus({ preventScroll: target === "results" ? false : true });
  if (el && target !== "results") el.scrollIntoView({ block: "nearest" });
}

/**
 * Client state for the directory's filters, search and Load more. Every control is a real link
 * (or a GET form) to its URL, so the page works with no JavaScript; with it, this pushes the URL
 * through the App Router (no full reload, Back restores the previous state) and shows the new
 * state on the controls at once (useOptimistic) while the server renders the results.
 */
export function DirectoryProvider({ query, children }: { query: DirectoryQuery; children: ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(query);
  const pendingFocus = useRef<DirectoryFocusTarget | null>(null);

  const navigate = useCallback(
    (next: DirectoryQuery, opts: { focus?: DirectoryFocusTarget } = {}) => {
      if (sameDirectoryQuery(next, optimistic)) return;
      pendingFocus.current = opts.focus ?? null;
      startTransition(() => {
        setOptimistic(next);
        router.push(directoryHref(next), { scroll: false });
      });
    },
    [optimistic, router, setOptimistic],
  );

  // The server's query changes once the new results have rendered (or on Back and Forward).
  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    focusTarget(target);
  }, [query]);

  const value = useMemo(
    () => ({ query: optimistic, serverQuery: query, isPending, navigate }),
    [optimistic, query, isPending, navigate],
  );
  return <DirectoryContext.Provider value={value}>{children}</DirectoryContext.Provider>;
}
