"use client";

import { useEffect } from "react";

const TARGET = /^#post-(\d{1,4})$/;

/**
 * After "Load more" (a link to `?page=n#post-k`), moves keyboard focus to the first new card, so
 * keyboard and screen reader users continue where the new posts start. Runs when the number of
 * shown posts changes and on load (the no-JavaScript reload lands on the same hash).
 */
export function LoadMoreFocus({ shown }: { shown: number }) {
  useEffect(() => {
    const match = TARGET.exec(window.location.hash);
    if (!match || Number(match[1]) > shown) return;
    const link = document.querySelector<HTMLElement>(`#post-${match[1]} a`);
    link?.focus();
  }, [shown]);
  return null;
}
