import type { ReactNode, ThHTMLAttributes, TdHTMLAttributes } from "react";

/**
 * A plain data table for admin pages. Wide tables scroll sideways inside their own focusable region
 * (keyboard users scroll it with the arrow keys), never the page. The caption names the table.
 */
export function AdminTable({ caption, id, children, captionHidden = false }: { caption: string; id?: string; children: ReactNode; captionHidden?: boolean }) {
  return (
    <div role="region" aria-labelledby={id ? `${id}-caption` : undefined} aria-label={id ? undefined : caption} tabIndex={0} className="relative max-w-full overflow-x-auto rounded-lg border border-line focus-visible:rounded-lg">
      <table id={id} className="type-body-sm w-full border-collapse text-left">
        <caption id={id ? `${id}-caption` : undefined} className={captionHidden ? "sr-only" : "type-label px-4 pt-4 text-left text-ink"}>
          {caption}
        </caption>
        {children}
      </table>
    </div>
  );
}

export function Th({ children, className = "", ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { children?: ReactNode }) {
  return (
    <th scope="col" {...rest} className={`type-label whitespace-nowrap border-b border-line bg-surface-warm px-4 py-3 align-bottom text-ink ${className}`.trim()}>
      {children}
    </th>
  );
}

/** A row header cell (the row's name), for screen readers moving across a row. */
export function RowHeader({ children, className = "", ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { children?: ReactNode }) {
  return (
    <th scope="row" {...rest} className={`border-b border-line px-4 py-3 align-top font-normal ${className}`.trim()}>
      {children}
    </th>
  );
}

export function Td({ children, className = "", ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { children?: ReactNode }) {
  return (
    <td {...rest} className={`border-b border-line px-4 py-3 align-top ${className}`.trim()}>
      {children}
    </td>
  );
}

/** The em-dash-free empty cell: a muted "None". */
export function Empty({ children = "None" }: { children?: ReactNode }) {
  return <span className="text-ink-muted">{children}</span>;
}
