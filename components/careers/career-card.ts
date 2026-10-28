import { TrendingUp } from "lucide-react";
import type { CareerCardProps, CareerCardTag } from "@/components/ui/CareerCard";
import type { CareerType, Industry } from "@/lib/data/types";
import { formatUsdShort } from "@/lib/format";
import { educationLabel, formatTrainingTime } from "./format";

/** The career type page for a slug. */
export function careerTypeHref(slug: string): string {
  return `/quiz/careers/${slug}`;
}

/**
 * The Tags for a career type, in this order: In demand (the trending-up icon and its word),
 * education level, Paid training. Used in the page header and on CareerCards.
 */
export function careerTypeTags(ct: Pick<CareerType, "in_demand" | "education_level" | "paid_training">): CareerCardTag[] {
  const tags: CareerCardTag[] = [];
  if (ct.in_demand) tags.push({ label: "In demand", variant: "success", icon: TrendingUp });
  tags.push({ label: educationLabel(ct.education_level), variant: "muted" });
  if (ct.paid_training) tags.push({ label: "Paid training", variant: "accent" });
  return tags;
}

type CardSource = Pick<
  CareerType,
  | "slug"
  | "title"
  | "industry"
  | "summary"
  | "median_pay_annual"
  | "training_years_min"
  | "training_years_max"
  | "in_demand"
  | "education_level"
  | "paid_training"
>;

/** CareerCard props for a career type: industry eyebrow, median pay and training time, and its Tags. */
export function careerCardProps(ct: CardSource, industryName: string | null): CareerCardProps {
  return {
    href: careerTypeHref(ct.slug),
    eyebrow: industryName ?? "Career type",
    title: ct.title,
    summary: ct.summary,
    stats: [
      { value: formatUsdShort(ct.median_pay_annual), label: "Median pay" },
      { value: formatTrainingTime(ct.training_years_min, ct.training_years_max), label: "Training" },
    ],
    tags: careerTypeTags(ct),
  };
}

export interface IndustryGroup<T> {
  industry: Pick<Industry, "slug" | "name" | "sort_order">;
  careerTypes: T[];
}

/**
 * Career types grouped by industry, in the industries' sort_order (then name); career types keep
 * their order inside each group. Industries with no career types are left out. A career type whose
 * industry is unknown goes in an "Other careers" group at the end, so none is ever dropped.
 */
export function groupByIndustry<T extends { industry: string }>(
  careerTypes: readonly T[],
  industries: readonly Pick<Industry, "slug" | "name" | "sort_order">[],
): IndustryGroup<T>[] {
  const order = [...industries].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const known = new Set(order.map((i) => i.slug));
  const groups: IndustryGroup<T>[] = order
    .map((industry) => ({ industry, careerTypes: careerTypes.filter((ct) => ct.industry === industry.slug) }))
    .filter((g) => g.careerTypes.length > 0);
  const orphans = careerTypes.filter((ct) => !known.has(ct.industry));
  if (orphans.length > 0) {
    groups.push({ industry: { slug: "other", name: "Other careers", sort_order: Number.MAX_SAFE_INTEGER }, careerTypes: orphans });
  }
  return groups;
}
