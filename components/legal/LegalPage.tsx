import type { ReactNode } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { formatLegalDate } from "./entity";

/** One numbered part of a legal page: its anchor id, its heading and its text. */
export interface LegalSection {
  /** Anchor id (a slug). The table of contents links to `#id`. */
  id: string;
  /** Heading text, sentence case. Also the table of contents entry. */
  title: string;
  body: ReactNode;
}

export interface LegalPageProps {
  /** The h1. May hold the page's one `.vcc-highlight` phrase. */
  title: ReactNode;
  /** One body-lg sentence under the h1. */
  intro: ReactNode;
  /** ISO date (YYYY-MM-DD) for the "Last updated" line. */
  lastUpdated: string;
  sections: readonly LegalSection[];
}

const TITLE_ID = "legal-title";
const TOC_ID = "legal-toc-title";

/**
 * The layout every legal page shares (/privacy, /terms, /employer-terms): a header band with the
 * eyebrow, h1, intro and "Last updated" line, then the text with a table of contents. The table of
 * contents is plain anchor links (no JavaScript), sticky beside the text from 768px and above it
 * on phones. Server Component.
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */
export function LegalPage({ title, intro, lastUpdated, sections }: LegalPageProps) {
  return (
    <>
      <Band tone="warm" aria-labelledby={TITLE_ID}>
        <SectionHeader as="h1" id={TITLE_ID} eyebrow="Legal" title={title} intro={intro} flush />
        <p className="type-body-sm mt-6 text-ink-muted">
          Last updated <time dateTime={lastUpdated}>{formatLegalDate(lastUpdated)}</time>
        </p>
      </Band>

      <Band tone="surface" as="div">
        <div className="grid gap-10 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-12 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] lg:gap-16">
          <nav
            aria-labelledby={TOC_ID}
            className="flex flex-col gap-3 md:sticky md:top-6 md:max-h-[calc(100dvh-3rem)] md:self-start md:overflow-y-auto"
          >
            <h2 id={TOC_ID} className="type-h4 m-0 text-ink">
              On this page
            </h2>
            <ol className="m-0 flex list-none flex-col p-0">
              {sections.map((section, i) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="type-body-sm flex min-h-11 items-center gap-2 py-1 text-link"
                  >
                    <span aria-hidden="true" className="w-6 shrink-0 text-ink-muted">
                      {i + 1}.
                    </span>
                    <span className="underline underline-offset-2">{section.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="flex min-w-0 max-w-measure flex-col gap-12">
            {sections.map((section) => (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="flex scroll-mt-6 flex-col gap-4">
                <h2 id={`${section.id}-title`} className="type-h2 m-0 text-ink">
                  {section.title}
                </h2>
                <div className="flex flex-col gap-4">{section.body}</div>
              </section>
            ))}
          </div>
        </div>
      </Band>
    </>
  );
}
