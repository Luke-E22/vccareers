import { forwardRef, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

export type NoticeTone = "success" | "error" | "info";

const toneClass: Record<NoticeTone, string> = {
  success: "bg-success-tint",
  error: "bg-danger-tint",
  info: "bg-brand-tint",
};

const iconClass: Record<NoticeTone, string> = {
  success: "text-success",
  error: "text-danger",
  info: "text-brand-deep",
};

const icons = { success: CircleCheck, error: CircleAlert, info: Info } as const;

export interface NoticeProps {
  tone: NoticeTone;
  children: ReactNode;
  /** Errors are announced (role alert); success and info are polite status updates. */
  live?: boolean;
  className?: string;
  id?: string;
}

/**
 * A one-line form or page message: what happened and what to do next (brand README "Forms":
 * errors in danger with the icon, success in success-tint). Not a Callout: Callouts are asides,
 * never errors. The icon is decorative; the words carry the meaning.
 */
export const Notice = forwardRef<HTMLDivElement, NoticeProps>(function Notice({ tone, children, live = true, className = "", id }, ref) {
  const Icon = icons[tone];
  const role = !live ? undefined : tone === "error" ? "alert" : "status";
  return (
    <div
      ref={ref}
      id={id}
      role={role}
      tabIndex={-1}
      className={`flex items-start gap-3 rounded-lg p-4 text-ink focus-visible:rounded-lg ${toneClass[tone]} ${className}`.trim()}
    >
      <Icon aria-hidden="true" size={20} strokeWidth={2.5} className={`mt-0.5 size-5 shrink-0 ${iconClass[tone]}`} />
      <div className="type-body min-w-0">{children}</div>
    </div>
  );
});
