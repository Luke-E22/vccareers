import type { Metadata } from "next";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { ActionButton } from "@/components/admin/ops/ActionButton";
import { EmptyState } from "@/components/admin/ops/EmptyState";
import { opsNote, type OpsNote } from "@/components/admin/ops/notes";
import { SegmentedLinks } from "@/components/admin/ops/SegmentedLinks";
import { Notice } from "@/components/dashboard/Notice";
import { Tag } from "@/components/ui/Tag";
import { formatAdminDateTime as formatDateTime } from "@/lib/admin/format";
import { DEMO_WRITE_ERROR } from "@/lib/auth/config";
import { isDemo, requireAdmin } from "@/lib/auth/session";
import { countOpenInquiries, INQUIRY_KINDS, INQUIRY_LIMIT, listInquiries, NO_DATABASE_ERROR, type AdminInquiry, type InquiryKind } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { pageMetadata } from "@/lib/seo/metadata";
import { setInquiryHandledAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: inquiries",
  description: "School inquiries, contact messages and employer inquiries sent through venturacountycareers.com, newest first.",
  path: "/admin/inquiries",
  noindex: true,
});

const NOTES: Record<string, OpsNote> = {
  handled: { tone: "success", text: "Marked handled. It moved out of the open list." },
  reopened: { tone: "success", text: "Open again. It is back in the open list." },
};

const SECTIONS: Record<InquiryKind, { title: string; intro: string; empty: string }> = {
  school: {
    title: "School inquiries",
    intro: "From the Bring VC Careers to your school form on /about/schools.",
    empty: "When a school asks about VC Careers, it shows here.",
  },
  contact: {
    title: "Contact messages",
    intro: "From the contact form on /contact, including privacy and data requests.",
    empty: "Messages from the contact form show here.",
  },
  employer: {
    title: "Employer inquiries",
    intro: "Questions from employers about listings and membership.",
    empty: "Employer questions show here.",
  },
};

function InquiryItem({ item, showAll, readOnly }: { item: AdminInquiry; showAll: boolean; readOnly: boolean }) {
  const headingId = `inquiry-${item.id}`;
  const who = [item.role, item.organization].filter(Boolean).join(", ");
  return (
    <li>
      <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border-thin border-line bg-surface-raised p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id={headingId} className="type-h4 m-0 text-ink">
              {item.name || "No name given"}
            </h3>
            {who ? <p className="type-body-sm m-0 text-ink-muted">{who}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {item.topic ? (
              <Tag variant="brand" size="sm">
                {item.topic}
              </Tag>
            ) : null}
            {item.handledAt ? (
              <Tag variant="muted" size="sm">
                Handled
              </Tag>
            ) : (
              <Tag variant="highlight" size="sm">
                Open
              </Tag>
            )}
          </div>
        </div>
        <p className="type-body-sm m-0 text-ink-muted">
          <a className="vcc-link break-all" href={`mailto:${item.email}`}>
            {item.email}
          </a>
          {" · "}
          Sent {formatDateTime(item.createdAt) ?? "at an unknown time"}
          {item.handledAt ? ` · Handled ${formatDateTime(item.handledAt)}` : null}
        </p>
        <p className="type-body m-0 whitespace-pre-line break-words text-ink">{item.message}</p>
        <form action={setInquiryHandledAction}>
          <input type="hidden" name="kind" value={item.kind} />
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="handled" value={item.handledAt ? "false" : "true"} />
          {showAll ? <input type="hidden" name="show" value="all" /> : null}
          <ActionButton label={item.handledAt ? "Reopen" : "Mark handled"} context={`${item.name || "No name given"}, ${formatDateTime(item.createdAt) ?? ""}`} disabled={readOnly} />
        </form>
      </article>
    </li>
  );
}

/**
 * Inquiries (SPEC 7 school_inquiries, contact_messages, employer_inquiries; SPEC 10.5): newest
 * first, open ones only unless "All" is chosen, with Mark handled and Reopen. Demo and seed mode:
 * nothing is stored without a database, so each section shows its empty state.
 */
export default async function AdminInquiriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const showAll = (Array.isArray(params.show) ? params.show[0] : params.show) === "all";
  // Null in demo mode: the demo admin never reads with the service role.
  const db = opsServiceDb(admin);
  const demo = isDemo();
  const readOnly = demo || !db;
  const [counts, ...lists] = await Promise.all([countOpenInquiries(db), ...INQUIRY_KINDS.map((kind) => listInquiries(db, kind, { includeHandled: showAll }))]);
  const note = opsNote(params.note, NOTES);

  return (
    <AdminPage
      title="Inquiries"
      id="admin-inquiries-title"
      intro="Everything people sent us through the site, newest first. Reply by email, then mark it handled."
    >
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {readOnly ? (
        <Notice tone="info" live={false}>
          {demo ? DEMO_WRITE_ERROR : NO_DATABASE_ERROR}
        </Notice>
      ) : null}
      <div className="flex flex-col gap-3">
        <SegmentedLinks
          label="Which messages"
          items={[
            { href: "/admin/inquiries", label: "Open", current: !showAll },
            { href: "/admin/inquiries?show=all", label: "All", current: showAll },
          ]}
        />
        <nav aria-label="Inquiry sections">
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-1 p-0">
            {INQUIRY_KINDS.map((kind) => (
              <li key={kind}>
                <a className="vcc-link type-body inline-flex min-h-11 items-center" href={`#inquiries-${kind}`}>
                  {SECTIONS[kind].title} ({counts[kind]} open)
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      {INQUIRY_KINDS.map((kind, index) => {
        const { items, truncated } = lists[index]!;
        const section = SECTIONS[kind];
        return (
          <div key={kind} id={`inquiries-${kind}`} className="scroll-mt-6">
            <AdminSection title={`${section.title} (${counts[kind]} open)`} id={`inquiries-${kind}-title`} intro={section.intro}>
              {items.length === 0 ? (
                <EmptyState title={showAll ? "Nothing here yet" : "Nothing open"}>{db ? section.empty : "No database is connected, so nothing has been stored yet."}</EmptyState>
              ) : (
                <>
                  <ul className="m-0 flex list-none flex-col gap-4 p-0">
                    {items.map((item) => (
                      <InquiryItem key={item.id} item={item} showAll={showAll} readOnly={readOnly} />
                    ))}
                  </ul>
                  {truncated ? <p className="type-body-sm m-0 text-ink-muted">Showing the newest {INQUIRY_LIMIT}. Mark some handled to see older ones.</p> : null}
                </>
              )}
            </AdminSection>
          </div>
        );
      })}
    </AdminPage>
  );
}
