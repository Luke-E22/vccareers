import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

export type AuthMessageTone = "error" | "success" | "info";

const tones = {
  error: { ground: "bg-danger-tint", icon: CircleAlert, iconColor: "text-danger" },
  success: { ground: "bg-success-tint", icon: CircleCheck, iconColor: "text-success" },
  info: { ground: "bg-brand-tint", icon: Info, iconColor: "text-brand-deep" },
} as const;

export type AuthMessageProps = {
  tone: AuthMessageTone;
  title: string;
  children?: ReactNode;
  /** `alert` for errors the page arrives with, `status` for confirmations. Omit for static notes. */
  role?: "alert" | "status";
  id?: string;
  className?: string;
};

/**
 * A status line for the sign-in flow (expired link, signed out, signed in without a listing).
 * Callout is not used here: brand rules keep Callouts away from errors and forms. Ink on each
 * tint meets AA; the icon carries the status color and the title always says it in words.
 */
export function AuthMessage({ tone, title, children, role, id, className = "" }: AuthMessageProps) {
  const { ground, icon: Icon, iconColor } = tones[tone];
  return (
    <div id={id} role={role} className={`flex gap-3 rounded-lg p-4 text-ink md:p-5 ${ground} ${className}`.trim()}>
      <Icon aria-hidden="true" size={24} className={`mt-0.5 shrink-0 ${iconColor}`} />
      <div className="flex flex-col gap-1">
        <p className="type-label m-0 text-ink">{title}</p>
        {children ? <div className="type-body-sm text-ink">{children}</div> : null}
      </div>
    </div>
  );
}
