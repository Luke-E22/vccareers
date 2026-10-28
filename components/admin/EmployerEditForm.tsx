"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CircleAlert } from "lucide-react";
import { Notice } from "@/components/dashboard/Notice";
import { SubmitButton } from "@/components/dashboard/SubmitButton";
import { Field } from "@/components/ui/Field";
import { firstErrorField, isoToCountyDate, type EmployerEditField } from "@/lib/admin/employer-edit";
import { idleAdminState, type AdminFormState } from "@/lib/admin/form-state";
import { EMPLOYER_STATUS_LABELS, OUTREACH_LABELS, OUTREACH_STATUSES, type AdminEmployer, type CareerTypeOption } from "@/lib/admin/types";

export type EmployerEditState = AdminFormState<EmployerEditField | "employer_id">;
export type EmployerEditAction = (state: EmployerEditState, formData: FormData) => Promise<EmployerEditState>;

export interface EmployerEditFormProps {
  employer: AdminEmployer;
  careerTypes: readonly CareerTypeOption[];
  /** The listing has a membership that still counts, so member is a valid status. */
  hasLiveMembership: boolean;
  action: EmployerEditAction;
}

/**
 * The inline editor on /admin/employers: outreach fields, published, status and the career types
 * the employer hires for (admins are not held to the 10-type limit). Dispatches by hand so an error
 * keeps what was typed; field errors sit under their fields and the first one gets focus.
 */
export function EmployerEditForm({ employer, careerTypes, hasLiveMembership, action }: EmployerEditFormProps) {
  const [state, formAction, pending] = useActionState(action, idleAdminState() as EmployerEditState);
  const messageRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const idBySlug = useMemo(() => new Map(careerTypes.map((ct) => [ct.slug, ct.id])), [careerTypes]);
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(employer.career_type_slugs.map((slug) => idBySlug.get(slug)).filter((id): id is string => Boolean(id))),
  );

  useEffect(() => {
    if (!state.message) return;
    const field = firstErrorField(state.fieldErrors);
    const target = field ? formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`) : null;
    (target ?? messageRef.current)?.focus();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const statusOptions = [
    { value: "basic", label: EMPLOYER_STATUS_LABELS.basic },
    { value: "hidden", label: `${EMPLOYER_STATUS_LABELS.hidden} (off the site)` },
    {
      value: "member",
      label: hasLiveMembership || employer.status === "member" ? EMPLOYER_STATUS_LABELS.member : `${EMPLOYER_STATUS_LABELS.member} (needs a live membership)`,
      disabled: !hasLiveMembership && employer.status !== "member",
    },
    ...(employer.status === "lapsed" ? [{ value: "lapsed", label: `${EMPLOYER_STATUS_LABELS.lapsed} (set by billing)` }] : []),
  ];

  const errors = state.fieldErrors;
  const careerTypesId = `career-types-${employer.slug}`;
  const careerTypesHelpId = `${careerTypesId}-help`;
  const careerTypesErrorId = `${careerTypesId}-error`;

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} noValidate aria-label={`Edit ${employer.name}`} className="flex flex-col gap-8">
      <input type="hidden" name="employer_id" value={employer.id} />
      <input type="hidden" name="expected_updated_at" value={employer.updated_at ?? ""} />
      <input type="hidden" name="employer_slug" value={employer.slug} />
      <input type="hidden" name="career_types_present" value="1" />

      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <legend className="type-h4 mb-2 p-0">Outreach</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            as="select"
            label="Outreach status"
            name="outreach_status"
            defaultValue={employer.outreach_status}
            options={OUTREACH_STATUSES.map((s) => ({ value: s, label: OUTREACH_LABELS[s] }))}
            error={errors.outreach_status}
          />
          <Field
            as="select"
            label="Priority"
            name="priority"
            defaultValue={employer.priority ? String(employer.priority) : ""}
            options={[
              { value: "", label: "None" },
              { value: "1", label: "1: hires entry-level in volume" },
              { value: "2", label: "2: hires early-career sometimes" },
              { value: "3", label: "3: everyone else" },
            ]}
            error={errors.priority}
          />
          <Field label="Contact name" name="contact_name" defaultValue={employer.contact_name ?? ""} autoComplete="off" error={errors.contact_name} />
          <Field label="Contact title" name="contact_title" defaultValue={employer.contact_title ?? ""} autoComplete="off" error={errors.contact_title} />
          <Field type="email" label="Contact email" name="contact_email" defaultValue={employer.contact_email ?? ""} autoComplete="off" error={errors.contact_email} />
          <Field type="tel" label="Contact phone" name="contact_phone" defaultValue={employer.contact_phone ?? ""} autoComplete="off" error={errors.contact_phone} />
          <Field type="date" label="Last contacted" name="last_contacted_at" defaultValue={isoToCountyDate(employer.last_contacted_at)} error={errors.last_contacted_at} />
          <Field type="date" label="Next follow-up" name="next_followup_at" defaultValue={isoToCountyDate(employer.next_followup_at)} error={errors.next_followup_at} />
        </div>
        <Field as="textarea" label="Outreach notes" name="outreach_notes" rows={4} defaultValue={employer.outreach_notes ?? ""} help="Admin only. Never shown on the site." error={errors.outreach_notes} />
      </fieldset>

      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <legend className="type-h4 mb-2 p-0">Listing</legend>
        <div className="grid gap-4 md:grid-cols-2 md:items-start">
          <Field
            as="select"
            label="Status"
            name="status"
            defaultValue={employer.status}
            options={statusOptions}
            help="Member and lapsed follow billing. Hidden takes the listing off the site."
            error={errors.status}
          />
          <label className="type-body flex min-h-11 cursor-pointer items-center gap-3 md:mt-7">
            <input type="checkbox" name="published" defaultChecked={employer.published} className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand" />
            <span>Published in the directory</span>
          </label>
        </div>

        <fieldset
          id={careerTypesId}
          aria-describedby={[careerTypesHelpId, errors.career_types ? careerTypesErrorId : null].filter(Boolean).join(" ")}
          aria-invalid={errors.career_types ? true : undefined}
          className="vcc-field m-0 min-w-0 border-0 p-0"
        >
          <legend className="vcc-field__label mb-2 p-0">Hiring for</legend>
          <p id={careerTypesHelpId} className="type-body-sm m-0 text-ink-muted">
            <span aria-live="polite">{checked.size === 1 ? "1 career type" : `${checked.size} career types`} chosen.</span> Admins are not held to the limit of 10 that employers have.
          </p>
          <div className="grid gap-x-6 gap-y-1 md:grid-cols-3">
            {careerTypes.map((ct) => (
              <label key={ct.id} className="type-body flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  name="career_types"
                  value={ct.id}
                  checked={checked.has(ct.id)}
                  onChange={(e) =>
                    setChecked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(ct.id);
                      else next.delete(ct.id);
                      return next;
                    })
                  }
                  className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand"
                />
                <span>{ct.title}</span>
              </label>
            ))}
          </div>
          {errors.career_types ? (
            <p id={careerTypesErrorId} className="vcc-field__error m-0">
              <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
              <span>{errors.career_types}</span>
            </p>
          ) : null}
        </fieldset>
      </fieldset>

      <div className="flex flex-col gap-3">
        <div>
          <SubmitButton pending={pending} pendingLabel="Saving">
            Save changes
          </SubmitButton>
        </div>
        {state.message ? (
          <Notice ref={messageRef} tone={state.status === "success" ? "success" : "error"}>
            {state.message}
          </Notice>
        ) : null}
      </div>
    </form>
  );
}
