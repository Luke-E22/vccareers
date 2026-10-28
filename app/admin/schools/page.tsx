import type { Metadata } from "next";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { AdminTable, Empty, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { ActionButton } from "@/components/admin/ops/ActionButton";
import { CopyLinkButton } from "@/components/admin/ops/CopyLinkButton";
import { EmptyState } from "@/components/admin/ops/EmptyState";
import { opsNote, type OpsNote } from "@/components/admin/ops/notes";
import { SchoolCodeForm } from "@/components/admin/ops/SchoolCodeForm";
import { Notice } from "@/components/dashboard/Notice";
import { Tag } from "@/components/ui/Tag";
import { plural } from "@/lib/admin/format";
import { DEMO_WRITE_ERROR } from "@/lib/auth/config";
import { isDemo, requireAdmin } from "@/lib/auth/session";
import { campusPath, listSchoolCodes, NO_DATABASE_ERROR } from "@/lib/data/admin-ops";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { absoluteUrl, pageMetadata } from "@/lib/seo/metadata";
import { setSchoolCodeActiveAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: school codes",
  description: "Create, pause and share the campus links that attribute quiz sessions to a Ventura County school.",
  path: "/admin/schools",
  noindex: true,
});

const NOTES: Record<string, OpsNote> = {
  deactivated: { tone: "success", text: "The code is inactive. Its campus link now opens the quiz with no school, and new sessions carry no code." },
  reactivated: { tone: "success", text: "The code is active again. New sessions from its campus link carry the code." },
};

/**
 * School codes (SPEC 7 school_codes, 9.5, 10.5): create a code, deactivate or reactivate it, and
 * copy the campus link /s/<code>. A code names a school, never a student. Sessions per code per
 * month are on /admin/quiz. Demo and seed mode: read-only (no codes exist without a database or
 * data/school-codes.json).
 */
export default async function AdminSchoolsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  // Null in demo mode: the demo admin never reads with the service role.
  const db = opsServiceDb(admin);
  const demo = isDemo();
  const readOnly = demo || !db;
  const readOnlyNote = demo ? DEMO_WRITE_ERROR : !db ? NO_DATABASE_ERROR : null;
  const codes = await listSchoolCodes(db);
  const note = opsNote(params.note, NOTES);

  return (
    <AdminPage
      title="School codes"
      id="admin-schools-title"
      intro="A school code gives a campus its own quiz link. Sessions started from it carry the code, so a school sees its own totals. A code names a school, never a student."
    >
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {readOnly && readOnlyNote ? (
        <Notice tone="info" live={false}>
          {readOnlyNote}
        </Notice>
      ) : null}

      <AdminSection title="Create a school code" id="schools-create">
        <SchoolCodeForm readOnly={readOnly} readOnlyNote={readOnlyNote} />
      </AdminSection>

      <AdminSection
        title="Codes"
        id="schools-list"
        intro="Deactivating a code stops new sessions from carrying it. Sessions already saved keep it, so past totals do not change."
      >
        {codes.length === 0 ? (
          <EmptyState title="No school codes yet">
            {db ? "Create the first one above." : "No database is connected, and data/school-codes.json does not exist, so there are no codes to show."}
          </EmptyState>
        ) : (
          <AdminTable id="school-codes" caption={plural(codes.length, "school code")} captionHidden>
            <thead>
              <tr>
                <Th>School</Th>
                <Th>Code and campus link</Th>
                <Th>Counselor</Th>
                <Th>Status</Th>
                <Th>Action</Th>
              </tr>
            </thead>
            <tbody>
              {codes.map((s) => {
                const url = absoluteUrl(campusPath(s.code));
                return (
                  <tr key={s.code}>
                    <RowHeader>
                      <span className="block font-semibold">{s.schoolName}</span>
                      {s.district ? <span className="block text-ink-muted">{s.district}</span> : null}
                    </RowHeader>
                    <Td>
                      <span className="block font-semibold">{s.code}</span>
                      <span className="block break-all text-ink-muted">{url}</span>
                      <span className="mt-2 block">
                        <CopyLinkButton url={url} context={s.schoolName} />
                      </span>
                    </Td>
                    <Td>
                      {s.contactName || s.contactEmail ? (
                        <>
                          {s.contactName ? <span className="block">{s.contactName}</span> : null}
                          {s.contactEmail ? (
                            <a className="vcc-link break-all" href={`mailto:${s.contactEmail}`}>
                              {s.contactEmail}
                            </a>
                          ) : null}
                        </>
                      ) : (
                        <Empty />
                      )}
                    </Td>
                    <Td>
                      <Tag variant={s.active ? "success" : "muted"} size="sm">
                        {s.active ? "Active" : "Inactive"}
                      </Tag>
                    </Td>
                    <Td>
                      <form action={setSchoolCodeActiveAction}>
                        <input type="hidden" name="code" value={s.code} />
                        <input type="hidden" name="active" value={s.active ? "false" : "true"} />
                        <ActionButton label={s.active ? "Deactivate" : "Reactivate"} context={s.schoolName} disabled={readOnly} />
                      </form>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTable>
        )}
      </AdminSection>
    </AdminPage>
  );
}
