import { EmployerCard } from "@/components/ui/EmployerCard";
import { directoryClaimHref } from "@/lib/data/directory";
import type { EmployerCardData } from "@/lib/data/types";
import { DIRECTORY_RESULTS_LIST_ID } from "./DirectoryIds";
import { storageLogoUrl } from "./employerLogo";

/** Every directory employer is in Ventura County; a row with no city at all says only that. */
const NO_CITY = "Ventura County";
const NO_INDUSTRY = "Industry not listed";

/**
 * One directory EmployerCard, the same on /directory and industry pages: members link to their
 * profile with the Member Tag; basic (unclaimed or lapsed) listings say `Basic listing` and link to
 * the claim flow on Join. Never the featured variant: featured is a quiz-results placement only.
 * The logo is employer-written, so only this project's logo bucket reaches next/image.
 */
export function DirectoryEmployerCard({ employer: e, className = "h-full" }: { employer: EmployerCardData; className?: string }) {
  const common = {
    href: e.href,
    name: e.name,
    city: e.city ?? NO_CITY,
    industry: e.industry ?? NO_INDUSTRY,
    summary: e.summary ?? "",
    logoUrl: storageLogoUrl(e.logoUrl),
    hiringFor: e.hiringFor,
    headingLevel: 3 as const,
    className,
  };
  return e.status === "member" ? (
    <EmployerCard {...common} status="member" />
  ) : (
    <EmployerCard {...common} status="basic" claimHref={directoryClaimHref(e.slug)} />
  );
}

export interface DirectoryGridProps {
  /** In the order lib/data returns them: members first, then basic listings. */
  employers: readonly EmployerCardData[];
  /**
   * The list's id. Defaults to the directory results list, which Load more's focus handling looks
   * up; other pages pass their own.
   */
  id?: string;
}

/**
 * The directory grid (brand patterns.md "Directory"): EmployerCards 3, 2 and 1 across, in the order
 * given. Never a featured card: featured is a quiz-results placement only, never pinned or labeled
 * here. Each item carries `data-directory-index` so Load more can move focus to the first new card.
 */
export function DirectoryGrid({ employers, id = DIRECTORY_RESULTS_LIST_ID }: DirectoryGridProps) {
  return (
    <ul id={id} className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
      {employers.map((e, i) => (
        <li key={e.slug} data-directory-index={i} className="min-w-0">
          <DirectoryEmployerCard employer={e} />
        </li>
      ))}
    </ul>
  );
}
