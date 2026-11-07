/**
 * Pure helpers for the Join page (SPEC 10.1, 10.2): tier cards from TIERS and the Stripe prices,
 * checkout links, and query param parsing. No prices are typed here: a price comes from a Stripe
 * Price object (lib/billing/prices.ts) or is null, and null shows "Price coming soon".
 * [CONFIRM: prices for each tier and the featured add-on (SPEC 15 item 1)]
 */
import { quizTileCount, tileCount } from "@/components/home/stat-tiles";
import type { PricingTierProps } from "@/components/ui/PricingTier";
import { TIERS, isTier, type Tier, type TierInfo } from "@/lib/billing/tiers";
import { formatCount } from "@/lib/format";

/** The shape lib/billing/prices.ts returns for one Stripe Price. `amount` is in the currency's minor unit (cents), as Stripe gives it. */
export interface DisplayPrice {
  priceId: string;
  amount: number;
  currency: string;
  interval: string;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A listing slug from a query param, or null when it is missing or malformed. */
export function parseSlugParam(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v) return null;
  const s = v.trim().toLowerCase();
  return s.length <= 120 && SLUG.test(s) ? s : null;
}

/** The claim search query: trimmed, at most 100 characters, or "" when absent. */
export function parseQueryParam(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  return (v ?? "").trim().slice(0, 100);
}

/** "$1,200" from a Stripe amount in minor units. Whole amounts drop the cents. */
export function formatPrice(price: Pick<DisplayPrice, "amount" | "currency">): string {
  const currency = price.currency.toUpperCase();
  const major = price.amount / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

/** "per year" from a Stripe recurring interval. */
export function formatInterval(interval: string): string {
  switch (interval) {
    case "year":
      return "per year";
    case "month":
      return "per month";
    case "week":
      return "per week";
    case "day":
      return "per day";
    default:
      return `per ${interval}`;
  }
}

/**
 * The checkout route (app/join/checkout/route.ts) with the tier and, for a claim, the listing.
 * `origin` makes the link absolute so PricingTier renders a plain anchor: a next/link to a route
 * handler would be prefetched in production, and a prefetch would open a Stripe Checkout session.
 */
export function checkoutHref(origin: string, tier: Tier, employerSlug: string | null): string {
  const params = new URLSearchParams({ tier });
  if (employerSlug) params.set("employer", employerSlug);
  return `${origin.replace(/\/+$/, "")}/join/checkout?${params.toString()}`;
}

/** The claim link on a search result: back to Join with the listing preselected, at the tiers. */
export function claimHref(employerSlug: string): string {
  return `/join?${new URLSearchParams({ employer: employerSlug }).toString()}#tiers`;
}

/** "1 news post per month" from TIERS' "1 post per month". */
export function newsCadence(info: TierInfo): string {
  return info.cadenceLine.replace(/\bpost\b/, "news post");
}

/**
 * The feature rows every tier shows, in the same order (SPEC 10.1: every tier includes the full
 * listing and placement in results when the employer fits; the featured add-on is Quarterly and
 * above [CONFIRM: which tiers can buy it]).
 */
export function tierFeatures(info: TierInfo): PricingTierProps["features"] {
  return [
    { label: "Full directory listing with your logo and description", included: true },
    { label: "Up to 10 career types you hire for", included: true },
    { label: "Website and careers page links", included: true },
    { label: "Placement in quiz results when you fit", included: true },
    { label: "Profile stats in your dashboard", included: true },
    info.featuredAddOn
      ? { label: "Featured placement add-on available", included: true }
      : { label: "Featured placement add-on", included: false },
  ];
}

export type TierPrices = Record<Tier, DisplayPrice | null>;

/** The four PricingTier props in TIERS order (Annual, Quarterly, Monthly, Weekly); none is popular (audit G16). */
export function tierCards(opts: {
  prices: Partial<TierPrices> | null;
  origin: string;
  employerSlug: string | null;
}): PricingTierProps[] {
  return TIERS.map((info) => {
    const price = opts.prices?.[info.tier] ?? null;
    return {
      name: info.name,
      cadence: newsCadence(info),
      price: price ? formatPrice(price) : null,
      period: price ? formatInterval(price.interval) : undefined,
      features: tierFeatures(info),
      popular: info.popular,
      action: { href: checkoutHref(opts.origin, info.tier, opts.employerSlug), label: "Join at this level" },
    };
  });
}

/** Tier names that can buy the featured add-on, as a sentence list: "Quarterly, Monthly and Weekly". */
export function addOnTierList(): string {
  const names = TIERS.filter((t) => t.featuredAddOn).map((t) => t.name);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Reads the tier and add-on flag from a checkout link, for the checkout_start event. */
export function checkoutEventFromHref(href: string): { tier: Tier; add_on: boolean } | null {
  let url: URL;
  try {
    url = new URL(href, "http://localhost");
  } catch {
    return null;
  }
  if (url.pathname !== "/join/checkout") return null;
  const tier = url.searchParams.get("tier");
  if (!isTier(tier)) return null;
  return { tier, add_on: url.searchParams.get("featured") === "1" };
}

/** One Join hero stat tile: a live count, formatted, and its caption label. */
export interface JoinStatTile {
  value: string;
  label: string;
}

/** The fewest tiles the Join hero shows as a row; with fewer, the row is left out (audit Q4/G7). */
export const JOIN_STAT_ROW_MIN = 2;

/**
 * The Join hero tiles from live counts, in order: quizzes taken, employers listed, career types.
 * The home rules apply (components/home/stat-tiles.ts): null or 0 leaves a tile out, and the quiz
 * tile needs QUIZ_TILE_MIN. Fewer than JOIN_STAT_ROW_MIN tiles left means no row at all.
 */
export function joinStatTiles(counts: {
  quizzesTaken: number | null;
  employersListed: number | null;
  careerTypes: number | null;
}): JoinStatTile[] {
  const tiles: JoinStatTile[] = [];
  if (quizTileCount(counts.quizzesTaken)) tiles.push({ value: formatCount(counts.quizzesTaken)!, label: "Quizzes taken" });
  if (tileCount(counts.employersListed)) tiles.push({ value: formatCount(counts.employersListed)!, label: "Employers listed" });
  if (tileCount(counts.careerTypes)) tiles.push({ value: formatCount(counts.careerTypes)!, label: "Career types in the quiz" });
  return tiles.length >= JOIN_STAT_ROW_MIN ? tiles : [];
}
