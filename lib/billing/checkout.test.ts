import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { TEST_PRICES } from "./__fixtures__/stripe";
import {
  buildCheckoutSessionParams,
  includesFeatured,
  parseCheckoutQuery,
  startCheckout,
  summarizeCheckoutSession,
  type CheckoutDeps,
  type CheckoutEmployer,
} from "./checkout";

const ORIGIN = "https://vccareer.test";
const qs = (s: string) => new URLSearchParams(s);

describe("parseCheckoutQuery", () => {
  it("reads tier, listing, add-on and cadence", () => {
    expect(parseCheckoutQuery(qs("tier=monthly&employer=Haas-Automation&featured=1&cadence=monthly"))).toEqual({
      tier: "monthly",
      employerSlug: "haas-automation",
      featured: true,
      cadence: "monthly",
    });
    expect(parseCheckoutQuery(qs("tier=annual"))).toEqual({ tier: "annual", employerSlug: null, featured: false, cadence: "yearly" });
    expect(parseCheckoutQuery(qs("tier=weekly&employer=new"))?.employerSlug).toBeNull();
  });

  it("rejects an unknown tier, a malformed slug and bad flags", () => {
    expect(parseCheckoutQuery(qs("tier=platinum"))).toBeNull();
    expect(parseCheckoutQuery(qs(""))).toBeNull();
    expect(parseCheckoutQuery(qs("tier=monthly&employer=../admin"))).toBeNull();
    expect(parseCheckoutQuery(qs("tier=monthly&featured=yes"))).toBeNull();
    expect(parseCheckoutQuery(qs("tier=monthly&cadence=daily"))).toBeNull();
  });

  it("honors the add-on only for Quarterly and above", () => {
    expect(includesFeatured({ tier: "annual", employerSlug: null, featured: true, cadence: "yearly" })).toBe(false);
    expect(includesFeatured({ tier: "quarterly", employerSlug: null, featured: true, cadence: "yearly" })).toBe(true);
  });
});

describe("buildCheckoutSessionParams", () => {
  const listing: CheckoutEmployer = { slug: "example-co", name: "Example Co", status: "basic" };

  it("asks a new employer for the organization name and references 'new'", () => {
    const params = buildCheckoutSessionParams({
      request: { tier: "monthly", employerSlug: null, featured: false, cadence: "yearly" },
      employer: null,
      tierPriceId: "price_test_monthly",
      featuredPriceId: null,
      origin: `${ORIGIN}/`,
    });
    expect(params).toMatchObject({
      mode: "subscription",
      line_items: [{ price: "price_test_monthly", quantity: 1 }],
      client_reference_id: "new",
      metadata: { tier: "monthly", employer_slug: "new", featured: "0", featured_cadence: "yearly" },
      subscription_data: { metadata: { tier: "monthly", employer_slug: "new", featured: "0" } },
      success_url: `${ORIGIN}/join/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${ORIGIN}/join`,
    });
    expect(params.custom_fields).toEqual([
      expect.objectContaining({ key: "organization", type: "text", optional: false, label: { type: "custom", custom: "Organization name" } }),
    ]);
    // Checkout collects the email itself.
    expect(params.customer_email).toBeUndefined();
    // Cards only, so checkout.session.completed always arrives paid.
    expect(params.allowed_payment_method_types).toEqual(["card"]);
  });

  it("references the claimed listing and adds the featured line item", () => {
    const params = buildCheckoutSessionParams({
      request: { tier: "quarterly", employerSlug: "example-co", featured: true, cadence: "monthly" },
      employer: listing,
      tierPriceId: "price_test_quarterly",
      featuredPriceId: "price_test_featured_monthly",
      origin: ORIGIN,
    });
    expect(params.client_reference_id).toBe("example-co");
    expect(params.custom_fields).toBeUndefined();
    expect(params.line_items).toEqual([
      { price: "price_test_quarterly", quantity: 1 },
      { price: "price_test_featured_monthly", quantity: 1 },
    ]);
    expect(params.metadata).toMatchObject({ employer_slug: "example-co", featured: "1", featured_cadence: "monthly" });
    const submit = params.custom_text?.submit;
    const message = submit && typeof submit === "object" ? submit.message : "";
    expect(message).toContain("Example Co");
    expect(message).not.toMatch(/!/);
  });

  it("drops the add-on for Annual", () => {
    const params = buildCheckoutSessionParams({
      request: { tier: "annual", employerSlug: null, featured: true, cadence: "yearly" },
      employer: null,
      tierPriceId: "price_test_annual",
      featuredPriceId: "price_test_featured_yearly",
      origin: ORIGIN,
    });
    expect(params.line_items).toHaveLength(1);
    expect(params.metadata?.featured).toBe("0");
  });
});

const LISTINGS = new Map<string, CheckoutEmployer>([
  ["basic-co", { slug: "basic-co", name: "Basic Co", status: "basic" }],
  ["member-co", { slug: "member-co", name: "Member Co", status: "member" }],
  ["lapsed-co", { slug: "lapsed-co", name: "Lapsed Co", status: "lapsed" }],
]);

describe("startCheckout", () => {
  function deps(over: Partial<CheckoutDeps> = {}): CheckoutDeps & { created: Stripe.Checkout.SessionCreateParams[] } {
    const created: Stripe.Checkout.SessionCreateParams[] = [];
    return {
      prices: TEST_PRICES,
      origin: ORIGIN,
      createSession: async (params) => {
        created.push(params);
        return { url: "https://checkout.stripe.test/c/pay/cs_test_1" };
      },
      findEmployer: async (slug) => LISTINGS.get(slug) ?? null,
      ...over,
      created,
    };
  }

  it("redirects to Stripe Checkout", async () => {
    const d = deps();
    expect(await startCheckout(qs("tier=monthly&employer=basic-co"), d)).toBe("https://checkout.stripe.test/c/pay/cs_test_1");
    expect(d.created[0]?.client_reference_id).toBe("basic-co");
    expect(await startCheckout(qs("tier=weekly&employer=lapsed-co"), d)).toContain("checkout.stripe.test");
  });

  it("goes back to /join?checkout=unavailable without Stripe or a Price id", async () => {
    expect(await startCheckout(qs("tier=monthly"), deps({ createSession: null }))).toBe(`${ORIGIN}/join?checkout=unavailable`);
    const noMonthly = { ...TEST_PRICES, tiers: { ...TEST_PRICES.tiers, monthly: null } };
    expect(await startCheckout(qs("tier=monthly&employer=basic-co"), deps({ prices: noMonthly }))).toBe(`${ORIGIN}/join?employer=basic-co&checkout=unavailable`);
    const noAddOn = { ...TEST_PRICES, featured: { monthly: null, yearly: null } };
    expect(await startCheckout(qs("tier=weekly&featured=1"), deps({ prices: noAddOn }))).toBe(`${ORIGIN}/join?checkout=unavailable`);
  });

  it("refuses bad input, unknown listings and listings that already have a member", async () => {
    expect(await startCheckout(qs("tier=gold"), deps())).toBe(`${ORIGIN}/join?checkout=invalid`);
    expect(await startCheckout(qs("tier=monthly&employer=nobody-co"), deps())).toBe(`${ORIGIN}/join?checkout=invalid`);
    expect(await startCheckout(qs("tier=monthly&employer=member-co"), deps())).toBe(`${ORIGIN}/join?employer=member-co&checkout=member`);
  });

  it("goes back with checkout=error when Stripe refuses", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing = deps({
      createSession: async () => {
        throw new Error("No such price");
      },
    });
    expect(await startCheckout(qs("tier=monthly"), failing)).toBe(`${ORIGIN}/join?checkout=error`);
    error.mockRestore();
  });
});

describe("summarizeCheckoutSession", () => {
  it("reads back what the welcome page needs", () => {
    expect(
      summarizeCheckoutSession({
        status: "complete",
        metadata: { tier: "quarterly", employer_slug: "example-co", featured: "1" },
        client_reference_id: "example-co",
        customer_details: { email: "hr@example.com" } as Stripe.Checkout.Session.CustomerDetails,
        customer_email: null,
      }),
    ).toEqual({ complete: true, tier: "quarterly", employerSlug: "example-co", isNewEmployer: false, email: "hr@example.com", featured: true });
  });
});
