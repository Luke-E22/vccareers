/**
 * The admin sections (SPEC 10.5), in nav order. The employer side (Employers, Claims, Memberships,
 * Featured) and the operations side (News, Quiz stats, School codes, Inquiries, Public careers
 * review) share one nav in app/admin/layout.tsx. Client-safe.
 */
export interface AdminNavItem {
  href: string;
  label: string;
  /** One line for the /admin overview. */
  description: string;
}

export const ADMIN_HOME_PATH = "/admin";

export const ADMIN_NAV: readonly AdminNavItem[] = [
  { href: "/admin/employers", label: "Employers", description: "Every listing with its outreach fields. Edit, export and import CSV." },
  { href: "/admin/claims", label: "Claims", description: "Claims whose email domain did not match, and purchases held for review." },
  { href: "/admin/memberships", label: "Memberships", description: "Tier, status and renewal dates, with links to Stripe." },
  { href: "/admin/featured", label: "Featured", description: "Featured placements: add, pause, change weight, end." },
  { href: "/admin/news", label: "News", description: "Reported posts and moderation." },
  { href: "/admin/quiz", label: "Quiz stats", description: "Sessions per day, completion, top career types and school codes." },
  { href: "/admin/schools", label: "School codes", description: "Create and turn off campus links." },
  { href: "/admin/inquiries", label: "Inquiries", description: "School, contact and employer messages." },
  { href: "/admin/careers", label: "Public careers review", description: "City and County job classes waiting for review." },
];

/** The nav item a path belongs to (the longest matching prefix), or null on /admin itself. */
export function activeAdminNav(pathname: string): AdminNavItem | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  let best: AdminNavItem | null = null;
  for (const item of ADMIN_NAV) {
    if ((path === item.href || path.startsWith(`${item.href}/`)) && (!best || item.href.length > best.href.length)) best = item;
  }
  return best;
}
