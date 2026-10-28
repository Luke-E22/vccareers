"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Notice } from "@/components/dashboard/Notice";
import { SubmitButton } from "@/components/dashboard/SubmitButton";
import type { ButtonVariant } from "@/components/ui/Button";
import { idleAdminState, type AdminFormState } from "@/lib/admin/form-state";

export type AdminAction = (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;

export interface AdminFormProps {
  action: AdminAction;
  /** The fields (and hidden inputs). Server-rendered children are fine. */
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  variant?: ButtonVariant;
  /** Accessible name, needed when a page has several forms with the same button. */
  label?: string;
  /** Move focus to the result message (whole-page forms). Row forms keep focus on the button. */
  focusMessage?: boolean;
  /** `inline` puts the button beside the fields (row actions); `stack` under them. */
  layout?: "stack" | "inline";
  className?: string;
}

/**
 * A Server Action form for admin pages. It dispatches by hand so React does not reset the fields
 * after a save (an error keeps what was typed), and still works without JavaScript through the
 * form's action. The result shows under the button: errors in danger with the icon (role alert),
 * success as a polite status.
 */
export function AdminForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving",
  variant = "primary",
  label,
  focusMessage = true,
  layout = "stack",
  className = "",
}: AdminFormProps) {
  const [state, formAction, pending] = useActionState(action, idleAdminState());
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusMessage && state.message) messageRef.current?.focus();
  }, [state, focusMessage]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter instanceof HTMLButtonElement && submitter.name) data.append(submitter.name, submitter.value);
    startTransition(() => formAction(data));
  }

  return (
    <form action={formAction} onSubmit={onSubmit} aria-label={label} noValidate className={`flex flex-col gap-3 ${className}`.trim()}>
      <div className={layout === "inline" ? "flex flex-wrap items-end gap-3" : "flex flex-col gap-4"}>
        {children}
        <div>
          <SubmitButton pending={pending} pendingLabel={pendingLabel} variant={variant}>
            {submitLabel}
          </SubmitButton>
        </div>
      </div>
      {state.message ? (
        <Notice ref={messageRef} tone={state.status === "success" ? "success" : "error"}>
          {state.message}
        </Notice>
      ) : null}
    </form>
  );
}
