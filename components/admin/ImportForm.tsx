"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Notice } from "@/components/dashboard/Notice";
import { SubmitButton } from "@/components/dashboard/SubmitButton";
import { idleAdminState, type AdminFormState } from "@/lib/admin/form-state";
import type { PreviewEmployer } from "@/lib/admin/import";
import { idleImportState, type ImportPreviewState } from "@/lib/admin/import-state";
import { EMPLOYER_STATUS_LABELS, type EmployerStatus } from "@/lib/admin/types";
import { AdminTable, Empty, RowHeader, Td, Th } from "./AdminTable";

export interface ImportFormProps {
  preview: (state: ImportPreviewState, formData: FormData) => Promise<ImportPreviewState>;
  apply: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
}

function FileField({ id, name, label, help, required }: { id: string; name: string; label: string; help: ReactNode; required?: boolean }) {
  return (
    <div className="vcc-field">
      <label htmlFor={id} className="vcc-field__label">
        {label}
        {required ? (
          <span aria-hidden="true" className="type-body-sm text-ink-muted">
            {" "}
            (required)
          </span>
        ) : null}
      </label>
      <input
        id={id}
        name={name}
        type="file"
        accept=".csv,text/csv"
        required={required}
        aria-describedby={`${id}-help`}
        className="type-body min-h-11 w-full rounded-md border border-line bg-surface p-2 text-ink file:mr-3 file:rounded-md file:border-0 file:bg-brand-tint file:px-3 file:py-2 file:text-ink"
      />
      <p id={`${id}-help`} className="type-body-sm m-0 text-ink-muted">
        {help}
      </p>
    </div>
  );
}

function statusLabel(status: string | undefined): string {
  return status && status in EMPLOYER_STATUS_LABELS ? EMPLOYER_STATUS_LABELS[status as EmployerStatus] : (status ?? "");
}

function EmployerList({ id, caption, rows, detail }: { id: string; caption: string; rows: readonly PreviewEmployer[]; detail: (row: PreviewEmployer) => ReactNode }) {
  if (rows.length === 0) return null;
  return (
    <AdminTable caption={`${caption} (${rows.length})`} id={id}>
      <thead>
        <tr>
          <Th>Employer</Th>
          <Th>Published</Th>
          <Th>Details</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.slug}>
            <RowHeader>
              <span className="type-label block text-ink">{r.name}</span>
              <span className="block text-ink-muted">{r.slug}</span>
            </RowHeader>
            <Td>{r.published ? "Yes" : "No"}</Td>
            <Td>{detail(r)}</Td>
          </tr>
        ))}
      </tbody>
    </AdminTable>
  );
}

function fills(row: PreviewEmployer): ReactNode {
  return row.fills?.length ? `Fills blank ${row.fills.map((f) => f.replace(/_/g, " ")).join(", ")}` : null;
}

/**
 * Upload, preview, apply (SPEC 10.5 CSV import). The preview is the sweep importer run with writes
 * recorded only; Apply sends back the exact text that was previewed.
 */
export function ImportForm({ preview: previewAction, apply: applyAction }: ImportFormProps) {
  const [previewState, previewDispatch, previewing] = useActionState(previewAction, idleImportState());
  const [applyState, applyDispatch, applying] = useActionState(applyAction, idleAdminState());
  const [skipRejected, setSkipRejected] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const applyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (previewState.message) previewRef.current?.focus();
    setSkipRejected(false);
  }, [previewState]);
  useEffect(() => {
    if (applyState.message) applyRef.current?.focus();
  }, [applyState]);

  function onPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => previewDispatch(data));
  }
  function onApply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => applyDispatch(data));
  }

  const p = previewState.preview;
  const rejected = p?.rejected ?? [];

  return (
    <div className="flex flex-col gap-8">
      <form action={previewDispatch} onSubmit={onPreview} noValidate aria-label="Upload a CSV to preview" className="flex max-w-measure flex-col gap-4">
        <FileField
          id="employers-file"
          name="employers_file"
          label="Employers CSV"
          required
          help="The sweep's columns, as in data/employers-sweep.csv or the Export CSV file. Other columns are ignored."
        />
        <FileField
          id="links-file"
          name="links_file"
          label="Career type links CSV"
          help="Optional: employer_slug, career_type_slug, note, source_url, as in data/employer-career-types.csv. Links must name employers in the same upload."
        />
        <div>
          <SubmitButton pending={previewing} pendingLabel="Checking" variant="secondary">
            Preview import
          </SubmitButton>
        </div>
        {previewState.message ? (
          <Notice ref={previewRef} tone={previewState.status === "success" ? "info" : "error"}>
            {previewState.message}
          </Notice>
        ) : null}
      </form>

      {p ? (
        <section aria-labelledby="import-preview-title" className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h2 id="import-preview-title" className="type-h3 m-0">
              Preview{previewState.fileNames.employers ? ` of ${previewState.fileNames.employers}` : ""}
            </h2>
            <ul className="type-body m-0 flex list-disc flex-col gap-1 pl-6">
              <li>{p.inserts.length} new employers</li>
              <li>{p.updates.length} employers updated</li>
              <li>{p.unchanged.length} unchanged</li>
              <li>{p.protected.length} left alone (member, lapsed, hidden or claimed listings are never changed by an import)</li>
              <li>{rejected.length} rows rejected</li>
              <li>
                Career type links: {p.links.inserted} new, {p.links.updated} updated, {p.links.unchanged} unchanged
                {p.links.skipped ? `, ${p.links.skipped} skipped` : ""}
              </li>
            </ul>
          </div>

          {p.errors.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className="type-h4 m-0">Errors</h3>
              <ul className="type-body-sm m-0 flex list-disc flex-col gap-1 pl-6 text-danger">
                {p.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {rejected.length > 0 ? (
            <AdminTable caption={`Rejected rows (${rejected.length})`} id="import-rejected">
              <thead>
                <tr>
                  <Th>Line</Th>
                  <Th>Row</Th>
                  <Th>Why</Th>
                </tr>
              </thead>
              <tbody>
                {rejected.map((r) => (
                  <tr key={r.line}>
                    <Td>{r.line}</Td>
                    <RowHeader>{r.name ?? r.slug ?? <Empty>No name</Empty>}</RowHeader>
                    <Td className="text-danger">{r.reasons.join("; ")}</Td>
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          ) : null}

          <EmployerList id="import-inserts" caption="New employers" rows={p.inserts} detail={(r) => fills(r) ?? <Empty>New listing, status basic</Empty>} />
          <EmployerList
            id="import-updates"
            caption="Updated employers"
            rows={p.updates}
            detail={(r) => (
              <>
                <span className="block">Changes {r.changes?.length ? r.changes.map((c) => c.replace(/_/g, " ")).join(", ") : "nothing visible"}</span>
                {fills(r) ? <span className="block text-ink-muted">{fills(r)}</span> : null}
              </>
            )}
          />
          <EmployerList id="import-protected" caption="Left alone" rows={p.protected} detail={(r) => `${statusLabel(r.status)} listing: the import never changes it`} />

          {p.warnings.length > 0 ? (
            <details className="type-body-sm">
              <summary className="type-label inline-flex min-h-11 cursor-pointer items-center">Warnings ({p.warnings.length})</summary>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-6 text-ink-muted">
                {p.warnings.map((w, i) => (
                  <li key={`${i}-${w}`}>{w}</li>
                ))}
              </ul>
            </details>
          ) : null}

          {p.canApply ? (
            <form action={applyDispatch} onSubmit={onApply} noValidate aria-label="Apply the import" className="flex max-w-measure flex-col gap-4">
              <textarea name="employers_csv" defaultValue={previewState.employersCsv ?? ""} hidden readOnly aria-hidden="true" tabIndex={-1} />
              <textarea name="links_csv" defaultValue={previewState.linksCsv ?? ""} hidden readOnly aria-hidden="true" tabIndex={-1} />
              {rejected.length > 0 ? (
                <label className="type-body flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    name="skip_rejected"
                    checked={skipRejected}
                    onChange={(e) => setSkipRejected(e.target.checked)}
                    className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand"
                  />
                  <span>Import the valid rows only, and skip the {rejected.length} rejected</span>
                </label>
              ) : null}
              <div>
                <SubmitButton pending={applying} pendingLabel="Importing">
                  Apply import
                </SubmitButton>
              </div>
              {applyState.message ? (
                <Notice ref={applyRef} tone={applyState.status === "success" ? "success" : "error"}>
                  {applyState.message}
                </Notice>
              ) : null}
            </form>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
