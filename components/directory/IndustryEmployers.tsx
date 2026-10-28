import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { DIRECTORY_PATH, industryDirectoryHref } from "@/lib/data/directory";
import type { EmployerCardData } from "@/lib/data/types";
import { DirectoryGrid } from "./DirectoryGrid";

/** Cards an industry page shows before `See all` sends the reader to the directory (one directory page). */
export const INDUSTRY_EMPLOYER_LIMIT = 24;

function employersWord(n: number): string {
  return n === 1 ? "1 employer" : `${n} employers`;
}

export interface IndustryEmployersProps {
  industrySlug: string;
  industryName: string;
  /** The first employers in directory order (members first); at most INDUSTRY_EMPLOYER_LIMIT are shown. */
  employers: readonly EmployerCardData[];
  /** Every public employer in the industry. */
  total: number;
}

/**
 * The industry page's employers band: the first 24 public employers in the industry, members first,
 * as the directory's EmployerCards 3/2/1. When there are more, a ghost Button `See all {n} in the
 * directory` opens the directory filtered to the industry, where Load more pages through the rest.
 */
export function IndustryEmployers({ industrySlug, industryName, employers, total }: IndustryEmployersProps) {
  const shown = employers.slice(0, INDUSTRY_EMPLOYER_LIMIT);
  const members = shown.some((e) => e.status === "member");
  return (
    <Band tone="warm" aria-labelledby="employers-heading">
      <SectionHeader
        as="h2"
        id="employers-heading"
        title="Employers"
        eyebrow={employersWord(total)}
        intro={
          total > 0
            ? members
              ? "Members first. Members keep their listing current and post news."
              : "Members keep their listing current and post news. Work at one of these? Claim its listing."
            : undefined
        }
      />
      {shown.length === 0 ? (
        <div className="flex max-w-measure flex-col items-start gap-4">
          <p className="type-body-lg text-ink-muted">
            No employers are listed in {industryName} yet. Browse the whole directory or try a city name.
          </p>
          <Button href={DIRECTORY_PATH} variant="secondary">
            Browse the directory
          </Button>
        </div>
      ) : (
        <>
          <DirectoryGrid employers={shown} id="industry-employers-list" />
          {total > shown.length ? (
            <div className="mt-10 flex justify-center">
              <Button href={industryDirectoryHref(industrySlug)} variant="ghost">
                See all {total} in the directory
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Band>
  );
}
