import type { Metadata } from "next";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { AdminPage } from "@/components/admin/AdminPage";
import { EmployerEditForm } from "@/components/admin/EmployerEditForm";
import { EmployerFilters } from "@/components/admin/EmployerFilters";
import { EmployerTable } from "@/components/admin/EmployerTable";
import { Pager } from "@/components/admin/Pager";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import {
  ADMIN_EMPLOYERS_PER_PAGE,
  employersExportHref,
  employersHref,
  hasEmployerFilters,
  parseEditSlug,
  parseEmployerFilters,
} from "@/lib/admin/employer-filters";
import { plural } from "@/lib/admin/format";
import { EMPLOYER_STATUS_LABELS, OUTREACH_LABELS } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth/session";
import { getAdminCareerTypeOptions, getAdminEmployer, listAdminEmployers } from "@/lib/data/admin-employers";
import { pageMetadata } from "@/lib/seo/metadata";
import { saveEmployerAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: employers",
  description: "Every employer listing with its outreach fields: search, filter, edit, and export or import CSV.",
  path: "/admin/employers",
  noindex: true,
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /admin/employers (SPEC 10.5): every employer, unpublished and hidden too, with search (name,
 * slug, city) and filters by status and outreach status in the URL, 50 per page, the inline editor
 * (?edit=<slug>), CSV export of the filtered view and the CSV import.
 */
export default async function AdminEmployersPage({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const filters = parseEmployerFilters(params);
  const editSlug = parseEditSlug(params);

  const [page, detail, careerTypes] = await Promise.all([
    listAdminEmployers(admin, filters, { page: filters.page, perPage: ADMIN_EMPLOYERS_PER_PAGE }),
    editSlug ? getAdminEmployer(admin, editSlug) : Promise.resolve(null),
    editSlug ? getAdminCareerTypeOptions(admin) : Promise.resolve([]),
  ]);

  const first = page.total === 0 ? 0 : (page.page - 1) * page.perPage + 1;
  const last = Math.min(page.total, page.page * page.perPage);
  const describe = [
    filters.q ? `matching "${filters.q}"` : null,
    filters.status ? `with status ${EMPLOYER_STATUS_LABELS[filters.status].toLowerCase()}` : null,
    filters.outreach ? `with outreach ${OUTREACH_LABELS[filters.outreach].toLowerCase()}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <AdminPage
      title="Employers"
      id="admin-employers-title"
      intro="Every listing, published or not. Edit outreach, publishing and the career types an employer hires for. Export what you see as CSV."
      action={
        <div className="flex flex-wrap gap-3">
          <a href={employersExportHref(filters)} download className={buttonClasses({ variant: "secondary" })}>
            Export CSV
            <Download aria-hidden="true" size={20} className="size-5 shrink-0" />
          </a>
          <Link href="/admin/employers/import" className={buttonClasses({ variant: "ghost" })}>
            Import CSV
            <Upload aria-hidden="true" size={20} className="size-5 shrink-0" />
          </Link>
        </div>
      }
    >
      {page.seed ? (
        <Notice tone="info" live={false}>
          These rows come from the seed files in data/. The sweep has no outreach status or contact dates yet, so every listing shows Not contacted.
        </Notice>
      ) : null}

      <EmployerFilters filters={filters} />

      {editSlug ? (
        <section id="edit-panel" aria-labelledby="edit-panel-title" tabIndex={-1} className="flex flex-col gap-6 rounded-lg border border-line-strong p-4 focus-visible:rounded-lg md:p-6">
          {detail ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 id="edit-panel-title" className="type-h3 m-0">
                    Edit {detail.employer.name}
                  </h2>
                  <p className="type-body-sm m-0 text-ink-muted">
                    {detail.employer.slug}
                    {detail.employer.industry_name ? ` · ${detail.employer.industry_name}` : ""}
                    {detail.employer.email_domain ? ` · claims verify at ${detail.employer.email_domain}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.employer.published && detail.employer.status !== "hidden" ? (
                    <Link href={`/directory/${detail.employer.slug}`} className={buttonClasses({ variant: "ghost" })}>
                      View public profile
                    </Link>
                  ) : null}
                  <Link href={employersHref(filters)} className={buttonClasses({ variant: "secondary" })}>
                    Close editor
                  </Link>
                </div>
              </div>
              <EmployerEditForm
                key={`${detail.employer.id}:${detail.employer.updated_at ?? ""}`}
                employer={detail.employer}
                careerTypes={careerTypes}
                hasLiveMembership={detail.hasLiveMembership}
                action={saveEmployerAction}
              />
            </>
          ) : (
            <>
              <h2 id="edit-panel-title" className="type-h3 m-0">
                Listing not found
              </h2>
              <p className="type-body m-0">
                No employer has the slug {editSlug}. <Link className="vcc-link" href={employersHref(filters)}>Back to the list</Link>
              </p>
            </>
          )}
        </section>
      ) : null}

      <div className="flex flex-col gap-4">
        <h2 className="type-h4 m-0" id="employers-count">
          <span role="status">
            {page.total === 0
              ? `No employers ${describe || "yet"}`
              : `${plural(page.total, "employer")}${describe ? ` ${describe}` : ""}`}
          </span>
        </h2>
        {page.total > 0 && page.items.length > 0 ? (
          <>
            <p className="type-body-sm m-0 text-ink-muted">
              Showing {first.toLocaleString("en-US")} to {last.toLocaleString("en-US")}. The export includes every page.
            </p>
            <EmployerTable employers={page.items} filters={filters} editing={editSlug} />
          </>
        ) : page.total > 0 ? (
          <p className="type-body m-0">
            This page is past the end. <Link className="vcc-link" href={employersHref({ ...filters, page: Math.ceil(page.total / page.perPage) })}>Go to the last page</Link>
          </p>
        ) : hasEmployerFilters(filters) ? (
          <p className="type-body m-0">
            Try fewer filters. <Link className="vcc-link" href={employersHref({})}>Show every employer</Link>
          </p>
        ) : null}
        <Pager page={page.page} perPage={page.perPage} total={page.total} label="Employer pages" href={(p) => employersHref({ ...filters, page: p })} />
      </div>
    </AdminPage>
  );
}
