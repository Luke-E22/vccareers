import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, ArrowUpRight, Download } from "lucide-react";

export type ResourceRowVariant = "default" | "accent" | "highlight";

export type ResourceRowProps = {
  /** Where the row goes. The whole row is one link. */
  href: string;
  /**
   * A 24px Lucide icon matching the type: GraduationCap (financial aid), Briefcase (job centers),
   * BookOpen (downloads), Calendar (events), Users (mentoring).
   */
  icon: LucideIcon;
  /** Icon tile: `default` brand-tint, `accent`, `highlight`. Rotate by type, never to mean "featured". */
  variant?: ResourceRowVariant;
  /** Under 70 characters. */
  title: ReactNode;
  /** One line: `provider · type`, plus the city when the resource is in person. */
  meta: ReactNode;
  /** The one action verb: Apply, Visit, Download, Register. */
  action: string;
  /**
   * `link` (default) shows arrow-up-right for external URLs and arrow-right for pages on this site.
   * `file` shows the download icon; PDFs open in a new tab, other same-site files download.
   */
  kind?: "link" | "file";
  /** Heading level for the title. Defaults to h4 (rows sit under h3 headings by type). */
  titleAs?: "h3" | "h4" | "h5";
  className?: string;
};

const iconClass: Record<ResourceRowVariant, string> = {
  default: "vcc-resource__icon",
  accent: "vcc-resource__icon vcc-resource__icon--accent",
  highlight: "vcc-resource__icon vcc-resource__icon--highlight",
};

function isExternal(href: string) {
  return /^(https?:)?\/\//i.test(href);
}

function isPdf(href: string) {
  return /\.pdf(?:[?#].*)?$/i.test(href);
}

/**
 * One resource as a horizontal link row (`.vcc-resource`): an icon tile, a title, the provider and type on one
 * line, and exactly one action. External links open in the same tab; PDFs open in a new one.
 */
export function ResourceRow({
  href,
  icon: Icon,
  variant = "default",
  title,
  meta,
  action,
  kind = "link",
  titleAs: Title = "h4",
  className = "",
}: ResourceRowProps) {
  const external = isExternal(href);
  const pdf = kind === "file" && isPdf(href);
  const ActionIcon = kind === "file" ? Download : external ? ArrowUpRight : ArrowRight;

  /*
   * `.vcc-root :focus-visible` resets the radius to radius-md; keep the row's radius-lg under the ring.
   * Under 480px the action drops below the text so the title keeps its width.
   */
  const rowClass = `vcc-resource focus-visible:rounded-lg max-xs:grid-cols-[52px_1fr] max-xs:items-start ${className}`.trim();

  const content = (
    <>
      <span className={iconClass[variant]}>
        <Icon aria-hidden="true" size={24} />
      </span>
      <div className="min-w-0">
        <Title className="vcc-resource__title">{title}</Title>
        <p className="vcc-resource__meta">{meta}</p>
      </div>
      <span className="vcc-resource__action max-xs:col-start-2">
        {action}
        <ActionIcon aria-hidden="true" size={18} strokeWidth={2.5} />
        {pdf ? <span className="sr-only"> (PDF, opens in a new tab)</span> : null}
      </span>
    </>
  );

  if (kind === "link" && !external) {
    return (
      <Link href={href} className={rowClass}>
        {content}
      </Link>
    );
  }

  return (
    <a
      href={href}
      className={rowClass}
      target={pdf ? "_blank" : undefined}
      rel={pdf ? "noopener noreferrer" : undefined}
      download={kind === "file" && !pdf && !external ? true : undefined}
    >
      {content}
    </a>
  );
}
