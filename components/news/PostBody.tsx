import Markdown, { type Components } from "react-markdown";

/**
 * The markdown a post body may use (SPEC 10.3: paragraphs, lists, links, bold, italic). Anything
 * else is unwrapped to its text; raw HTML is dropped; react-markdown's default URL transform drops
 * javascript: and other unsafe links.
 */
export const POST_BODY_ELEMENTS = ["p", "ul", "ol", "li", "a", "strong", "em"] as const;

const components: Components = {
  p: ({ children }) => <p>{children}</p>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-1 pl-6">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-1 pl-6">{children}</ol>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  // Employer-written links: not endorsed, so nofollow and ugc (SPEC 13.1).
  a: ({ href, children }) => (
    <a href={href} rel="nofollow ugc" className="text-link underline underline-offset-2">
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
};

/** A post body, in `body` type at `measure`, in the employer's words as written. */
export function PostBody({ markdown, className }: { markdown: string; className?: string }) {
  return (
    <div className={["flex max-w-measure flex-col gap-4 type-body text-ink", className].filter(Boolean).join(" ")}>
      <Markdown allowedElements={[...POST_BODY_ELEMENTS]} unwrapDisallowed skipHtml components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
