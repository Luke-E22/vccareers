import { describe, expect, it, vi } from "vitest";
import { TEST_PRICES } from "./__fixtures__/stripe";
import { addFeaturedAddOn, decideFeaturedAddOn, featuredResultParam, parseCadence, type FeaturedAddInput, type FeaturedStripe } from "./featured";

const base: FeaturedAddInput = {
  membership: { tier: "monthly", status: "active", stripeSubscriptionId: "sub_test_1" },
  claimPending: false,
  placementStatus: null,
  cadence: "monthly",
  prices: TEST_PRICES,
  stripeConfigured: true,
};

describe("decideFeaturedAddOn", () => {
  it("adds the add-on Price for the chosen cadence to the member's subscription", () => {
    expect(decideFeaturedAddOn(base)).toEqual({ ok: true, subscriptionId: "sub_test_1", priceId: TEST_PRICES.featured.monthly });
    expect(decideFeaturedAddOn({ ...base, cadence: "yearly", placementStatus: "ended" })).toEqual({
      ok: true,
      subscriptionId: "sub_test_1",
      priceId: TEST_PRICES.featured.yearly,
    });
  });

  it("refuses Annual, inactive memberships, pending claims, live placements and missing config", () => {
    const reason = (over: Partial<FeaturedAddInput>) => {
      const d = decideFeaturedAddOn({ ...base, ...over });
      return d.ok ? "ok" : d.reason;
    };
    expect(reason({ membership: null })).toBe("no-subscription");
    expect(reason({ membership: { tier: "monthly", status: "active", stripeSubscriptionId: null } })).toBe("no-subscription");
    expect(reason({ membership: { tier: "annual", status: "active", stripeSubscriptionId: "sub_test_1" } })).toBe("tier");
    expect(reason({ membership: { tier: "weekly", status: "past_due", stripeSubscriptionId: "sub_test_1" } })).toBe("inactive");
    expect(reason({ claimPending: true })).toBe("claim-pending");
    expect(reason({ placementStatus: "active" })).toBe("already");
    expect(reason({ placementStatus: "paused" })).toBe("already");
    expect(reason({ stripeConfigured: false })).toBe("unavailable");
    expect(reason({ prices: { ...TEST_PRICES, featured: { monthly: null, yearly: TEST_PRICES.featured.yearly } } })).toBe("unavailable");
  });

  it("reads only monthly or yearly from the form", () => {
    expect(parseCadence("monthly")).toBe("monthly");
    expect(parseCadence("yearly")).toBe("yearly");
    expect(parseCadence("weekly")).toBeNull();
    expect(parseCadence(null)).toBeNull();
  });
});

describe("addFeaturedAddOn", () => {
  const decision = { ok: true as const, subscriptionId: "sub_test_1", priceId: TEST_PRICES.featured.monthly! };
  const NOW = new Date("2026-10-28T19:00:00Z");

  function fake(items: { priceId: string }[], status: "active" | "past_due" = "active") {
    const createItem = vi.fn(async () => ({ id: "si_test_new" }));
    const stripe: FeaturedStripe = {
      retrieveSubscription: async (id) =>
        ({ id, status, items: { data: items.map((i, n) => ({ id: `si_${n}`, price: { id: i.priceId, metadata: {} } })) } }) as unknown as Awaited<
          ReturnType<FeaturedStripe["retrieveSubscription"]>
        >,
      createItem,
    };
    return { stripe, createItem };
  }

  it("adds one item, invoiced now and only when paid, with an idempotency key", async () => {
    const { stripe, createItem } = fake([{ priceId: TEST_PRICES.tiers.monthly! }]);
    expect(await addFeaturedAddOn(stripe, decision, TEST_PRICES, NOW)).toEqual({ kind: "added", itemId: "si_test_new" });
    expect(createItem).toHaveBeenCalledWith(
      {
        subscription: "sub_test_1",
        price: TEST_PRICES.featured.monthly,
        quantity: 1,
        proration_behavior: "always_invoice",
        payment_behavior: "error_if_incomplete",
        metadata: { kind: "featured" },
      },
      { idempotencyKey: expect.stringContaining("featured-add-sub_test_1-") },
    );
  });

  it("does not add a second featured item, or add to a subscription that is not active", async () => {
    const already = fake([{ priceId: TEST_PRICES.tiers.monthly! }, { priceId: TEST_PRICES.featured.yearly! }]);
    expect(await addFeaturedAddOn(already.stripe, decision, TEST_PRICES, NOW)).toEqual({ kind: "refused", reason: "already" });
    expect(already.createItem).not.toHaveBeenCalled();

    const late = fake([{ priceId: TEST_PRICES.tiers.monthly! }], "past_due");
    expect(await addFeaturedAddOn(late.stripe, decision, TEST_PRICES, NOW)).toEqual({ kind: "refused", reason: "inactive" });
  });

  it("reports a declined card or a Stripe error as failed", async () => {
    const { stripe } = fake([{ priceId: TEST_PRICES.tiers.monthly! }]);
    stripe.createItem = async () => {
      throw new Error("Your card was declined.");
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await addFeaturedAddOn(stripe, decision, TEST_PRICES, NOW)).toEqual({ kind: "failed" });
    error.mockRestore();
  });

  it("maps outcomes to the dashboard's billing notes", () => {
    expect(featuredResultParam({ kind: "added", itemId: "si" })).toBe("featured-added");
    expect(featuredResultParam({ kind: "failed" })).toBe("featured-failed");
    expect(featuredResultParam({ kind: "refused", reason: "claim-pending" })).toBe("featured-claim-pending");
  });
});
