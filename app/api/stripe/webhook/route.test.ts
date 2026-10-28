import { afterEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

vi.mock("server-only", () => ({}));

const SECRET = "whsec_test_route_secret";

async function loadRoute(webhookSecret: string | undefined) {
  vi.resetModules();
  vi.doMock("@/lib/env", async (importOriginal) => {
    const original = await importOriginal<typeof import("@/lib/env")>();
    return {
      ...original,
      hasSupabase: false,
      env: { ...original.env, STRIPE_WEBHOOK_SECRET: webhookSecret, NEXT_PUBLIC_SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined },
    };
  });
  return import("./route");
}

afterEach(() => {
  vi.doUnmock("@/lib/env");
});

const payload = JSON.stringify({ id: "evt_test_route", object: "event", type: "customer.subscription.updated", data: { object: { id: "sub_test" } } });

function post(body: string, signature?: string) {
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    body,
    headers: signature ? { "stripe-signature": signature } : {},
  });
}

describe("POST /api/stripe/webhook", () => {
  it("rejects a bad or missing signature with 400", async () => {
    const { POST } = await loadRoute(SECRET);
    expect((await POST(post(payload))).status).toBe(400);
    const wrong = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_not_ours" });
    const res = await POST(post(payload, wrong));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid signature" });
  });

  it("answers 503 when no webhook secret is configured", async () => {
    const { POST } = await loadRoute(undefined);
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect((await POST(post(payload, signature))).status).toBe(503);
  });

  it("verifies a good signature, then answers 503 while the database is not configured (Stripe retries)", async () => {
    const { POST } = await loadRoute(SECRET);
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    const res = await POST(post(payload, signature));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "billing not configured" });
  });
});
