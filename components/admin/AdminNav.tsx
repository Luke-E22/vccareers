"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_HOME_PATH, ADMIN_NAV, activeAdminNav } from "@/lib/admin/nav";

/** The admin sections. The current one carries aria-current="page" and an underline bar. */
export function AdminNav() {
  const pathname = usePathname() ?? ADMIN_HOME_PATH;
  const active = activeAdminNav(pathname);
  const onHome = !active && (pathname === ADMIN_HOME_PATH || pathname === `${ADMIN_HOME_PATH}/`);
  const linkClass = (current: boolean) =>
    `type-label inline-flex min-h-11 items-center border-b-2 px-1 ${current ? "border-brand-deep text-ink" : "border-transparent text-link underline underline-offset-4"}`;
  return (
    <nav aria-label="Admin">
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0">
        <li>
          <Link href={ADMIN_HOME_PATH} aria-current={onHome ? "page" : undefined} className={linkClass(onHome)}>
            Overview
          </Link>
        </li>
        {ADMIN_NAV.map((item) => {
          const current = active?.href === item.href;
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={current ? "page" : undefined} className={linkClass(current)}>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
