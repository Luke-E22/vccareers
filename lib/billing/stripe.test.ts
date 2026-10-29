/** getStripe's live-key guard: live keys only on the production deployment (lib/deploy.ts). */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

async function loadGetStripe(vars: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries({
    VCC_NETLIFY_CONTEXT: undefined,
    NETLIFY: undefined,
    VERCEL_ENV: undefined,
    ...vars,
  })) {
    vi.stubEnv(name, value);
  }
  return (await import("./stripe")).getStripe;
}

const LIVE = "sk_live_not_a_real_key";
const TEST = "sk_test_not_a_real_key";

afterEach(() => vi.unstubAllEnvs());

describe("getStripe", () => {
  it("accepts a live key on Netlify production", async () => {
    const getStripe = await loadGetStripe({ STRIPE_SECRET_KEY: LIVE, VCC_NETLIFY_CONTEXT: "production" });
    expect(() => getStripe()).not.toThrow();
  });

  it("refuses a live key on deploy previews and branch deploys", async () => {
    for (const context of ["deploy-preview", "branch-deploy", "dev"]) {
      const getStripe = await loadGetStripe({ STRIPE_SECRET_KEY: LIVE, VCC_NETLIFY_CONTEXT: context });
      expect(() => getStripe(), context).toThrow(/Refusing a live Stripe key outside production/);
    }
  });

  it("refuses a live key in a production build with no host context (next start, CI)", async () => {
    const getStripe = await loadGetStripe({ STRIPE_SECRET_KEY: LIVE, NODE_ENV: "production" });
    expect(() => getStripe()).toThrow(/Refusing a live Stripe key/);
  });

  it("keeps the Vercel fallback", async () => {
    const production = await loadGetStripe({ STRIPE_SECRET_KEY: LIVE, VERCEL_ENV: "production" });
    expect(() => production()).not.toThrow();
    const preview = await loadGetStripe({ STRIPE_SECRET_KEY: LIVE, VERCEL_ENV: "preview" });
    expect(() => preview()).toThrow(/Refusing a live Stripe key/);
  });

  it("accepts a test key everywhere, and says when no key is set", async () => {
    for (const vars of [{ VCC_NETLIFY_CONTEXT: "deploy-preview" }, { VCC_NETLIFY_CONTEXT: "production" }, {}]) {
      const getStripe = await loadGetStripe({ STRIPE_SECRET_KEY: TEST, ...vars });
      expect(() => getStripe()).not.toThrow();
    }
    const unset = await loadGetStripe({ STRIPE_SECRET_KEY: undefined, VCC_NETLIFY_CONTEXT: "production" });
    expect(() => unset()).toThrow(/Stripe is not configured/);
  });
});
