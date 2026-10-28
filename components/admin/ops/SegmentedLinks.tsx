import Link from "next/link";

/**
 * A row of links that switch a view by URL (30 or 90 days, edges or links). The current one has
 * aria-current="page" and the pressed look; each is at least 44px tall.
 */
export function SegmentedLinks({ label, items }: { label: string; items: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav aria-label={label}>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={`type-button-sm inline-flex min-h-11 items-center rounded-pill border-thin px-4 no-underline focus-visible:rounded-pill ${
                item.current ? "border-ink bg-ink text-ink-on-dark" : "border-line-strong bg-surface text-ink hover:bg-brand-tint"
              }`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
