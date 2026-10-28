"use client";

import { useFormStatus } from "react-dom";
import { buttonClasses, type ButtonVariant } from "@/components/ui/Button";

/**
 * The submit button inside a row action form (Hide, Restore, Approve...). Small (36px drawn, 44px
 * hit area), blocks a double submit while its Server Action runs. With `context`, the accessible
 * name is "Hide: Spring hiring fair", so every row's button has a unique name that starts with
 * the visible label (WCAG 2.5.3).
 */
export function ActionButton({
  label,
  context,
  variant = "secondary",
  disabled = false,
  describedBy,
}: {
  label: string;
  context?: string;
  variant?: ButtonVariant;
  disabled?: boolean;
  describedBy?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      aria-label={context && !pending ? `${label}: ${context}` : undefined}
      aria-describedby={describedBy}
      className={buttonClasses({ variant, className: "whitespace-nowrap" })}
    >
      {pending ? "Saving..." : label}
    </button>
  );
}
