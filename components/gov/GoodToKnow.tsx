import { Info } from "lucide-react";
import { Callout } from "@/components/ui/Callout";
import { GOV_COPY } from "./format";

/**
 * The class's caveats in plain words (GovJobClass.notes, written by lib/data/gov), as a list. The
 * pay-withheld sentence is already in the pay block, so it is not repeated. Renders nothing when empty.
 */
export function GoodToKnow({ notes, headingId }: { notes: readonly string[]; headingId: string }) {
  const lines = [...new Set(notes.filter((n) => n.trim() !== "" && n !== GOV_COPY.payWithheld))];
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="flex max-w-measure flex-col gap-3" data-testid="good-to-know">
      <h2 id={headingId} className="type-h4 text-ink">
        Good to know
      </h2>
      <ul className="type-body flex list-disc flex-col gap-2 pl-5 text-ink">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

/** The "How to read these pages" note: where pay comes from, full-time equivalents, inferred ladders. */
export function HowToRead({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  return (
    <Callout
      variant="brand"
      icon={Info}
      headingLevel={headingLevel}
      title="How to read these pages"
      body="Pay comes from each agency's own pay schedule, linked with its date. A full-time equivalent is an hourly rate times a full-time year. Ladders are our best guess from job titles and pay until agencies send their job descriptions."
      className="max-w-measure"
    />
  );
}
