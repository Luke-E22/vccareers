import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { ImportForm } from "@/components/admin/ImportForm";
import { buttonClasses } from "@/components/ui/Button";
import { requireAdmin } from "@/lib/auth/session";
import { pageMetadata } from "@/lib/seo/metadata";
import { applyImportAction, previewImportAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: import employers",
  description: "Upload a sweep CSV, check every row against the seed rules, preview the changes and apply them.",
  path: "/admin/employers/import",
  noindex: true,
});

/**
 * /admin/employers/import (SPEC 10.5, 11): the sweep importer behind a preview. Rows are checked
 * with the seed schema; member, lapsed, hidden and claimed listings are never changed; blank
 * outreach fields are filled but admin edits are never overwritten.
 */
export default async function AdminImportPage() {
  await requireAdmin();
  return (
    <AdminPage
      title="Import employers"
      id="admin-import-title"
      intro="Upload a CSV in the sweep's format. We check every row, show what would change, and save nothing until you apply it. Listings that are members, lapsed, hidden or claimed are never changed by an import."
      action={
        <Link href="/admin/employers" className={buttonClasses({ variant: "ghost" })}>
          Back to employers
        </Link>
      }
    >
      <ImportForm preview={previewImportAction} apply={applyImportAction} />
    </AdminPage>
  );
}
