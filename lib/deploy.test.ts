import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CANONICAL_SITE_URL,
  DEV_SITE_URL,
  deployContext,
  deployTarget,
  deployUrlFromEnv,
  isProductionDeployment,
  pinnedSiteUrlFromEnv,
  readDeployEnv,
  searchIndexingAllowed,
  showsDevOnlyPages,
  siteUrlFromEnv,
  type DeployEnv,
} from "./deploy";

afterEach(() => vi.unstubAllEnvs());

describe("deployContext", () => {
  it("maps Netlify's CONTEXT", () => {
    expect(deployTarget({ CONTEXT: "production" })).toEqual({ context: "production", host: "netlify" });
    expect(deployTarget({ CONTEXT: "deploy-preview" })).toEqual({ context: "preview", host: "netlify" });
    expect(deployTarget({ CONTEXT: "branch-deploy" })).toEqual({ context: "preview", host: "netlify" });
    expect(deployTarget({ CONTEXT: "preview-server" })).toEqual({ context: "preview", host: "netlify" });
    expect(deployTarget({ CONTEXT: "dev" })).toEqual({ context: "development", host: "netlify" });
  });

  it("treats an unknown Netlify context as a preview, never production", () => {
    expect(deployTarget({ CONTEXT: "staging" })).toEqual({ context: "preview", host: "netlify" });
    expect(isProductionDeployment({ CONTEXT: "staging", NODE_ENV: "production" })).toBe(false);
  });

  it("prefers Netlify's CONTEXT over VERCEL_ENV and NODE_ENV", () => {
    expect(deployContext({ CONTEXT: "deploy-preview", VERCEL_ENV: "production", NODE_ENV: "production" })).toBe("preview");
    expect(deployContext({ CONTEXT: "production", VERCEL_ENV: "preview", NODE_ENV: "development" })).toBe("production");
  });

  it("falls back to VERCEL_ENV", () => {
    expect(deployTarget({ VERCEL_ENV: "production" })).toEqual({ context: "production", host: "vercel" });
    expect(deployTarget({ VERCEL_ENV: "preview", NODE_ENV: "production" })).toEqual({ context: "preview", host: "vercel" });
    expect(deployTarget({ VERCEL_ENV: "development" })).toEqual({ context: "development", host: "vercel" });
  });

  it("falls back to NODE_ENV: a production build without a host context is production", () => {
    expect(deployTarget({ NODE_ENV: "production" })).toEqual({ context: "production", host: null });
    expect(deployTarget({ NODE_ENV: "development" })).toEqual({ context: "development", host: null });
    expect(deployTarget({ NODE_ENV: "test" })).toEqual({ context: "development", host: null });
    expect(deployTarget({})).toEqual({ context: "development", host: null });
  });

  it("ignores blank values", () => {
    expect(deployTarget({ CONTEXT: "  ", VERCEL_ENV: "", NODE_ENV: "production" })).toEqual({ context: "production", host: null });
  });
});

describe("isProductionDeployment", () => {
  it("is true only on a host's production deployment", () => {
    expect(isProductionDeployment({ CONTEXT: "production" })).toBe(true);
    expect(isProductionDeployment({ VERCEL_ENV: "production" })).toBe(true);
    expect(isProductionDeployment({ CONTEXT: "deploy-preview", NODE_ENV: "production" })).toBe(false);
    expect(isProductionDeployment({ CONTEXT: "branch-deploy" })).toBe(false);
    expect(isProductionDeployment({ VERCEL_ENV: "preview" })).toBe(false);
  });

  it("is false for a production build run locally or in CI (next start)", () => {
    expect(isProductionDeployment({ NODE_ENV: "production" })).toBe(false);
    expect(isProductionDeployment({})).toBe(false);
  });
});

describe("searchIndexingAllowed", () => {
  // [env, allowed, case]
  const table: [DeployEnv, boolean, string][] = [
    [{ CONTEXT: "production", SEARCH_INDEXING: "on" }, true, "Netlify production, SEARCH_INDEXING=on"],
    [{ CONTEXT: "production" }, false, "Netlify production, no flag (before launch)"],
    [{ CONTEXT: "production", SEARCH_INDEXING: "off" }, false, "Netlify production, off"],
    [{ CONTEXT: "production", SEARCH_INDEXING: "true" }, false, "Netlify production, true is not on"],
    [{ CONTEXT: "production", SEARCH_INDEXING: "ON" }, false, "Netlify production, ON is not on"],
    [{ CONTEXT: "production", SEARCH_INDEXING: " on " }, true, "Netlify production, on with spaces"],
    [{ CONTEXT: "deploy-preview", SEARCH_INDEXING: "on" }, false, "deploy preview, even with the flag"],
    [{ CONTEXT: "deploy-preview" }, false, "deploy preview"],
    [{ CONTEXT: "branch-deploy", SEARCH_INDEXING: "on" }, false, "branch deploy, even with the flag"],
    [{ CONTEXT: "preview-server", SEARCH_INDEXING: "on" }, false, "preview server"],
    [{ CONTEXT: "staging", SEARCH_INDEXING: "on" }, false, "unknown Netlify context (a preview)"],
    [{ CONTEXT: "dev", SEARCH_INDEXING: "on" }, false, "netlify dev"],
    [{ NODE_ENV: "development", SEARCH_INDEXING: "on" }, false, "next dev"],
    [{ NODE_ENV: "test", SEARCH_INDEXING: "on" }, false, "vitest"],
    [{ NODE_ENV: "production", SEARCH_INDEXING: "on" }, true, "next start or CI with the flag"],
    [{ NODE_ENV: "production" }, false, "next start without the flag"],
    [{ VERCEL_ENV: "production", SEARCH_INDEXING: "on" }, true, "Vercel production with the flag"],
    [{ VERCEL_ENV: "production" }, false, "Vercel production without the flag"],
    [{ VERCEL_ENV: "preview", NODE_ENV: "production", SEARCH_INDEXING: "on" }, false, "Vercel preview"],
    [{ VERCEL_ENV: "development", SEARCH_INDEXING: "on" }, false, "Vercel development"],
    [{ CONTEXT: "deploy-preview", VERCEL_ENV: "production", NODE_ENV: "production", SEARCH_INDEXING: "on" }, false, "Netlify's context wins"],
    [{}, false, "nothing set"],
  ];

  it.each(table)("%j -> %s (%s)", (env, allowed) => {
    expect(searchIndexingAllowed(env)).toBe(allowed);
  });

  it("reads the build's copy first, then SEARCH_INDEXING", () => {
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
    vi.stubEnv("VCC_SEARCH_INDEXING", "");
    vi.stubEnv("SEARCH_INDEXING", "on");
    expect(readDeployEnv().SEARCH_INDEXING).toBe("on");
    expect(searchIndexingAllowed()).toBe(true);
    vi.stubEnv("VCC_SEARCH_INDEXING", "off");
    expect(searchIndexingAllowed()).toBe(false);
    vi.stubEnv("VCC_SEARCH_INDEXING", "on");
    vi.stubEnv("SEARCH_INDEXING", "");
    expect(searchIndexingAllowed()).toBe(true);
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "branch-deploy");
    expect(searchIndexingAllowed()).toBe(false);
  });
});

describe("showsDevOnlyPages", () => {
  it("shows them in development and on previews, never in production", () => {
    expect(showsDevOnlyPages("development")).toBe(true);
    expect(showsDevOnlyPages("preview")).toBe(true);
    expect(showsDevOnlyPages("production")).toBe(false);
    expect(showsDevOnlyPages(deployContext({ CONTEXT: "production" }))).toBe(false);
    expect(showsDevOnlyPages(deployContext({ NODE_ENV: "production" }))).toBe(false);
    expect(showsDevOnlyPages(deployContext({ CONTEXT: "deploy-preview", NODE_ENV: "production" }))).toBe(true);
  });
});

describe("siteUrlFromEnv", () => {
  const netlifyProduction: DeployEnv = {
    CONTEXT: "production",
    URL: "https://venturacountycareers.com",
    DEPLOY_PRIME_URL: "https://main--vccareer.netlify.app",
    NODE_ENV: "production",
  };
  const netlifyPreview: DeployEnv = {
    CONTEXT: "deploy-preview",
    URL: "https://venturacountycareers.com",
    DEPLOY_PRIME_URL: "https://deploy-preview-12--vccareer.netlify.app",
    NODE_ENV: "production",
  };

  it("uses NEXT_PUBLIC_SITE_URL first locally and in a production build with no host", () => {
    expect(siteUrlFromEnv({ NEXT_PUBLIC_SITE_URL: "http://localhost:3401" })).toBe("http://localhost:3401");
    expect(siteUrlFromEnv({ NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "http://localhost:3401" })).toBe("http://localhost:3401");
    expect(siteUrlFromEnv({ CONTEXT: "dev", NEXT_PUBLIC_SITE_URL: "http://localhost:8888/" })).toBe("http://localhost:8888");
    expect(siteUrlFromEnv({ NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com/some/path" })).toBe("https://venturacountycareers.com");
  });

  it("on a preview, uses the deploy's own address before NEXT_PUBLIC_SITE_URL (set for every context by default)", () => {
    expect(siteUrlFromEnv({ ...netlifyPreview, NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" })).toBe("https://deploy-preview-12--vccareer.netlify.app");
    expect(
      siteUrlFromEnv({ ...netlifyPreview, CONTEXT: "branch-deploy", DEPLOY_PRIME_URL: "https://feature--vccareer.netlify.app", NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" }),
    ).toBe("https://feature--vccareer.netlify.app");
    expect(siteUrlFromEnv({ VERCEL_ENV: "preview", VERCEL_URL: "vccareer-git-x.vercel.app", NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" })).toBe(
      "https://vccareer-git-x.vercel.app",
    );
    // Without its own address, the explicit value, then the dev default (never production's URL).
    expect(siteUrlFromEnv({ ...netlifyPreview, DEPLOY_PRIME_URL: undefined, NEXT_PUBLIC_SITE_URL: "https://staging.example.org" })).toBe(
      "https://staging.example.org",
    );
  });

  it("on a production deployment, ignores an http or localhost NEXT_PUBLIC_SITE_URL", () => {
    for (const bad of ["http://localhost:3400", "https://localhost:3400", "http://venturacountycareers.com", "https://127.0.0.1", "https://[::1]:3000", "https://app.localhost", "http://0.0.0.0:3000"]) {
      expect(siteUrlFromEnv({ ...netlifyProduction, NEXT_PUBLIC_SITE_URL: bad }), bad).toBe("https://venturacountycareers.com");
      expect(siteUrlFromEnv({ CONTEXT: "production", URL: "https://vccareer.netlify.app", NEXT_PUBLIC_SITE_URL: bad }), bad).toBe(CANONICAL_SITE_URL);
      expect(siteUrlFromEnv({ VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: bad }), bad).toBe(CANONICAL_SITE_URL);
    }
    expect(siteUrlFromEnv({ ...netlifyProduction, NEXT_PUBLIC_SITE_URL: "https://www.venturacountycareers.com/" })).toBe("https://www.venturacountycareers.com");
  });

  it("ignores a NEXT_PUBLIC_SITE_URL that is not an http(s) URL", () => {
    expect(siteUrlFromEnv({ ...netlifyProduction, NEXT_PUBLIC_SITE_URL: "venturacountycareers.com" })).toBe("https://venturacountycareers.com");
    expect(siteUrlFromEnv({ NEXT_PUBLIC_SITE_URL: "  " })).toBe(DEV_SITE_URL);
  });

  it("is Netlify's URL in production only when it is a custom domain, and DEPLOY_PRIME_URL on previews", () => {
    expect(siteUrlFromEnv(netlifyProduction)).toBe("https://venturacountycareers.com");
    expect(siteUrlFromEnv({ ...netlifyProduction, URL: "https://www.venturacountycareers.com/" })).toBe("https://www.venturacountycareers.com");
    // Until the custom domain is primary (and a redeploy picks it up), URL is the .netlify.app address.
    expect(siteUrlFromEnv({ ...netlifyProduction, URL: "https://vccareer.netlify.app/" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv({ ...netlifyProduction, URL: "http://venturacountycareers.com" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv(netlifyPreview)).toBe("https://deploy-preview-12--vccareer.netlify.app");
    expect(siteUrlFromEnv({ ...netlifyPreview, CONTEXT: "branch-deploy", DEPLOY_PRIME_URL: "https://feature--vccareer.netlify.app" })).toBe(
      "https://feature--vccareer.netlify.app",
    );
    // A preview without its own address falls back to the dev default, not to production.
    expect(siteUrlFromEnv({ ...netlifyPreview, DEPLOY_PRIME_URL: undefined })).toBe(DEV_SITE_URL);
  });

  it("keeps the Vercel fallbacks", () => {
    expect(siteUrlFromEnv({ VERCEL_ENV: "production", VERCEL_URL: "vccareer-abc.vercel.app" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv({ VERCEL_ENV: "preview", VERCEL_URL: "vccareer-git-x.vercel.app" })).toBe("https://vccareer-git-x.vercel.app");
    expect(siteUrlFromEnv({ VERCEL_ENV: "preview", VERCEL_URL: "bad/host" })).toBe(DEV_SITE_URL);
  });

  it("is https://venturacountycareers.com in production without any URL, and the dev server otherwise", () => {
    expect(siteUrlFromEnv({ CONTEXT: "production" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv({ CONTEXT: "production", URL: "not a url" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv({ NODE_ENV: "production" })).toBe(CANONICAL_SITE_URL);
    expect(siteUrlFromEnv({ NODE_ENV: "development" })).toBe(DEV_SITE_URL);
    expect(siteUrlFromEnv({ CONTEXT: "dev", URL: "http://localhost:8888" })).toBe(DEV_SITE_URL);
    expect(siteUrlFromEnv({})).toBe(DEV_SITE_URL);
  });

  it("pinnedSiteUrlFromEnv: the checked site URL on a production deployment, nothing elsewhere", () => {
    expect(pinnedSiteUrlFromEnv(netlifyProduction)).toBe("https://venturacountycareers.com");
    expect(pinnedSiteUrlFromEnv({ ...netlifyProduction, NEXT_PUBLIC_SITE_URL: "http://localhost:3400" })).toBe("https://venturacountycareers.com");
    expect(pinnedSiteUrlFromEnv({ CONTEXT: "production", URL: "https://vccareer.netlify.app" })).toBe(CANONICAL_SITE_URL);
    expect(pinnedSiteUrlFromEnv({ VERCEL_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" })).toBe("https://venturacountycareers.com");
    // Previews and local runs use the request's own host (the PKCE cookie lives there).
    expect(pinnedSiteUrlFromEnv({ ...netlifyPreview, NEXT_PUBLIC_SITE_URL: "https://venturacountycareers.com" })).toBeUndefined();
    expect(pinnedSiteUrlFromEnv({ CONTEXT: "branch-deploy" })).toBeUndefined();
    expect(pinnedSiteUrlFromEnv({ NODE_ENV: "production", NEXT_PUBLIC_SITE_URL: "http://localhost:3401" })).toBeUndefined();
    expect(pinnedSiteUrlFromEnv({ NODE_ENV: "development", NEXT_PUBLIC_SITE_URL: "http://localhost:3400" })).toBeUndefined();
  });

  it("deployUrlFromEnv gives only the host's own address", () => {
    expect(deployUrlFromEnv(netlifyProduction)).toBe("https://venturacountycareers.com");
    expect(deployUrlFromEnv(netlifyPreview)).toBe("https://deploy-preview-12--vccareer.netlify.app");
    expect(deployUrlFromEnv({ VERCEL_ENV: "production", VERCEL_URL: "x.vercel.app" })).toBeUndefined();
    expect(deployUrlFromEnv({ NODE_ENV: "production" })).toBeUndefined();
  });
});

describe("readDeployEnv", () => {
  it("reads the build-time copies next.config.ts writes in", () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "deploy-preview");
    vi.stubEnv("VCC_NETLIFY_URL", "https://venturacountycareers.com");
    vi.stubEnv("VCC_NETLIFY_DEPLOY_PRIME_URL", "https://deploy-preview-3--vccareer.netlify.app");
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("CONTEXT", "");
    expect(readDeployEnv()).toMatchObject({
      CONTEXT: "deploy-preview",
      URL: "https://venturacountycareers.com",
      DEPLOY_PRIME_URL: "https://deploy-preview-3--vccareer.netlify.app",
    });
    expect(deployContext()).toBe("preview");
    expect(siteUrlFromEnv()).toBe("https://deploy-preview-3--vccareer.netlify.app");
  });

  it("reads Netlify's own names only during a Netlify build (NETLIFY=true)", () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "");
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("URL", "https://venturacountycareers.com");
    vi.stubEnv("NETLIFY", "");
    expect(readDeployEnv().CONTEXT).toBeUndefined();
    expect(readDeployEnv().URL).toBeUndefined();
    vi.stubEnv("NETLIFY", "true");
    expect(readDeployEnv().CONTEXT).toBe("production");
    expect(readDeployEnv().URL).toBe("https://venturacountycareers.com");
    expect(isProductionDeployment()).toBe(true);
  });
});
