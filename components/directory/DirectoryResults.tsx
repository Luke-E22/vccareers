"use client";

import type { ReactNode } from "react";
import { useDirectory } from "./DirectoryProvider";

/** Marks the results busy and dims them while new ones load, so a reader can tell the list is changing. */
export function DirectoryResults({ children }: { children: ReactNode }) {
  const { isPending } = useDirectory();
  return (
    <div
      aria-busy={isPending || undefined}
      className={`motion-safe:transition-opacity motion-safe:duration-150 ${isPending ? "opacity-60" : ""}`.trim()}
    >
      {children}
    </div>
  );
}
