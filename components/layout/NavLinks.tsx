"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { primaryNav } from "@/lib/site";

/** True when `pathname` is the section's page or any page inside it (`/quiz/careers/nurse` is in Quiz). */
export function isActiveSection(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const layouts = {
  horizontal: {
    list: "flex items-center gap-1",
    link: "type-label min-h-11 px-3",
  },
  vertical: {
    // The negative margin lines the link text up with the drawer edge; the fill still shows on hover.
    list: "-mx-3 flex flex-col gap-1",
    link: "type-h4 min-h-12 w-full px-3",
  },
} as const;

export type NavLinksProps = {
  /** `horizontal` for the header bar, `vertical` for the mobile drawer. */
  orientation?: keyof typeof layouts;
  /** Called when a link is chosen (the drawer closes itself with it). */
  onNavigate?: () => void;
  className?: string;
};

/**
 * The five primary sections (Quiz, Directory, News, Join, About). The section holding the current
 * page gets `aria-current="page"` and the `brand` fill with `on-brand` text (brand README "Color":
 * brand fills the active nav item); the others take a `brand-tint` hover. Render inside a `<nav>`.
 */
export function NavLinks({ orientation = "horizontal", onNavigate, className = "" }: NavLinksProps) {
  const pathname = usePathname();
  const layout = layouts[orientation];

  return (
    <ul className={`${layout.list} ${className}`.trim()}>
      {primaryNav.map((item) => {
        const active = isActiveSection(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={`${layout.link} inline-flex items-center rounded-md transition-colors duration-150 ease-out ${
                active ? "bg-brand text-on-brand hover:bg-brand-deep" : "text-ink hover:bg-brand-tint"
              }`}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
