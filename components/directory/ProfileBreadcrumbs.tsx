import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DirectoryCrumb } from "@/lib/data/directory";

export interface ProfileBreadcrumbsProps {
  /**
   * The whole trail, outermost first; the last item is the current page, shown as text with
   * `aria-current="page"`. Pass the same list the page gives the BreadcrumbList JSON-LD
   * (lib/data/directory.ts directoryTrail and friends), so the two always match.
   */
  items: readonly DirectoryCrumb[];
  className?: string;
}

/**
 * The visible breadcrumb on the directory's industries index, industry pages and employer
 * profiles. Links are 44px tall targets.
 */
export function ProfileBreadcrumbs({ items, className = "" }: ProfileBreadcrumbsProps) {
  const trail = items.slice(0, -1);
  const current = items.at(-1);
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="type-body-sm flex flex-wrap items-center gap-x-2 text-ink-muted">
        {trail.map((item) => (
          <li key={item.path} className="flex items-center gap-2">
            <Link
              href={item.path}
              className="inline-flex min-h-11 items-center text-link underline underline-offset-2 hover:no-underline"
            >
              {item.name}
            </Link>
            <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
          </li>
        ))}
        {current ? (
          <li className="flex min-h-11 items-center">
            <span aria-current="page">{current.name}</span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
