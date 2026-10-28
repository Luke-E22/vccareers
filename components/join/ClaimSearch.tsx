import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import type { EmployerCardData } from "@/lib/data/types";
import { claimHref } from "./join-model";

export interface ClaimSearchProps {
  /** The current query ("" before a search). */
  query: string;
  /** Basic listings that match the query (empty before a search). */
  results: readonly EmployerCardData[];
  /** How many claimed member listings also matched, so an empty result can say why. */
  memberMatches: number;
  /** The listing already chosen through ?employer=, so its row reads as chosen. */
  selectedSlug: string | null;
}

function statusLine(query: string, count: number): string {
  if (!query) return "";
  if (count === 0) return `No basic listings match "${query}".`;
  return `${count} basic ${count === 1 ? "listing matches" : "listings match"} "${query}".`;
}

/**
 * "Already listed? Claim your listing" (brand patterns.md "Join", SPEC 10.2): a GET search over the
 * directory that lists matching basic listings, each with "Claim and join", which comes back to
 * Join with the listing preselected so the tier buttons carry it into checkout.
 */
export function ClaimSearch({ query, results, memberMatches, selectedSlug }: ClaimSearchProps) {
  return (
    <div className="flex flex-col gap-6">
      <SearchInput
        label="Search for your listing"
        labelVisible
        placeholder="Your organization's name or city, like Haas or Oxnard"
        action="/join#claim"
        defaultValue={query}
        submitLabel="Find listing"
        resultsStatus={statusLine(query, results.length)}
        className="max-w-measure"
      />

      {query && results.length === 0 ? (
        <p className="type-body max-w-measure text-ink-muted">
          {memberMatches > 0
            ? "Every listing that matched is already claimed by a member. If you work there, ask your team's owner to invite you from their dashboard."
            : "Check the spelling or try a shorter name. Not listed yet? Pick a tier above to join as a new employer."}
        </p>
      ) : null}

      {results.length > 0 ? (
        <ul className="flex flex-col gap-3" aria-label="Basic listings you can claim">
          {results.map((employer) => {
            const chosen = employer.slug === selectedSlug;
            const meta = [employer.city, employer.industry].filter(Boolean).join(" · ");
            return (
              <li
                key={employer.slug}
                className={`flex flex-col gap-4 rounded-lg border-bold bg-surface-raised p-5 sm:flex-row sm:items-center sm:justify-between ${
                  chosen ? "border-line-strong" : "border-line"
                }`}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="type-h4 text-ink">{employer.name}</p>
                  {meta ? (
                    <p className="type-body-sm flex items-center gap-1 text-ink-muted">
                      <MapPin aria-hidden="true" size={16} className="shrink-0" />
                      <span>{meta}</span>
                    </p>
                  ) : null}
                  <p className="type-body-sm text-ink-muted">Basic listing</p>
                </div>
                {chosen ? (
                  <p className="type-label shrink-0 text-ink">Chosen. Pick a tier above.</p>
                ) : (
                  // aria-label starts with the visible words (WCAG 2.5.3) and names the listing, so a list of
                  // these links reads apart.
                  <Button
                    href={claimHref(employer.slug)}
                    variant="secondary"
                    className="shrink-0"
                    aria-label={`Claim and join: ${employer.name}`}
                  >
                    Claim and join
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
