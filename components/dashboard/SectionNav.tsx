export interface SectionNavItem {
  href: string;
  label: string;
}

/** In-page links to the dashboard's sections, so keyboard and screen reader users can jump. */
export function SectionNav({ items }: { items: readonly SectionNavItem[] }) {
  return (
    <nav aria-label="Dashboard sections">
      <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0">
        {items.map((item) => (
          <li key={item.href}>
            <a href={item.href} className="type-label inline-flex min-h-11 items-center text-link underline underline-offset-4">
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
