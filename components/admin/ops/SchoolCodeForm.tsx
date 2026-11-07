"use client";

import { useActionState, useEffect, useRef } from "react";
import { createSchoolCodeAction } from "@/app/admin/schools/actions";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { IDLE_SCHOOL_CODE_FORM, type SchoolCodeFormState } from "./form-state";

/**
 * Create a school code (SPEC 7 school_codes, 10.5). The code becomes the campus link
 * /s/<code>; the counselor's name and email are for us only and never shown publicly. Errors show
 * next to their fields (danger text with the icon, aria-describedby); the message above the form
 * is announced. After a success the form clears for the next code.
 */
export function SchoolCodeForm({ readOnly, readOnlyNote }: { readOnly: boolean; readOnlyNote: string | null }) {
  const [state, formAction, pending] = useActionState<SchoolCodeFormState, FormData>(createSchoolCodeAction, IDLE_SCHOOL_CODE_FORM);
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status !== "idle") messageRef.current?.focus();
  }, [state]);

  const value = (key: keyof SchoolCodeFormState["values"]) => (state.status === "error" ? state.values[key] : undefined);
  const activeChecked = state.status === "error" ? state.values.active === "on" : true;

  return (
    <div className="flex flex-col gap-5">
      {state.message ? (
        <Notice ref={messageRef} tone={state.status === "success" ? "success" : "error"}>
          {state.message}
        </Notice>
      ) : null}
      <form key={state.version} action={formAction} className="grid gap-5 md:grid-cols-2" aria-describedby={readOnly && readOnlyNote ? "school-code-readonly" : undefined}>
        <Field
          label="Code"
          name="code"
          required
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          defaultValue={value("code")}
          error={state.fieldErrors.code}
          help="Lowercase letters, numbers and hyphens, such as oxnard-high. Students use venturacountycareers.com/s/ and the code."
        />
        <Field label="School name" name="schoolName" required maxLength={120} defaultValue={value("schoolName")} error={state.fieldErrors.schoolName} />
        <Field label="District" name="district" maxLength={120} defaultValue={value("district")} error={state.fieldErrors.district} />
        <Field
          label="Counselor's name"
          name="contactName"
          autoComplete="off"
          maxLength={120}
          defaultValue={value("contactName")}
          error={state.fieldErrors.contactName}
          help="For us only. Never shown on the site."
        />
        <Field
          label="Counselor's email"
          name="contactEmail"
          type="email"
          autoComplete="off"
          maxLength={200}
          defaultValue={value("contactEmail")}
          error={state.fieldErrors.contactEmail}
          help="For us only. Never shown on the site."
        />
        <div className="flex items-center md:col-span-2">
          <label className="type-body inline-flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" name="active" defaultChecked={activeChecked} className="size-5 accent-brand" />
            Active now (the campus link works as soon as it is saved)
          </label>
        </div>
        <div className="flex flex-col items-start gap-2 md:col-span-2">
          <button type="submit" disabled={readOnly || pending} aria-describedby={readOnly && readOnlyNote ? "school-code-readonly" : undefined} className={buttonClasses({ variant: "primary" })}>
            {pending ? "Creating..." : "Create code"}
          </button>
          {readOnly && readOnlyNote ? (
            <p id="school-code-readonly" className="type-body-sm m-0 text-ink-muted">
              {readOnlyNote}
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}
