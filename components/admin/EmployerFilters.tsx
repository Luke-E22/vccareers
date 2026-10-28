import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { ADMIN_EMPLOYERS_PATH, hasEmployerFilters, type EmployerFilters as Filters } from "@/lib/admin/employer-filters";
import { EMPLOYER_STATUSES, EMPLOYER_STATUS_LABELS, OUTREACH_LABELS, OUTREACH_STATUSES } from "@/lib/admin/types";

/**
 * Search and filters for /admin/employers: a GET form, so every view is a URL (bookmark it, share
 * it with the export link, use Back). Works without JavaScript.
 */
export function EmployerFilters({ filters }: { filters: Filters }) {
  return (
    <form method="get" action={ADMIN_EMPLOYERS_PATH} role="search" aria-label="Filter employers" className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
      <Field label="Search name, slug or city" name="q" type="text" defaultValue={filters.q} autoComplete="off" maxLength={100} />
      <Field
        as="select"
        label="Status"
        name="status"
        defaultValue={filters.status ?? ""}
        options={[{ value: "", label: "All statuses" }, ...EMPLOYER_STATUSES.map((s) => ({ value: s, label: EMPLOYER_STATUS_LABELS[s] }))]}
      />
      <Field
        as="select"
        label="Outreach"
        name="outreach"
        defaultValue={filters.outreach ?? ""}
        options={[{ value: "", label: "All outreach" }, ...OUTREACH_STATUSES.map((s) => ({ value: s, label: OUTREACH_LABELS[s] }))]}
      />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClasses({ variant: "secondary" })}>
          Apply filters
        </button>
        {hasEmployerFilters(filters) ? (
          <Link href={ADMIN_EMPLOYERS_PATH} className={buttonClasses({ variant: "ghost" })}>
            Clear filters
          </Link>
        ) : null}
      </div>
    </form>
  );
}
