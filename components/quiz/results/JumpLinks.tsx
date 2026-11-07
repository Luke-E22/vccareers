import type { JumpLink } from "./copy";

/**
 * The jump links under the results sentence (audit Q8): "Employers hiring · Public jobs · Share or
 * print", so a phone reader reaches the employers and Share without scrolling past every card. Plain
 * in-page anchors, each a 44px target; hidden in print.
 */
export function JumpLinks({ links }: { links: readonly JumpLink[] }) {
  if (links.length === 0) return null;
  return (
    <nav aria-label="On this page" data-print="hide">
      <ul className="type-body flex flex-wrap items-center gap-x-2">
        {links.map((link, i) => (
          <li key={link.href} className="flex items-center gap-x-2">
            {i > 0 ? (
              <span aria-hidden="true" className="text-ink-muted">
                ·
              </span>
            ) : null}
            <a href={link.href} className="vcc-link inline-flex min-h-11 min-w-11 items-center">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
