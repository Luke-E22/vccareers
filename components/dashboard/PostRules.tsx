import Link from "next/link";

/**
 * The posting rule the composer shows (SPEC 10.3: employer terms forbid discriminatory language,
 * MLM and unpaid "internship" ads).
 */
export function PostRules({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`.trim()}>
      <h2 className="type-h4 m-0">What you can post</h2>
      <p className="type-body m-0 text-ink-muted">
        Openings, company news and events for people in Ventura County. Posts may not include discriminatory language,
        multi-level marketing, or ads for unpaid &ldquo;internships.&rdquo; Posts go live right away, and readers can report
        a post that breaks the rules.{" "}
        <Link href="/employer-terms" className="text-link underline">
          Read the employer terms
        </Link>
        .
      </p>
    </div>
  );
}
