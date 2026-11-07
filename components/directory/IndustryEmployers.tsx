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

/**
 * The band's intro, true for every industry and every listing status (audit D7 replaced "Members
 * keep their listing current and post news."): "Employers in healthcare that hire here. Open one to
 * see its careers page.", after "Members first." when a member is shown.
 */
export function industryEmployersIntro(industryName: string, members: boolean): string {
  const industry = `${industryName.charAt(0).toLowerCase()}${industryName.slice(1)}`;
  const line = `Employers in ${industry} that hire here. Open one to see its careers page.`;
  return members ? `Members first. ${line}` : line;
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
        // No "0 employers" eyebrow (audit D10); the empty state below says it in words.
        eyebrow={total > 0 ? employersWord(total) : undefined}
        intro={total > 0 ? industryEmployersIntro(industryName, members) : undefined}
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
