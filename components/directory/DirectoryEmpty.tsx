import { buttonClasses } from "@/components/ui/Button";
import {
  DIRECTORY_EMPTY_STATE,
  clearDirectoryFilters,
  hasDirectoryFilters,
  type DirectoryQuery,
} from "@/lib/data/directory";
import { DirectoryLink } from "./DirectoryLink";

/** No results: say what to do next (brand README "Empty states"), with a way out. */
export function DirectoryEmpty({ query }: { query: DirectoryQuery }) {
  const filtered = hasDirectoryFilters(query);
  return (
    <div className="flex flex-col items-start gap-5 rounded-lg border-thin border-line bg-surface-raised p-6 md:p-8">
      <p className="type-body-lg max-w-measure text-ink">{DIRECTORY_EMPTY_STATE}</p>
      {filtered || query.q ? (
        <div className="flex flex-wrap gap-3">
          {filtered ? (
            <DirectoryLink to={clearDirectoryFilters(query)} focus="results" className={buttonClasses({ variant: "secondary" })}>
              Clear filters
            </DirectoryLink>
          ) : null}
          {query.q ? (
            <DirectoryLink
              to={{ ...query, q: null, page: 1 }}
              focus="results"
              className={buttonClasses({ variant: filtered ? "ghost" : "secondary" })}
            >
              Clear search
            </DirectoryLink>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
