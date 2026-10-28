import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/stripe", () => ({ hasStripe: false, getStripe: () => { throw new Error("no Stripe in tests"); } }));

const { getCheckoutGreeting, greetingFromSession } = await import("./checkout-greeting");

describe("greetingFromSession", () => {
  it("greets a new employer by the organization typed at checkout", () => {
    expect(
      greetingFromSession({
        id: "cs_test_abc",
        status: "complete",
        client_reference_id: "new",
        metadata: { tier: "monthly", employer_slug: "", featured: "0" },
        custom_fields: [{ key: "organization", label: { type: "custom", custom: "Organization" }, optional: false, type: "text", text: { value: " Oxnard Bakery " } }],
      } as unknown as Parameters<typeof greetingFromSession>[0]),
    ).toEqual({ sessionId: "cs_test_abc", complete: true, tier: "monthly", organization: "Oxnard Bakery", employerSlug: null });
  });

  it("carries the claimed listing and ignores a bad tier", () => {
    const g = greetingFromSession({
      id: "cs_test_def",
      status: "open",
      client_reference_id: "haas-automation",
      metadata: { tier: "gold" },
      custom_fields: [],
    } as unknown as Parameters<typeof greetingFromSession>[0]);
    expect(g).toMatchObject({ complete: false, tier: null, organization: null, employerSlug: "haas-automation" });
  });
});

describe("getCheckoutGreeting", () => {
  it("returns null without Stripe keys", async () => {
    await expect(getCheckoutGreeting("cs_test_a1b2c3d4e5f6g7")).resolves.toBeNull();
    await expect(getCheckoutGreeting(undefined)).resolves.toBeNull();
  });
});
