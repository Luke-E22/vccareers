"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/app/dashboard/_lib/form-state";
import { Notice } from "./Notice";
import { SubmitButton } from "./SubmitButton";

export interface DeleteDraftFormProps {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  postId: string;
}

/** Deletes a draft (drafts only; published posts stay up for their period). */
export function DeleteDraftForm({ action, postId }: DeleteDraftFormProps) {
  const [state, formAction] = useActionState(action, { status: "idle", message: null, fieldErrors: {} } as FormState);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.message) ref.current?.focus();
  }, [state]);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      {state.message ? (
        <Notice ref={ref} tone="error">
          {state.message}
        </Notice>
      ) : null}
      <input type="hidden" name="id" value={postId} />
      <div>
        <SubmitButton variant="ghost" pendingLabel="Deleting">
          Delete this draft
        </SubmitButton>
      </div>
    </form>
  );
}
