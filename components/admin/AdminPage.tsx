import type { ReactNode } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";

export interface AdminPageProps {
  /** The page's h1, e.g. "Employers". */
  title: string;
  /** Id for the h1 (the band points aria-labelledby at it). */
  id: string;
  intro?: ReactNode;
  /** Buttons or links on the right of the header at desktop. */
  action?: ReactNode;
  children: ReactNode;
}

/** An admin page: one surface band with the h1 (eyebrow "Admin"), then the page's content. */
export function AdminPage({ title, id, intro, action, children }: AdminPageProps) {
  return (
    <Band tone="surface" aria-labelledby={id} containerClassName="flex flex-col gap-8">
      <SectionHeader as="h1" id={id} eyebrow="Admin" title={title} intro={intro} action={action} flush />
      {children}
    </Band>
  );
}

/** A titled section inside an admin page (h2). */
export function AdminSection({ title, id, intro, children }: { title: string; id: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex max-w-measure flex-col gap-2">
        <h2 id={id} className="type-h3 m-0">
          {title}
        </h2>
        {intro ? <div className="type-body m-0 text-ink-muted">{intro}</div> : null}
      </div>
      {children}
    </section>
  );
}
