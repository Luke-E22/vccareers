import type { ReactNode } from "react";

/** What a section shows when it has nothing to list. Words only; never a made-up number. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border-thin border-line bg-surface-raised p-5">
      <p className="type-h4 m-0 text-ink">{title}</p>
      {children ? <div className="type-body mt-2 text-ink-muted">{children}</div> : null}
    </div>
  );
}
