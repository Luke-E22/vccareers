import { afterEach, describe, expect, it, vi } from "vitest";

/** lib/env.ts reads the environment once, at import; each case loads a fresh copy. */
async function loadEnv(vars: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  return import("./env");
}

async function loadSiteUrl(vars: Record<string, string | undefined>): Promise<string> {
  return (await loadEnv(vars)).siteUrl;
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
  it("is NEXT_PUBLIC_SITE_URL when set, locally and in production", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "http://localhost:3401" })).toBe("http://localhost:3401");
    expect(await loadSiteUrl({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "https://www.venturacountycareers.com", VCC_NETLIFY_CONTEXT: "production" })).toBe(
      "https://www.venturacountycareers.com",
    );
    // A preview without its own address still uses it rather than the dev default.
    expect(await loadSiteUrl({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com", VCC_NETLIFY_CONTEXT: "deploy-preview" })).toBe(
      "https://venturacountycareers.com",
    );
  });

  it("on Netlify production, ignores the .env.example localhost value", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "http://localhost:3400", VCC_NETLIFY_CONTEXT: "production" })).toBe(
      "https://venturacountycareers.com",
    );
    expect(
      await loadSiteUrl({
        ...NO_HOST,
        NEXT_PUBLIC_SITE_URL: "http://localhost:3400",
        VCC_NETLIFY_CONTEXT: "production",
        VCC_NETLIFY_URL: "https://vccareer.netlify.app",
      }),
    ).toBe("https://venturacountycareers.com");
  });

  it("on a deploy preview, is the preview's address even when NEXT_PUBLIC_SITE_URL is set for every context", async () => {
    expect(
      await loadSiteUrl({
        ...NO_HOST,
        NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com",
        VCC_NETLIFY_CONTEXT: "deploy-preview",
        VCC_NETLIFY_DEPLOY_PRIME_URL: "https://deploy-preview-7--vccareer.netlify.app",
      }),
    ).toBe("https://deploy-preview-7--vccareer.netlify.app");
  });

  it("is Netlify's main URL in production, never localhost", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production", VCC_NETLIFY_URL: "https://venturacountycareers.com" })).toBe(
      "https://venturacountycareers.com",
    );
    expect(await loadSiteUrl({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production" })).toBe("https://venturacountycareers.com");
  });

  it("is the deploy's own address on a Netlify deploy preview", async () => {
    expect(
      await loadSiteUrl({
        ...NO_HOST,
        VCC_NETLIFY_CONTEXT: "deploy-preview",
        VCC_NETLIFY_URL: "https://venturacountycareers.com",
        VCC_NETLIFY_DEPLOY_PRIME_URL: "https://deploy-preview-7--vccareer.netlify.app",
      }),
    ).toBe("https://deploy-preview-7--vccareer.netlify.app");
  });

  it("keeps the Vercel fallbacks, and the dev server locally", async () => {
    expect(await loadSiteUrl({ ...NO_HOST, VERCEL_ENV: "production", VERCEL_URL: "vccareer-abc.vercel.app" })).toBe("https://venturacountycareers.com");
    expect(await loadSiteUrl({ ...NO_HOST, VERCEL_ENV: "preview", VERCEL_URL: "vccareer-git-x.vercel.app" })).toBe(
      "https://vccareer-git-x.vercel.app",
    );
    expect(await loadSiteUrl(NO_HOST)).toBe("http://localhost:3400");
  });
});

describe("pinnedSiteUrl (the sign-in action and /join/checkout)", () => {
  it("is the checked site URL on Netlify production", async () => {
    expect((await loadEnv({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production", NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" })).pinnedSiteUrl).toBe(
      "https://venturacountycareers.com",
    );
    expect((await loadEnv({ ...NO_HOST, VCC_NETLIFY_CONTEXT: "production", NEXT_PUBLIC_SITE_URL: "http://localhost:3400" })).pinnedSiteUrl).toBe(
      "https://venturacountycareers.com",
    );
  });

  it("is undefined on previews and locally, so the request's own host is used", async () => {
    const preview = await loadEnv({
      ...NO_HOST,
      VCC_NETLIFY_CONTEXT: "deploy-preview",
      VCC_NETLIFY_DEPLOY_PRIME_URL: "https://deploy-preview-7--vccareer.netlify.app",
      NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com",
    });
    expect(preview.pinnedSiteUrl).toBeUndefined();
    expect(preview.siteUrl).toBe("https://deploy-preview-7--vccareer.netlify.app");
    expect((await loadEnv({ ...NO_HOST, NEXT_PUBLIC_SITE_URL: "http://localhost:3401" })).pinnedSiteUrl).toBeUndefined();
  });
});
