import Link from "next/link";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { DIRECTORY_PATH } from "@/lib/data/directory";
import type { HiringFor } from "@/lib/data/types";

/**
 * A career type as a Tag that links to its career type page. Tags are read-only spans in
 * components/ui, but patterns.md asks for linked `Hiring for` Tags here, so this link wears the
 * brand Tag classes: drawn at 32px with an invisible ::before that grows the target to 44px, a pill
 * focus ring, and an underline on hover (hover never changes size).
 */
const TAG_LINK =
  "vcc-tag vcc-tag--brand relative min-w-11 justify-center before:absolute before:inset-x-0 before:-inset-y-1.5 " +
  "max-w-full whitespace-normal py-1 hover:underline focus-visible:rounded-pill";

export function careerTypeHref(slug: string): string {
  return `/quiz/careers/${slug}`;
}

/**
 * The profile's `Hiring for` band: the career types the employer hires for (employer_career_types),
 * each a Tag linking to /quiz/careers/<slug>, with the employer's note when there is one. Holds
 * the page's one `.vcc-highlight` phrase.
 */
export function ProfileHiringFor({ employerName, hiringFor }: { employerName: string; hiringFor: HiringFor[] }) {
  const withNotes = hiringFor.some((h) => h.note?.trim());
  return (
    <Band tone="surface" aria-labelledby="hiring-heading">
      <SectionHeader
        as="h2"
        id="hiring-heading"
        title={<span className="vcc-highlight">Hiring for</span>}
        intro={
          hiringFor.length > 0
            ? "Career types they hire for in Ventura County. Open one to see the pay, the training and how to get there."
            : undefined
        }
      />
      {hiringFor.length === 0 ? (
        <p className="type-body-lg max-w-measure text-ink-muted">
          No career types are listed for {employerName} yet.{" "}
          <Link href={DIRECTORY_PATH} className="text-link underline underline-offset-2 hover:no-underline">
            Browse the directory
          </Link>{" "}
          to see who hires for the careers you want.
        </p>
      ) : (
        <ul
          aria-label={`Career types ${employerName} hires for`}
          className={withNotes ? "flex max-w-measure flex-col gap-4" : "flex flex-wrap gap-3"}
        >
          {hiringFor.map((h) => (
            <li key={h.slug} className={withNotes ? "flex flex-col items-start gap-1" : "flex"}>
              <Link href={careerTypeHref(h.slug)} className={TAG_LINK}>
                {h.title}
              </Link>
              {h.note?.trim() ? <span className="type-body-sm text-ink-muted">{h.note.trim()}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </Band>
  );
}
