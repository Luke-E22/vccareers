import Link from "next/link";
import { Tag, type StaticTagProps } from "@/components/ui/Tag";
import { employersHref, type EmployerFilters } from "@/lib/admin/employer-filters";
import { formatAdminDate } from "@/lib/admin/format";
import { EMPLOYER_STATUS_LABELS, OUTREACH_LABELS, type AdminEmployer, type EmployerStatus } from "@/lib/admin/types";
import { AdminTable, Empty, RowHeader, Td, Th } from "./AdminTable";

const STATUS_TAG: Record<EmployerStatus, NonNullable<StaticTagProps["variant"]>> = {
  member: "success",
  basic: "default",
  lapsed: "muted",
  hidden: "muted",
};

/** The admin employers table: one row per employer with the outreach columns and an Edit link. */
export function EmployerTable({ employers, filters, editing }: { employers: readonly AdminEmployer[]; filters: EmployerFilters; editing: string | null }) {
  return (
    <AdminTable caption="Employer list" id="employers-table" captionHidden>
      <thead>
        <tr>
          <Th>Employer</Th>
          <Th>Status</Th>
          <Th>Published</Th>
          <Th>Outreach</Th>
          <Th>Priority</Th>
          <Th>Contact</Th>
          <Th>Last contacted</Th>
          <Th>Next follow-up</Th>
          <Th>Hiring for</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {employers.map((e) => {
          const isEditing = editing === e.slug;
          return (
            <tr key={e.id} className={isEditing ? "bg-brand-tint" : undefined}>
              <RowHeader className="min-w-56">
                <span className="type-label block text-ink">{e.name}</span>
                <span className="block text-ink-muted">{e.slug}</span>
                {e.hq_city ? <span className="block text-ink-muted">{e.hq_city}</span> : null}
              </RowHeader>
              <Td>
                <div className="flex flex-col items-start gap-1">
                  <Tag size="sm" variant={STATUS_TAG[e.status]}>
                    {EMPLOYER_STATUS_LABELS[e.status]}
                  </Tag>
                  {e.claim_pending ? (
                    <Tag size="sm" variant="highlight">
                      Claim waiting
                    </Tag>
                  ) : null}
                </div>
              </Td>
              <Td>{e.published ? "Yes" : "No"}</Td>
              <Td className="whitespace-nowrap">{OUTREACH_LABELS[e.outreach_status]}</Td>
              <Td>{e.priority ?? <Empty />}</Td>
              <Td className={e.contact_name || e.contact_email || e.contact_phone ? "min-w-48" : undefined}>
                {e.contact_name || e.contact_email || e.contact_phone ? (
                  <>
                    {e.contact_name ? <span className="block">{e.contact_name}</span> : null}
                    {e.contact_title ? <span className="block text-ink-muted">{e.contact_title}</span> : null}
                    {e.contact_email ? <span className="block break-all">{e.contact_email}</span> : null}
                    {e.contact_phone ? <span className="block">{e.contact_phone}</span> : null}
                  </>
                ) : (
                  <Empty />
                )}
              </Td>
              <Td className="whitespace-nowrap">{formatAdminDate(e.last_contacted_at) ?? <Empty>Never</Empty>}</Td>
              <Td className="whitespace-nowrap">{formatAdminDate(e.next_followup_at) ?? <Empty />}</Td>
              <Td className="min-w-40">{e.career_type_titles.length > 0 ? `${e.career_type_titles.length}: ${e.career_type_titles.slice(0, 3).join(", ")}${e.career_type_titles.length > 3 ? " and more" : ""}` : <Empty />}</Td>
              <Td>
                {isEditing ? (
                  <a href="#edit-panel" className="type-label inline-flex min-h-11 min-w-11 items-center text-link underline underline-offset-4">
                    Editing<span className="sr-only"> {e.name}</span>
                  </a>
                ) : (
                  <Link
                    href={employersHref(filters, { edit: e.slug, hash: "edit-panel" })}
                    className="type-label inline-flex min-h-11 min-w-11 items-center text-link underline underline-offset-4"
                  >
                    Edit<span className="sr-only"> {e.name}</span>
                  </Link>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </AdminTable>
  );
}
