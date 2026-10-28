import { EmployerCard, type EmployerCardProps } from "@/components/ui/EmployerCard";
import { Button } from "@/components/ui/Button";
import type { EmployerMatch } from "@/lib/data/types";

/** Most employers a career type page shows before linking to the directory (SPEC 9.1 shows up to 9). */
export const CAREER_PAGE_MAX_EMPLOYERS = 9;

/** The claim flow on Join for a basic listing. */
export function claimHref(employerSlug: string): string {
  return `/join?employer=${encodeURIComponent(employerSlug)}`;
}

/** The directory filtered to one career type (SPEC 9.1 "See all in the directory"). */
export function directoryHref(careerTypeSlug: string): string {
  return `/directory?career_type=${encodeURIComponent(careerTypeSlug)}`;
}

/**
 * EmployerCard props for "Who hires for this here": members link to their profile, basic listings
 * to the claim flow. Never the featured variant: paid placement lives in quiz results only.
 */
export function employerCardProps(e: EmployerMatch): EmployerCardProps {
  const base = {
    href: e.href,
    name: e.name,
    city: e.city ?? "Ventura County",
    industry: e.industry ?? "Employer",
    summary: e.summary ?? "",
    logoUrl: e.logoUrl,
    hiringFor: e.hiringFor,
  };
  return e.status === "member"
    ? { ...base, status: "member" }
    : { ...base, status: "basic", claimHref: claimHref(e.slug) };
}

/** Members first, then basic listings, keeping lib/data's order inside each group, capped. */
export function orderForCareerPage(employers: readonly EmployerMatch[], max = CAREER_PAGE_MAX_EMPLOYERS): EmployerMatch[] {
  const members = employers.filter((e) => e.status === "member");
  const basic = employers.filter((e) => e.status !== "member");
  return [...members, ...basic].slice(0, max);
}

export type CareerEmployersProps = {
  careerTypeSlug: string;
  employers: readonly EmployerMatch[];
};

/** The grid of employers that list this career type, or an empty state that says what to do next. */
export function CareerEmployers({ careerTypeSlug, employers }: CareerEmployersProps) {
  const shown = orderForCareerPage(employers);
  if (shown.length === 0) {
    return (
      <div className="flex max-w-measure flex-col gap-4">
        <p className="type-body text-ink">
          No employers in our directory list this career yet. Browse the directory to see who is hiring near you.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button href="/directory" variant="secondary">
            Browse the directory
          </Button>
          <Button href="/join" variant="ghost">
            Hiring for this? Get listed
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <p className="type-body-sm text-ink-muted">
        {employers.length === 1
          ? "1 employer in our directory lists this career."
          : `${employers.length} employers in our directory list this career.`}
      </p>
      <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((e) => (
          <li key={e.slug} className="flex">
            <EmployerCard {...employerCardProps(e)} className="w-full" />
          </li>
        ))}
      </ul>
      <div>
        <Button href={directoryHref(careerTypeSlug)} variant="ghost">
          See all in the directory
        </Button>
      </div>
    </div>
  );
}
