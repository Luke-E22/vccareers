import { DirectoryEmployerCard } from "@/components/directory/DirectoryGrid";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import type { EmployerCardData } from "@/lib/data/types";

/** How many EmployerCards the home band shows (brand patterns.md "Home" 3). */
export const HOME_EMPLOYER_COUNT = 6;

/**
 * Members first, then basic listings, keeping the order lib/data gave within each group, cut to
 * six. searchEmployers already sorts members first; this keeps the rule true whatever the source.
 */
export function homeEmployers(employers: readonly EmployerCardData[], limit: number = HOME_EMPLOYER_COUNT): EmployerCardData[] {
  const members = employers.filter((e) => e.status === "member");
  const basic = employers.filter((e) => e.status !== "member");
  return [...members, ...basic].slice(0, limit);
}

/**
 * Home band 3 (brand patterns.md "Home" 3): six directory EmployerCards, members first, then basic
 * listings; every card links to the employer's profile. Never a featured card: featured is a
 * quiz-results placement only (SPEC 9.2).
 */
export function HomeEmployers({ tone, employers }: { tone: BandTone; employers: readonly EmployerCardData[] }) {
  const shown = homeEmployers(employers);
  return (
    <Band tone={tone} id="employers" aria-labelledby="employers-title">
      <SectionHeader
        id="employers-title"
        eyebrow="Directory"
        title="Employers hiring here"
        intro="Public and private employers across the county. Members keep their profile current and post news."
        action={
          <Button href="/directory" variant="ghost">
            See the whole directory
          </Button>
        }
      />
      {shown.length > 0 ? (
        <ul className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-3" data-testid="home-employers">
          {shown.map((e) => (
            <li key={e.slug} className="min-w-0">
              <DirectoryEmployerCard employer={e} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="type-body max-w-measure text-ink-muted">
          No employers are listed yet. If you hire in Ventura County, you can list your business on Join.
        </p>
      )}
    </Band>
  );
}
