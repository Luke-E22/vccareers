import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";

/** Previous and next links with "Page 2 of 5". Nothing when everything fits on one page. */
export function Pager({ page, perPage, total, href, label }: { page: number; perPage: number; total: number; href: (page: number) => string; label: string }) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, perPage)));
  if (pages <= 1 && page <= 1) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-3">
      {page > 1 ? (
        <Link href={href(Math.min(page - 1, pages))} className={buttonClasses({ variant: "secondary" })} rel="prev">
          Previous page
        </Link>
      ) : null}
      <p className="type-body-sm m-0 text-ink-muted">
        Page {Math.min(page, pages).toLocaleString("en-US")} of {pages.toLocaleString("en-US")}
      </p>
      {page < pages ? (
        <Link href={href(page + 1)} className={buttonClasses({ variant: "secondary" })} rel="next">
          Next page
        </Link>
      ) : null}
    </nav>
  );
}
