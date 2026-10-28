import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { Container } from "@/components/layout/Container";
import { Notice } from "@/components/dashboard/Notice";
import { isDemo, requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

// Every admin page sets its own title and noindex through pageMetadata; this is the fallback.
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The admin shell (SPEC 10.5): who is signed in, the section nav, and the demo note. requireAdmin
 * here sends signed-out visitors to sign-in and gives everyone not on ADMIN_EMAILS a 404; every
 * page calls it again, because a layout is not re-run on every navigation.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const demo = isDemo();
  return (
    <>
      <div className="border-b border-line bg-surface-warm">
        <Container className="flex flex-col gap-3 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="type-eyebrow m-0 text-ink-muted">VC Careers admin</p>
            <p className="type-body-sm m-0 break-all text-ink-muted">Signed in as {admin.email}</p>
          </div>
          <AdminNav />
          {demo ? (
            <Notice tone="info" live={false}>
              Demo mode: no account system or database is connected. These pages show the seed files read-only, and nothing you save is kept.
            </Notice>
          ) : null}
        </Container>
      </div>
      {children}
    </>
  );
}
