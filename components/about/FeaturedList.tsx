import Link from "next/link";
import { FEATURED_EMPLOYER_LABEL } from "@/components/ui/EmployerCard";
import { Tag } from "@/components/ui/Tag";
import type { FeaturedListItem } from "./featured";

/**
 * The current featured employers on /about/featured (SPEC 9.2 "Disclosure"): each with the exact
 * label, a link to its profile and the career types it can appear for. An empty list says so.
 */
export function FeaturedList({ items }: { items: readonly FeaturedListItem[] }) {
  if (items.length === 0) {
    return (
      <p className="type-body max-w-measure text-ink" data-testid="featured-empty">
        No employers are featured right now.
      </p>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2" aria-label="Featured employers right now" data-testid="featured-list">
      {items.map((item) => (
        <li key={item.slug} className="flex flex-col gap-3 rounded-lg border-thin border-line bg-surface-raised p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h3 className="type-h4 text-ink">
              <Link href={item.href} className="vcc-link inline-flex min-h-11 items-center">
                {item.name}
              </Link>
            </h3>
            <Tag variant="highlight">{FEATURED_EMPLOYER_LABEL}</Tag>
            {item.foundingPartner ? <Tag variant="muted">Founding partner</Tag> : null}
          </div>
          {item.careerTypes.length > 0 ? (
            <p className="type-body-sm text-ink-muted">
              <span className="font-semibold text-ink">Can appear for these career types:</span> {item.careerTypes.join(", ")}.
            </p>
          ) : (
            <p className="type-body-sm text-ink-muted">Hires for no career type in the quiz yet, so it never appears in results.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
