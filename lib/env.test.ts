import { afterEach, describe, expect, it, vi } from "vitest";

/** lib/env.ts reads the environment once, at import; each case loads a fresh copy. */
async function loadSiteUrl(vars: Record<string, string | undefined>): Promise<string> {
  vi.resetModules();
  for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  return (await import("./env")).siteUrl;
}

const NO_HOST = {
  NEXT_PUBLIC_SITE_URL: undefined,
  VCC_NETLIFY_CONTEXT: undefined,
  VCC_NETLIFY_URL: undefined,
  VCC_NETLIFY_DEPLOY_PRIME_URL: undefined,
  NETLIFY: undefined,
  VERCEL_ENV: undefined,
  VERCEL_URL: undefined,
};

afterEach(() => vi.unstubAllEnvs());

describe("siteUrl", () => {
  it("is NEXT_PUBLIC_SITE_URL when set", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "https://vccareer.com", VCC_NETLIFY_CONTEXT: "deploy-preview" })).toBe(
      "https://vccareer.com",
    );
  });

  it("is Netlify's main URL in production, never localhost", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production", VCC_NETLIFY_URL: "https://vccareer.com" })).toBe(
      "https://vccareer.com",
    );
    expect(await loadSiteUrl({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production" })).toBe("https://vccareer.com");
  });

  it("is the deploy's own address on a Netlify deploy preview", async () => {
    expect(
      await loadSiteUrl({
        ...NO_HOST,
        VCC_NETLIFY_CONTEXT: "deploy-preview",
        VCC_NETLIFY_URL: "https://vccareer.com",
        VCC_NETLIFY_DEPLOY_PRIME_URL: "https://deploy-preview-7--vccareer.netlify.app",
      }),
    ).toBe("https://deploy-preview-7--vccareer.netlify.app");
  });

  it("keeps the Vercel fallbacks, and the dev server locally", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, VERCEL_ENV: "production", VERCEL_URL: "vccareer-abc.vercel.app" })).toBe("https://vccareer.com");
    expect(await loadSiteUrl({ ...NO_HOST, VERCEL_ENV: "preview", VERCEL_URL: "vccareer-git-x.vercel.app" })).toBe(
      "https://vccareer-git-x.vercel.app",
    );
    expect(await loadSiteUrl(NO_HOST)).toBe("http://localhost:3400");
  });
});
