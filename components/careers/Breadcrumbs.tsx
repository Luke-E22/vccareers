import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface Crumb {
  name: string;
  path: string;
}

/**
 * A visible breadcrumb trail that matches the page's BreadcrumbList JSON-LD. The last item is the
 * current page (aria-current, not a link). Links are 44px tall targets.
 */
export function Breadcrumbs({ items }: { items: readonly Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="type-body-sm flex flex-wrap items-center gap-x-1 text-ink-muted">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={item.path} className="flex items-center gap-x-1">
              {last ? (
                <span aria-current="page" className="inline-flex min-h-11 items-center">
                  {item.name}
                </span>
              ) : (
                <>
                  <Link href={item.path} className="vcc-link inline-flex min-h-11 items-center">
                    {item.name}
                  </Link>
                  <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
