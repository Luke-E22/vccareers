import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Small building blocks for the legal pages' running text, so every section reads the same:
 * body text at measure, bulleted lists, sub-headings and underlined links. Type utilities and
 * token colors only.
 */

export function P({ children }: { children: ReactNode }) {
  return <p className="type-body m-0 text-ink">{children}</p>;
}

export function Ul({ children }: { children: ReactNode }) {
  return <ul className="type-body m-0 flex list-disc flex-col gap-2 pl-6 text-ink marker:text-ink-muted">{children}</ul>;
}

export function Li({ children }: { children: ReactNode }) {
  return <li className="pl-1">{children}</li>;
}

/** A sub-heading inside a section (h3, drawn at the h4 size). */
export function H3({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h3 id={id} className="type-h4 m-0 mt-2 text-ink">
      {children}
    </h3>
  );
}

/** An inline link to a page on this site or another site. */
export function A({ href, children }: { href: string; children: ReactNode }) {
  if (/^(https?:)?\/\//i.test(href) || href.startsWith("mailto:")) {
    return (
      <a href={href} className="vcc-link">
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className="vcc-link">
      {children}
    </Link>
  );
}

/** A term and what it means, for lists of cookies, records or rules. */
export interface DefinitionItem {
  term: ReactNode;
  details: ReactNode;
}

export function Definitions({ items }: { items: readonly DefinitionItem[] }) {
  return (
    <dl className="m-0 flex flex-col gap-4">
      {items.map((item, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg border-thin border-line bg-surface-raised p-4">
          <dt className="type-label text-ink">{item.term}</dt>
          <dd className="type-body m-0 text-ink-muted">{item.details}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A name in code type, such as a cookie name. */
export function Code({ children }: { children: ReactNode }) {
  return <code className="rounded-sm bg-brand-tint px-1 text-ink">{children}</code>;
}
