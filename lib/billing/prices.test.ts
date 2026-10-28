import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getFeaturedAddOnPrices, getTierPrices, loadPrices, priceIdConfig, toPriceInfo, type PriceFetcher } from "./prices";

/** A Stripe test-mode style Price fixture. The amount is a test number, not a real price. */
function price(id: string, over: Partial<Parameters<typeof toPriceInfo>[0]> = {}) {
  return {
    id,
    active: true,
    currency: "usd",
    unit_amount: 12_345,
    recurring: { interval: "year" as const, interval_count: 1 } as never,
    ...over,
  };
}

describe("toPriceInfo", () => {
  it("keeps the id, amount in cents, currency and interval", () => {
    expect(toPriceInfo(price("price_test_a"))).toEqual({
      priceId: "price_test_a",
      amount: 12_345,
      currency: "usd",
      interval: "year",
      intervalCount: 1,
    });
  });

  it("is null for an inactive, one-time or amount-less Price", () => {
    expect(toPriceInfo(price("p", { active: false }))).toBeNull();
    expect(toPriceInfo(price("p", { recurring: null }))).toBeNull();
    expect(toPriceInfo(price("p", { unit_amount: null }))).toBeNull();
  });
});

describe("loadPrices", () => {
  it("is null for missing ids, failed reads and unusable Prices, and keeps the rest", async () => {
    const fetchPrice: PriceFetcher = async (id) => {
      if (id === "price_test_broken") throw new Error("No such price");
      if (id === "price_test_inactive") return price(id, { active: false });
      return price(id);
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await loadPrices(
      { a: "price_test_ok", b: null, c: "price_test_broken", d: "price_test_inactive" },
      fetchPrice,
    );
    error.mockRestore();
    expect(result.a?.priceId).toBe("price_test_ok");
    expect(result.b).toBeNull();
    expect(result.c).toBeNull();
    expect(result.d).toBeNull();
  });

  it("is all null without a fetcher (no Stripe key)", async () => {
    expect(await loadPrices({ a: "price_test_ok" }, null)).toEqual({ a: null });
  });
});

describe("priceIdConfig", () => {
  it("reads the six env ids and treats blanks as missing", () => {
    const config = priceIdConfig({ STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_WEEKLY: "  ", STRIPE_PRICE_FEATURED_YEARLY: "price_fy" });
    expect(config.tiers).toEqual({ annual: null, quarterly: null, monthly: "price_m", weekly: null });
    expect(config.featured).toEqual({ monthly: null, yearly: "price_fy" });
  });
});

describe("getTierPrices and getFeaturedAddOnPrices without Stripe", () => {
  it("return null for every tier and cadence", async () => {
    expect(await getTierPrices()).toEqual({ annual: null, quarterly: null, monthly: null, weekly: null });
    expect(await getFeaturedAddOnPrices()).toEqual({ monthly: null, yearly: null });
  });
});
