"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { buttonClasses, type ButtonVariant } from "@/components/ui/Button";

export interface SubmitButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  /** Sent with the form when this button submits it (e.g. intent=publish). */
  name?: string;
  value?: string;
  disabled?: boolean;
  /** Id of the text that explains why the button is disabled. */
  describedBy?: string;
  /** Label while the form is submitting. */
  pendingLabel?: string;
  /**
   * The form's pending state when it dispatches its action by hand (useActionState's isPending):
   * useFormStatus does not see a manual dispatch. Omit to read useFormStatus.
   */
  pending?: boolean;
  /** With `pending`: the value of `name` that was submitted, so only that button shows its label. */
  pendingValue?: string | null;
  className?: string;
}

/**
 * A submit Button that shows a pending label and blocks double submits while its form's Server
 * Action runs. Styled with buttonClasses so it matches the Button component.
 */
export function SubmitButton({
  children,
  variant = "primary",
  name,
  value,
  disabled = false,
  describedBy,
  pendingLabel,
  pending: pendingProp,
  pendingValue,
  className,
}: SubmitButtonProps) {
  const status = useFormStatus();
  const manual = pendingProp !== undefined;
  const pending = manual ? pendingProp : status.pending;
  const submitted = manual ? pendingValue : status.data?.get(name ?? "");
  const mine = pending && (!name || submitted === value);
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={disabled || pending}
      aria-describedby={describedBy}
      className={buttonClasses({ variant, className })}
    >
      {mine && pendingLabel ? pendingLabel : children}
    </button>
  );
}
