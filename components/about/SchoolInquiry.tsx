"use client";

import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, CircleAlert, CircleCheck } from "lucide-react";
import { submitSchoolInquiry } from "@/app/about/schools/actions";
import { Callout } from "@/components/ui/Callout";
import { Field } from "@/components/ui/Field";
import { buttonClasses } from "@/components/ui/Button";
import { track } from "@/lib/analytics";
import {
  SCHOOL_INQUIRY_COPY as COPY,
  SCHOOL_INQUIRY_EMPTY,
  SCHOOL_INQUIRY_FIELDS,
  SCHOOL_INQUIRY_HONEYPOT,
  SCHOOL_INQUIRY_IDLE,
  SCHOOL_INQUIRY_MAX,
  type SchoolInquiryField,
  type SchoolInquiryState,
  type SchoolInquiryValues,
} from "./school-inquiry-shared";

export interface SchoolInquiryProps {
  /** Shown beside the toggle Button: the `Read the County proposal` Button or the caption that replaces it. */
  secondary?: ReactNode;
  className?: string;
}

/**
 * "Bring VC Careers to your school" (SPEC 12; brand patterns.md "About" 3 and "Forms and
 * newsletter"): a primary Button that opens a short form on the page (aria-expanded), Fields for
 * name, school or organization, role, email and message, a honeypot, and the Server Action in
 * app/about/schools/actions.ts. Field errors show under each field (danger text with the icon,
 * aria-describedby) and focus moves to the first one; success replaces the form with a success
 * Callout (role="status"), which takes focus. Values live in this component's state only and never
 * reach analytics: `school_inquiry` carries no properties.
 *
 * Without JavaScript the toggle cannot open the panel, so app/globals.css (@media (scripting: none))
 * hides the toggle and shows the panel: the form then posts to the Server Action as a plain form.
 */
export function SchoolInquiry({ secondary, className = "" }: SchoolInquiryProps) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<SchoolInquiryState, FormData>(submitSchoolInquiry, SCHOOL_INQUIRY_IDLE);
  // Controlled, because React resets uncontrolled fields after a form action, which would wipe what
  // the visitor typed when the server asks for a fix.
  const [values, setValues] = useState<SchoolInquiryValues>(SCHOOL_INQUIRY_EMPTY);
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const titleId = `${baseId}-title`;
  const fieldId = (field: SchoolInquiryField) => `${baseId}-${field}`;
  const successRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  const tracked = useRef(false);

  // Opening moves focus to the first field, so keyboard and screen reader users land in the form.
  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    if (state.status === "success") successRef.current?.focus();
    else document.getElementById(`${baseId}-name`)?.focus();
  }, [open, baseId, state.status]);

  // After a reply: success takes focus; errors send focus to the first field that needs a fix.
  useEffect(() => {
    if (state.status === "success") {
      successRef.current?.focus();
      if (!tracked.current) {
        tracked.current = true;
        track("school_inquiry", {});
      }
      return;
    }
    if (state.status === "error") {
      const first = SCHOOL_INQUIRY_FIELDS.find((field) => state.fieldErrors[field]);
      if (first) document.getElementById(`${baseId}-${first}`)?.focus();
    }
  }, [state, baseId]);

  const error = (field: SchoolInquiryField) => (state.status === "error" ? state.fieldErrors[field] : undefined);
  const bind = (field: SchoolInquiryField) => ({
    id: fieldId(field),
    name: field,
    value: values[field],
    maxLength: SCHOOL_INQUIRY_MAX[field],
    error: error(field),
    onChange: (event: { target: { value: string } }) => setValues((v) => ({ ...v, [field]: event.target.value })),
  });

  return (
    <div className={`flex flex-col gap-6 ${className}`.trim()}>
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            focusOnOpen.current = !open;
            setOpen(!open);
          }}
          data-nojs-hide=""
          className={buttonClasses({ variant: "primary" })}
        >
          {COPY.button}
          <ChevronDown
            aria-hidden="true"
            size={20}
            className={`size-5 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`.trim()}
          />
        </button>
        {secondary}
      </div>

      <div
        id={panelId}
        hidden={!open}
        data-nojs-show=""
        className="max-w-measure rounded-lg border-thin border-line bg-surface-raised p-5 md:p-8"
        data-testid="school-inquiry-panel"
      >
        {state.status === "success" ? (
          <Callout
            ref={successRef}
            tabIndex={-1}
            role="status"
            icon={CircleCheck}
            className="bg-success-tint"
            headingLevel={2}
            title={state.preview ? COPY.previewTitle : COPY.successTitle}
            body={state.preview ? COPY.previewBody : COPY.successBody}
          />
        ) : (
          <form action={formAction} aria-labelledby={titleId} className="flex flex-col gap-5" noValidate>
            <div className="flex flex-col gap-2">
              <h2 id={titleId} className="type-h3 text-ink">
                {COPY.formTitle}
              </h2>
              <p className="type-body text-ink-muted">{COPY.formIntro}</p>
            </div>
            {/* Honeypot: off screen, out of the tab order and hidden from assistive tech. */}
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <label>
                Leave this empty
                <input type="text" name={SCHOOL_INQUIRY_HONEYPOT} tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Your name" required autoComplete="name" {...bind("name")} />
              <Field label="School or organization" required autoComplete="organization" {...bind("organization")} />
              <Field
                label="Your role"
                autoComplete="organization-title"
                help="For example counselor, teacher, principal or district staff."
                {...bind("role")}
              />
              <Field label="Email" type="email" required autoComplete="email" inputMode="email" {...bind("email")} />
            </div>
            <Field
              as="textarea"
              label="Message"
              required
              rows={5}
              help="Which campus, how many students, and what would help."
              {...bind("message")}
            />
            {state.status === "error" && state.formError ? (
              <p role="alert" className="vcc-field__error m-0">
                <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
                <span>{state.formError}</span>
              </p>
            ) : null}
            <div>
              <button type="submit" disabled={pending} className={buttonClasses({ variant: "primary" })}>
                {pending ? COPY.pending : COPY.submit}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
