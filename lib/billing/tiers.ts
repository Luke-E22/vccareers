/**
 * Membership tiers (SPEC 10.1). Every tier includes the full directory listing and placement in
 * quiz results when the employer fits; tiers differ only by news cadence. All bill yearly.
 * Prices come from Stripe Prices (env STRIPE_PRICE_*); nothing here states a dollar amount.
 * [CONFIRM: prices for each tier and the featured add-on (SPEC 15 item 1)]
 */
export type Tier = "annual" | "quarterly" | "monthly" | "weekly";
export type Cadence = "year" | "quarter" | "month" | "week";

export interface TierInfo {
  tier: Tier;
  name: string;
  cadence: Cadence;
  /** "1 post per month" */
  cadenceLine: string;
  postsPerYear: number;
  /** Featured placement add-on available on Quarterly and above. [CONFIRM: which tiers can buy it] */
  featuredAddOn: boolean;
  /**
   * Shows the "Most popular" flag. SPEC 10.2 and brand patterns.md mark Monthly popular; audit fix
   * G16 (Luke, 2026-11-07) removed it while no tier has been bought, so no tier is popular until
   * there is purchase data to say which one is.
   */
  popular: boolean;
}

export const TIERS: readonly TierInfo[] = [
  { tier: "annual", name: "Annual", cadence: "year", cadenceLine: "1 post per year", postsPerYear: 1, featuredAddOn: false, popular: false },
  { tier: "quarterly", name: "Quarterly", cadence: "quarter", cadenceLine: "1 post per quarter", postsPerYear: 4, featuredAddOn: true, popular: false },
  { tier: "monthly", name: "Monthly", cadence: "month", cadenceLine: "1 post per month", postsPerYear: 12, featuredAddOn: true, popular: false },
  { tier: "weekly", name: "Weekly", cadence: "week", cadenceLine: "1 post per week", postsPerYear: 52, featuredAddOn: true, popular: false },
];

export function tierInfo(tier: Tier): TierInfo {
  const info = TIERS.find((t) => t.tier === tier);
  if (!info) throw new Error(`Unknown tier ${tier}`);
  return info;
}

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && TIERS.some((t) => t.tier === value);
}

/** Stripe Price id env var for a tier; read on the server only. */
export const TIER_PRICE_ENV: Record<Tier, string> = {
  annual: "STRIPE_PRICE_ANNUAL",
  quarterly: "STRIPE_PRICE_QUARTERLY",
  monthly: "STRIPE_PRICE_MONTHLY",
  weekly: "STRIPE_PRICE_WEEKLY",
};
