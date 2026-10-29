/** The /styleguide gate (lib/deploy.ts showsDevOnlyPages): a 404 in production, shown on previews and in development. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import StyleguidePage from "./page";

function stub(vars: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries({ VCC_NETLIFY_CONTEXT: undefined, NETLIFY: undefined, VERCEL_ENV: undefined, ...vars })) {
    vi.stubEnv(name, value);
  }
}

afterEach(() => vi.unstubAllEnvs());

describe("/styleguide", () => {
  it("is a 404 on Netlify production", () => {
    stub({ VCC_NETLIFY_CONTEXT: "production", NODE_ENV: "production" });
    expect(() => StyleguidePage()).toThrow("NEXT_NOT_FOUND");
  });

  it("is a 404 in a production build with no host context (next start)", () => {
    stub({ NODE_ENV: "production" });
    expect(() => StyleguidePage()).toThrow("NEXT_NOT_FOUND");
  });

  it("is a 404 on Vercel production (fallback)", () => {
    stub({ VERCEL_ENV: "production" });
    expect(() => StyleguidePage()).toThrow("NEXT_NOT_FOUND");
  });

  it("renders on deploy previews, branch deploys and in development", () => {
    for (const vars of [
      { VCC_NETLIFY_CONTEXT: "deploy-preview", NODE_ENV: "production" },
      { VCC_NETLIFY_CONTEXT: "branch-deploy", NODE_ENV: "production" },
      { NODE_ENV: "development" },
    ]) {
      stub(vars);
      expect(() => StyleguidePage(), JSON.stringify(vars)).not.toThrow();
    }
  });
});
