import "server-only";

import type Stripe from "stripe";
import { env } from "@/lib/env";
import { getStripe } from "./stripe";
import type { Tier } from "./tiers";

/**
 * Membership and add-on prices, read from Stripe Price objects (SPEC 10.1). Nothing in the code
 * states an amount: the Price ids come from env (STRIPE_PRICE_*), the amounts from Stripe. When
 * Stripe or a Price id is missing, or the Price cannot be used, the price is null and the page
 * shows "Price coming soon". [CONFIRM: prices for each tier and the featured add-on (SPEC 15 item 1)]
 */

export type PriceInterval = "day" | "week" | "month" | "year";

/** One recurring Stripe Price. `amount` is in the currency's minor unit (cents), as Stripe gives it. */
export interface StripePriceInfo {
  priceId: string;
  amount: number;
  /** ISO currency code, lowercase as Stripe returns it ("usd"). */
  currency: string;
  interval: PriceInterval;
  intervalCount: number;
}

export type TierPrices = Record<Tier, StripePriceInfo | null>;

export type FeaturedCadence = "monthly" | "yearly";

/** The featured placement add-on, billed monthly or yearly [CONFIRM: add-on cadence (SPEC 10.1)]. */
export type FeaturedAddOnPrices = { monthly: StripePriceInfo | null; yearly: StripePriceInfo | null };

/** The configured Price ids (server env). */
export interface PriceIdConfig {
  tiers: Record<Tier, string | null>;
  featured: Record<FeaturedCadence, string | null>;
}

const PRICE_ENV_KEYS = [
  "STRIPE_PRICE_ANNUAL",
  "STRIPE_PRICE_QUARTERLY",
  "STRIPE_PRICE_MONTHLY",
  "STRIPE_PRICE_WEEKLY",
  "STRIPE_PRICE_FEATURED_MONTHLY",
  "STRIPE_PRICE_FEATURED_YEARLY",
] as const;

export type PriceEnv = Partial<Record<(typeof PRICE_ENV_KEYS)[number], string | undefined>>;

function priceEnv(): PriceEnv {
  return Object.fromEntries(PRICE_ENV_KEYS.map((k) => [k, env[k]])) as PriceEnv;
}

/** The Price ids from env (blank counts as missing). */
export function priceIdConfig(source: PriceEnv = priceEnv()): PriceIdConfig {
  const pick = (key: keyof PriceEnv) => {
    const value = source[key]?.trim();
    return value ? value : null;
  };
  return {
    tiers: {
      annual: pick("STRIPE_PRICE_ANNUAL"),
      quarterly: pick("STRIPE_PRICE_QUARTERLY"),
      monthly: pick("STRIPE_PRICE_MONTHLY"),
      weekly: pick("STRIPE_PRICE_WEEKLY"),
    },
    featured: {
      monthly: pick("STRIPE_PRICE_FEATURED_MONTHLY"),
      yearly: pick("STRIPE_PRICE_FEATURED_YEARLY"),
    },
  };
}

const INTERVALS = new Set<string>(["day", "week", "month", "year"]);

/**
 * The display facts of a Stripe Price, or null when it cannot be sold through Checkout as a
 * membership: inactive, not recurring, or without a fixed unit amount (tiered or custom pricing).
 */
export function toPriceInfo(price: Pick<Stripe.Price, "id" | "active" | "currency" | "unit_amount" | "recurring">): StripePriceInfo | null {
  if (!price.active) return null;
  if (price.unit_amount === null || price.unit_amount === undefined || !Number.isInteger(price.unit_amount) || price.unit_amount < 0) return null;
  if (!price.recurring || !INTERVALS.has(price.recurring.interval)) return null;
  return {
    priceId: price.id,
    amount: price.unit_amount,
    currency: price.currency,
    interval: price.recurring.interval as PriceInterval,
    intervalCount: price.recurring.interval_count ?? 1,
  };
}

export type PriceFetcher = (priceId: string) => Promise<Pick<Stripe.Price, "id" | "active" | "currency" | "unit_amount" | "recurring">>;

/**
 * Reads each Price id with `fetchPrice`. A missing id, a failed read or an unusable Price gives
 * null for that key; one bad Price never blanks the others.
 */
export async function loadPrices<K extends string>(
  ids: Record<K, string | null>,
  fetchPrice: PriceFetcher | null,
): Promise<Record<K, StripePriceInfo | null>> {
  const keys = Object.keys(ids) as K[];
  const entries = await Promise.all(
    keys.map(async (key): Promise<[K, StripePriceInfo | null]> => {
      const id = ids[key];
      if (!id || !fetchPrice) return [key, null];
      try {
        return [key, toPriceInfo(await fetchPrice(id))];
      } catch (err) {
        console.error(`[billing] could not read Stripe Price ${id} (${key}): ${err instanceof Error ? err.message : String(err)}`);
        return [key, null];
      }
    }),
  );
  return Object.fromEntries(entries) as Record<K, StripePriceInfo | null>;
}

// ---------------------------------------------------------------------------------------------
// Cached reads for pages. Stripe Prices change rarely; ten minutes keeps the Join page fast and
// still picks up a new Price soon after it is set in env and Stripe.
// ---------------------------------------------------------------------------------------------

const CACHE_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  at: number;
  value: Promise<T>;
}

let tierCache: CacheEntry<TierPrices> | null = null;
let featuredCache: CacheEntry<FeaturedAddOnPrices> | null = null;

function stripeFetcher(): PriceFetcher | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  try {
    const stripe = getStripe();
    return (id) => stripe.prices.retrieve(id);
  } catch (err) {
    // A live key outside production, for example. Prices stay null rather than breaking the page.
    console.error(`[billing] Stripe unavailable: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

function cached<T>(entry: CacheEntry<T> | null, load: () => Promise<T>, set: (e: CacheEntry<T>) => void): Promise<T> {
  const now = Date.now();
  if (entry && now - entry.at < CACHE_MS) return entry.value;
  const value = load();
  set({ at: now, value });
  return value;
}

/** The four tier prices from Stripe (cached), each null when Stripe or its Price id is missing. */
export function getTierPrices(): Promise<TierPrices> {
  return cached(
    tierCache,
    () => loadPrices(priceIdConfig().tiers, stripeFetcher()),
    (e) => {
      tierCache = e;
    },
  );
}

/** The featured add-on prices (STRIPE_PRICE_FEATURED_MONTHLY / _YEARLY), cached, null when missing. */
export function getFeaturedAddOnPrices(): Promise<FeaturedAddOnPrices> {
  return cached(
    featuredCache,
    () => loadPrices(priceIdConfig().featured, stripeFetcher()),
    (e) => {
      featuredCache = e;
    },
  );
}

/** Clears the in-process price cache (tests, or after changing env in a long-lived process). */
export function clearPriceCache(): void {
  tierCache = null;
  featuredCache = null;
}

