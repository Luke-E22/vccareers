import { describe, expect, it } from "vitest";
import { TIERS } from "@/lib/billing/tiers";
import {
  addOnTierList,
  checkoutEventFromHref,
  checkoutHref,
  claimHref,
  formatInterval,
  formatPrice,
  parseQueryParam,
  parseSlugParam,
  tierCards,
  tierFeatures,
} from "./join-model";

const ORIGIN = "http://localhost:3451";

describe("tierCards", () => {
  it("shows the four tiers in order with Monthly popular and no price without Stripe", () => {
    const cards = tierCards({ prices: null, origin: ORIGIN, employerSlug: null });
    expect(cards.map((c) => c.name)).toEqual(["Annual", "Quarterly", "Monthly", "Weekly"]);
    expect(cards.filter((c) => c.popular).map((c) => c.name)).toEqual(["Monthly"]);
    expect(cards.every((c) => c.price === null && c.period === undefined)).toBe(true);
    expect(cards.map((c) => c.cadence)).toEqual([
      "1 news post per year",
      "1 news post per quarter",
      "1 news post per month",
      "1 news post per week",
    ]);
  });

  it("gives every tier the same feature rows in the same order", () => {
    const labels = (tier: (typeof TIERS)[number]) =>
      tierFeatures(tier).map((f) => String(f.label).replace(" available", ""));
    const first = labels(TIERS[0]!);
    for (const tier of TIERS) expect(labels(tier)).toEqual(first);
    // Only the add-on row differs, and only in whether it is included (Quarterly and above).
    expect(TIERS.map((t) => tierFeatures(t).at(-1)?.included)).toEqual([false, true, true, true]);
  });

  it("formats a Stripe price and its interval when one exists", () => {
    const cards = tierCards({
      prices: { monthly: { priceId: "price_123", amount: 120000, currency: "usd", interval: "year" } },
      origin: ORIGIN,
      employerSlug: null,
    });
    const monthly = cards.find((c) => c.name === "Monthly");
    expect(monthly?.price).toBe("$1,200");
    expect(monthly?.period).toBe("per year");
    expect(cards.find((c) => c.name === "Weekly")?.price).toBeNull();
  });

  it("links each tier to checkout as an absolute URL, carrying the claimed employer", () => {
    const cards = tierCards({ prices: null, origin: ORIGIN, employerSlug: "haas-automation" });
    expect(cards.map((c) => c.action.href)).toEqual([
      `${ORIGIN}/join/checkout?tier=annual&employer=haas-automation`,
      `${ORIGIN}/join/checkout?tier=quarterly&employer=haas-automation`,
      `${ORIGIN}/join/checkout?tier=monthly&employer=haas-automation`,
      `${ORIGIN}/join/checkout?tier=weekly&employer=haas-automation`,
    ]);
    expect(cards.every((c) => c.action.label === "Join at this level")).toBe(true);
  });
});

describe("links and params", () => {
  it("builds checkout and claim links", () => {
    expect(checkoutHref("https://venturacountycareers.com/", "monthly", null)).toBe("https://venturacountycareers.com/join/checkout?tier=monthly");
    expect(claimHref("haas-automation")).toBe("/join?employer=haas-automation#tiers");
  });

  it("accepts only well-formed slugs", () => {
    expect(parseSlugParam("haas-automation")).toBe("haas-automation");
    expect(parseSlugParam(["Haas-Automation", "x"])).toBe("haas-automation");
    expect(parseSlugParam("../etc")).toBeNull();
    expect(parseSlugParam("a b")).toBeNull();
    expect(parseSlugParam(undefined)).toBeNull();
    expect(parseSlugParam("a".repeat(121))).toBeNull();
  });

  it("trims and caps the claim query", () => {
    expect(parseQueryParam("  haas ")).toBe("haas");
    expect(parseQueryParam(undefined)).toBe("");
    expect(parseQueryParam("x".repeat(300))).toHaveLength(100);
  });

  it("reads the checkout_start event from a checkout link", () => {
    expect(checkoutEventFromHref(`${ORIGIN}/join/checkout?tier=weekly&employer=curri`)).toEqual({ tier: "weekly", add_on: false });
    expect(checkoutEventFromHref("/join/checkout?tier=monthly&featured=1")).toEqual({ tier: "monthly", add_on: true });
    expect(checkoutEventFromHref("/join/checkout?tier=gold")).toBeNull();
    expect(checkoutEventFromHref("/join?employer=curri")).toBeNull();
  });
});

describe("price formatting", () => {
  it("drops whole cents and keeps real ones", () => {
    expect(formatPrice({ amount: 50000, currency: "usd" })).toBe("$500");
    expect(formatPrice({ amount: 49999, currency: "usd" })).toBe("$499.99");
    expect(formatInterval("month")).toBe("per month");
  });

  it("lists the add-on tiers from TIERS", () => {
    expect(addOnTierList()).toBe("Quarterly, Monthly and Weekly");
  });
});
