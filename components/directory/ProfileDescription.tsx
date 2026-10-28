import Markdown, { type Components } from "react-markdown";

/**
 * The only elements a member description renders (SPEC 7: description is markdown, no HTML).
 * Headings, images, code, tables, quotes and raw HTML are unwrapped to their text or dropped.
 */
export const PROFILE_MARKDOWN_ELEMENTS = ["p", "ul", "ol", "li", "strong", "em", "a"] as const;

const components: Components = {
  // Employer-written links: nofollow (the listing is a paid membership), underlined `link` ink.
  a: ({ href, children }) => (
    <a href={href} rel="nofollow" className="text-link underline underline-offset-2 hover:no-underline">
      {children}
    </a>
  ),
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-2 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-2 pl-6">{children}</ol>,
};

/**
 * A member's description, from markdown, at `measure`. react-markdown builds React elements (no
 * dangerouslySetInnerHTML), skips raw HTML, and its default URL transform drops javascript: and
 * other unsafe link targets.
 */
export function ProfileDescription({ markdown, className = "" }: { markdown: string; className?: string }) {
  return (
    <div className={`type-body flex max-w-measure flex-col gap-4 text-ink ${className}`.trim()}>
      <Markdown allowedElements={[...PROFILE_MARKDOWN_ELEMENTS]} unwrapDisallowed skipHtml components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
