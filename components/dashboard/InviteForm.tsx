"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Field } from "@/components/ui/Field";
import { submittedString, type FormState } from "@/app/dashboard/_lib/form-state";
import { Notice } from "./Notice";
import { SubmitButton } from "./SubmitButton";

export interface InviteFormProps {
  action: (state: FormState<"email">, formData: FormData) => Promise<FormState<"email">>;
}

/** Team: the owner invites an editor by email. */
export function InviteForm({ action }: InviteFormProps) {
  const [state, formAction] = useActionState(action, { status: "idle", message: null, fieldErrors: {} } as FormState<"email">);
  const [email, setEmail] = useState(() => submittedString(state.values, "email", ""));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "success") setEmail("");
    if (state.message) ref.current?.focus();
  }, [state]);

  return (
    <form action={formAction} noValidate className="flex max-w-measure flex-col gap-4">
      {state.message ? (
        <Notice ref={ref} tone={state.status === "success" ? "success" : "error"}>
          {state.message}
        </Notice>
      ) : null}
      <div className="flex flex-col gap-3 md:flex-row md:items-start">
        <Field
          type="email"
          label="Editor's email"
          name="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          help="Editors can update the listing and write posts. Billing and the team stay with you."
          error={state.fieldErrors.email}
          className="flex-1"
        />
        <SubmitButton pendingLabel="Sending" className="md:mt-7">
          Send invitation
        </SubmitButton>
      </div>
    </form>
  );
}
