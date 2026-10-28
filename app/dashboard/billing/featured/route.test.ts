/**
 * POST /dashboard/billing/featured with the session, Stripe and data mocked: the same-site check,
 * the owner and demo guards, the add-on rules, and the single subscription item it adds.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TEST_PRICES } from "@/lib/billing/__fixtures__/stripe";

const state = vi.hoisted(() => ({
  check: null as unknown,
  placement: null as { status: "active" | "paused" | "ended" } | null,
  items: [] as { id: string; price: { id: string; metadata: Record<string, string> } }[],
  createItem: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  DEMO_WRITE_ERROR: "demo",
  OWNER_ONLY_ERROR: "owner-only",
  employerForWrite: vi.fn(async () => state.check),
}));
vi.mock("@/lib/billing/prices", () => ({ priceIdConfig: () => TEST_PRICES }));
vi.mock("@/lib/billing/stripe", () => ({
  hasStripe: true,
  getStripe: () => ({
    subscriptions: { retrieve: async (id: string) => ({ id, status: "active", items: { data: state.items } }) },
    subscriptionItems: { create: state.createItem },
  }),
}));
vi.mock("@/lib/data/memberships", () => ({ getFeaturedPlacementForEmployer: vi.fn(async () => state.placement) }));
vi.mock("@/lib/rate-limit", () => ({ allowRequest: vi.fn(async () => true), hashKeyPart: vi.fn(async () => "hash") }));

import { POST } from "./route";

const ORIGIN = "http://localhost:3451";

function owner(over: { tier?: string; claimPending?: boolean; subscription?: string | null } = {}) {
  return {
    ok: true,
    context: {
      user: { id: "user-1", email: "owner@example.com" },
      role: "owner",
      demo: false,
      employer: { id: "emp-1", slug: "example-co", name: "Example Co", claimPending: over.claimPending ?? false },
      membership: {
        tier: over.tier ?? "monthly",
        status: "active",
        stripeSubscriptionId: over.subscription === undefined ? "sub_test_1" : over.subscription,
      },
    },
  };
}

function post(body: string, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded", host: "localhost:3451" };
  if (origin) headers.origin = origin;
  return new NextRequest(`${ORIGIN}/dashboard/billing/featured`, { method: "POST", body, headers });
}

function billingParam(response: Response): string | null {
  return new URL(response.headers.get("location")!).searchParams.get("billing");
}

beforeEach(() => {
  state.check = owner();
  state.placement = null;
  state.items = [{ id: "si_tier", price: { id: TEST_PRICES.tiers.monthly!, metadata: {} } }];
  state.createItem.mockReset().mockResolvedValue({ id: "si_test_new" });
});

describe("POST /dashboard/billing/featured", () => {
  it("adds the monthly add-on to the owner's subscription and goes back with featured-added", async () => {
    const response = await POST(post("cadence=monthly"));
    expect(response.status).toBe(303);
    expect(billingParam(response)).toBe("featured-added");
    expect(state.createItem).toHaveBeenCalledTimes(1);
    expect(state.createItem.mock.calls[0]![0]).toMatchObject({ subscription: "sub_test_1", price: TEST_PRICES.featured.monthly, quantity: 1 });
  });

  it("refuses a cross-site post", async () => {
    expect((await POST(post("cadence=monthly", "https://evil.example"))).status).toBe(403);
    expect(state.createItem).not.toHaveBeenCalled();
  });

  it("sends demo mode, editors and signed-out users away without touching Stripe", async () => {
    state.check = { ok: false, error: "demo" };
    expect(billingParam(await POST(post("cadence=monthly")))).toBe("demo");
    state.check = { ok: false, error: "owner-only" };
    expect(billingParam(await POST(post("cadence=monthly")))).toBe("owner-only");
    state.check = { ok: false, error: "signed out" };
    const signedOut = await POST(post("cadence=monthly"));
    expect(new URL(signedOut.headers.get("location")!).pathname).toBe("/sign-in");
    expect(state.createItem).not.toHaveBeenCalled();
  });

  it("refuses Annual, a pending claim, a live placement, a bad cadence and an item already there", async () => {
    state.check = owner({ tier: "annual" });
    expect(billingParam(await POST(post("cadence=monthly")))).toBe("featured-tier");
    state.check = owner({ claimPending: true });
    expect(billingParam(await POST(post("cadence=monthly")))).toBe("featured-claim-pending");
    state.check = owner();
    state.placement = { status: "active" };
    expect(billingParam(await POST(post("cadence=yearly")))).toBe("featured-already");
    state.placement = null;
    expect(billingParam(await POST(post("cadence=weekly")))).toBe("featured-invalid");
    state.items.push({ id: "si_feat", price: { id: TEST_PRICES.featured.yearly!, metadata: {} } });
    expect(billingParam(await POST(post("cadence=monthly")))).toBe("featured-already");
    expect(state.createItem).not.toHaveBeenCalled();
  });
});
