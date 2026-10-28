import { describe, expect, it } from "vitest";
import { TrendingUp } from "lucide-react";
import { careerCardProps, careerTypeHref, careerTypeTags, groupByIndustry } from "./career-card";

const base = {
  slug: "electrician",
  title: "Electrician",
  industry: "construction-trades",
  summary: "Electricians install and fix wiring.",
  median_pay_annual: 66597,
  training_years_min: 5,
  training_years_max: 6,
  in_demand: true,
  education_level: "high_school" as const,
  paid_training: true,
};

describe("careerTypeTags", () => {
  it("orders In demand (with the trending-up icon), education, Paid training", () => {
    expect(careerTypeTags(base)).toEqual([
      { label: "In demand", variant: "success", icon: TrendingUp },
      { label: "High school diploma", variant: "muted" },
      { label: "Paid training", variant: "accent" },
    ]);
  });
  it("always shows the education level and drops the flags that are false", () => {
    expect(careerTypeTags({ ...base, in_demand: false, paid_training: false })).toEqual([
      { label: "High school diploma", variant: "muted" },
    ]);
  });
});

describe("careerCardProps", () => {
  it("links to the career type page with pay and training stats", () => {
    const props = careerCardProps(base, "Construction and skilled trades");
    expect(props.href).toBe(careerTypeHref("electrician"));
    expect(props.href).toBe("/quiz/careers/electrician");
    expect(props.eyebrow).toBe("Construction and skilled trades");
    expect(props.stats).toEqual([
      { value: "$67k", label: "Median pay" },
      { value: "5 to 6 yrs", label: "Training" },
    ]);
    expect(props.tags).toHaveLength(3);
  });
  it("shows a null stat (the card says Not published) when pay is missing", () => {
    const props = careerCardProps({ ...base, median_pay_annual: null }, null);
    expect(props.stats[0]).toEqual({ value: null, label: "Median pay" });
    expect(props.eyebrow).toBe("Career type");
  });
});

describe("groupByIndustry", () => {
  const industries = [
    { slug: "technology", name: "Technology", sort_order: 3 },
    { slug: "healthcare", name: "Healthcare", sort_order: 1 },
    { slug: "education", name: "Education", sort_order: 7 },
  ];
  const cts = [
    { slug: "software-developer", industry: "technology" },
    { slug: "registered-nurse", industry: "healthcare" },
    { slug: "data-analyst", industry: "technology" },
    { slug: "mystery", industry: "unknown" },
  ];
  it("groups in sort order, keeps order inside groups and skips empty industries", () => {
    const groups = groupByIndustry(cts, industries);
    expect(groups.map((g) => g.industry.slug)).toEqual(["healthcare", "technology", "other"]);
    expect(groups[1]?.careerTypes.map((c) => c.slug)).toEqual(["software-developer", "data-analyst"]);
  });
  it("never drops a career type", () => {
    const groups = groupByIndustry(cts, industries);
    expect(groups.flatMap((g) => g.careerTypes)).toHaveLength(cts.length);
    expect(groups.at(-1)?.industry.name).toBe("Other careers");
  });
});
