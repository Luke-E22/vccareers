import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Tag } from "@/components/ui/Tag";
import type { ResultsMoreCareer } from "./model";

/** What a pay or training figure shows when none is published (never a made-up number). */
const NOT_PUBLISHED = "not published";

/**
 * "3 more to explore" as a compact list (audit Q8): each row is one link to the career page with the
 * name, median pay and training time. On a phone, three short rows instead of three tall cards keep
 * the employers, public jobs and Share close to the top three.
 */
export function MoreCareers({ items }: { items: readonly ResultsMoreCareer[] }) {
  return (
    <ul className="results-more flex max-w-measure flex-col border-t border-line" aria-label="More career types">
      {items.map((item) => (
        <li key={item.slug} className="results-more__item border-b border-line">
          <Link
            href={item.href}
            className="group flex min-h-11 items-center justify-between gap-4 py-4 focus-visible:rounded-md"
          >
            <div className="flex min-w-0 flex-col gap-1">
              {/* h3: the rows sit under the band's h2 "3 more to explore". */}
              <h3 className="results-more__title type-h3 text-ink group-hover:underline">{item.title}</h3>
              <p className="results-more__meta type-body-sm flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-muted">
                <span>Median pay {item.pay ?? NOT_PUBLISHED}</span>
                <span aria-hidden="true">·</span>
                <span>Training {item.training ?? NOT_PUBLISHED}</span>
                {item.moreSchool ? <Tag variant="muted">With more school</Tag> : null}
              </p>
            </div>
            <ArrowRight className="shrink-0 text-brand-deep" size={20} strokeWidth={2.5} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
