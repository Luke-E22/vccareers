import { Info, TrendingUp } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { CareerCard, type CareerCardProps, type CareerCardTag } from "@/components/ui/CareerCard";
import type { CareerType } from "@/lib/data/types";
import { EDUCATION_LABEL, formatMonthYear, formatTrainingYears, formatUsdShort } from "@/lib/format";
import { careerTypeHref } from "./ProfileHiringFor";

/**
 * Training time for a card stat. Same as formatTrainingYears, except a range that starts under a
 * year reads `Up to 1 yr` instead of `0.1 to 1 yr` (a 17-year-old reads whole years).
 */
export function trainingStat(min: number | null, max: number | null): string | null {
  const lo = min ?? max;
  const hi = max ?? min;
  if (lo !== null && hi !== null && lo < 1 && hi >= 1) return `Up to ${hi} ${hi === 1 ? "yr" : "yrs"}`;
  return formatTrainingYears(min, max);
}

/**
 * CareerCard props for a career type: median pay and training time as the two stats (null shows
 * `Not published`), and up to three Tags: In demand, Paid training, the typical education.
 */
export function industryCareerCardProps(ct: CareerType, industryName: string): CareerCardProps {
  const tags: CareerCardTag[] = [];
  if (ct.in_demand) tags.push({ label: "In demand", variant: "success", icon: TrendingUp });
  if (ct.paid_training) tags.push({ label: "Paid training", variant: "accent" });
  const education = EDUCATION_LABEL[ct.education_level];
  if (education) tags.push({ label: education, variant: "muted" });
  return {
    href: careerTypeHref(ct.slug),
    eyebrow: industryName,
    title: ct.title,
    summary: ct.summary,
    stats: [
      { value: formatUsdShort(ct.median_pay_annual), label: "Median pay" },
      { value: trainingStat(ct.training_years_min, ct.training_years_max), label: "Training" },
    ],
    tags: tags.slice(0, 3),
  };
}

/**
 * The pay note under the grid (brand README: say pay is the county median once per page), with
 * the as-of month when every shown figure shares one. Null when no card shows a pay figure.
 */
export function payNote(careerTypes: readonly CareerType[]): string | null {
  const withPay = careerTypes.filter((ct) => ct.median_pay_annual !== null);
  if (withPay.length === 0) return null;
  const dates = [...new Set(withPay.map((ct) => ct.pay_as_of).filter((d): d is string => Boolean(d)))];
  const asOf = dates.length === 1 ? formatMonthYear(dates[0]) : null;
  return asOf
    ? `Median pay in Ventura County, as of ${asOf}. Each career page names its source.`
    : "Median pay in Ventura County. Each career page names its source and date.";
}

/** The industry page's career types band: CareerCards 3/2/1 linking to /quiz/careers/<slug>. */
export function IndustryCareerTypes({ industryName, careerTypes }: { industryName: string; careerTypes: CareerType[] }) {
  const note = payNote(careerTypes);
  const count = careerTypes.length === 1 ? "1 career type" : `${careerTypes.length} career types`;
  return (
    <Band tone="surface" aria-labelledby="careers-heading">
      <SectionHeader
        as="h2"
        id="careers-heading"
        title={`Careers in ${industryName.charAt(0).toLowerCase()}${industryName.slice(1)}`}
        // No "0 career types" eyebrow (audit D10); the empty state below says it in words.
        eyebrow={careerTypes.length > 0 ? count : undefined}
        intro={careerTypes.length > 0 ? "What each one pays here and how long the training takes. Open one to see how to get started." : undefined}
      />
      {careerTypes.length === 0 ? (
        <div className="flex max-w-measure flex-col items-start gap-4">
          <p className="type-body-lg text-ink-muted">
            No career types in {industryName} yet. See every career type, or take the quiz to find the ones that fit you.
          </p>
          <Button href="/quiz/careers" variant="secondary">
            See all career types
          </Button>
        </div>
      ) : (
        <>
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {careerTypes.map((ct) => (
              <li key={ct.slug} className="flex">
                <CareerCard {...industryCareerCardProps(ct, industryName)} className="flex-1" />
              </li>
            ))}
          </ul>
          {note ? (
            <Callout variant="brand" icon={Info} title="Pay figures are county medians" body={note} className="mt-8" />
          ) : null}
        </>
      )}
    </Band>
  );
}
