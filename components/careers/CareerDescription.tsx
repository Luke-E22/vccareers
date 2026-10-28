import Markdown, { type Components } from "react-markdown";

/** The only elements a career type description may render (SPEC 13, the career type page). */
export const DESCRIPTION_ELEMENTS = ["p", "ul", "ol", "li", "strong", "em", "a"] as const;

const components: Components = {
  p: ({ children }) => <p className="type-body text-ink">{children}</p>,
  ul: ({ children }) => <ul className="type-body flex list-disc flex-col gap-1 pl-6 text-ink">{children}</ul>,
  ol: ({ children }) => <ol className="type-body flex list-decimal flex-col gap-1 pl-6 text-ink">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} className="vcc-link">
      {children}
    </a>
  ),
};

/**
 * A career type description: Markdown limited to paragraphs, lists, bold, italics and links.
 * Anything else (headings, images, raw HTML, code) is unwrapped to its text or dropped.
 */
export function CareerDescription({ markdown }: { markdown: string }) {
  return (
    <div className="flex max-w-measure flex-col gap-4">
      <Markdown allowedElements={[...DESCRIPTION_ELEMENTS]} unwrapDisallowed skipHtml components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
