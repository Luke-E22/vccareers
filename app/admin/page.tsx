import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { plural } from "@/lib/admin/format";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminOverview } from "@/lib/data/admin-employers";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin",
  description: "VC Careers admin: employers and outreach, claims, memberships, featured placements, news, quiz stats, school codes and inquiries.",
  path: "/admin",
  noindex: true,
});

/** /admin (SPEC 10.5): live counts for the employer side and a way into every section. */
export default async function AdminHomePage() {
  const admin = await requireAdmin();
  const o = await getAdminOverview(admin);
  const counts: Record<string, string> = {
    "/admin/employers": `${plural(o.employers, "listing")}, ${o.published.toLocaleString("en-US")} published, ${plural(o.members, "member")}`,
    "/admin/claims": o.claimsWaiting === 0 ? "No claims waiting" : `${plural(o.claimsWaiting, "request")} waiting`,
    "/admin/memberships": `${plural(o.liveMemberships, "live membership")}`,
    "/admin/featured": `${plural(o.activePlacements, "active placement")}`,
  };
  return (
    <AdminPage
      title="Admin"
      id="admin-home-title"
      intro={o.seed ? "Counts from the seed files in data/ (demo mode)." : "Live counts from the database."}
    >
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-3">
        {ADMIN_NAV.map((item) => (
          <li key={item.href} className="flex">
            <Link
              href={item.href}
              className="flex w-full flex-col gap-2 rounded-lg border border-line bg-surface p-5 text-ink no-underline hover:border-line-strong hover:shadow-pop focus-visible:rounded-lg"
            >
              <span className="type-h4 text-link underline underline-offset-4">{item.label}</span>
              {counts[item.href] ? <span className="type-label">{counts[item.href]}</span> : null}
              <span className="type-body-sm text-ink-muted">{item.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminPage>
  );
}
