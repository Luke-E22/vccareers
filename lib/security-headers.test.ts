import { afterEach, describe, expect, it, vi } from "vitest";
import { NOINDEX_RULE, SECURITY_HEADERS, responseHeaders } from "./security-headers";

function headersFor(source: string): Record<string, string> {
  return Object.fromEntries(SECURITY_HEADERS.filter((r) => r.source === source).flatMap((r) => r.headers.map((h) => [h.key, h.value])));
}

/** next.config.ts decides at import (build time); each case loads a fresh copy under its own variables. */
async function configHeaders(vars: Record<string, string>) {
  vi.resetModules();
  for (const name of ["VCC_NETLIFY_CONTEXT", "VCC_SEARCH_INDEXING", "SEARCH_INDEXING", "NETLIFY", "CONTEXT", "URL", "DEPLOY_PRIME_URL", "VERCEL_ENV"]) {
    vi.stubEnv(name, "");
  }
  for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  const config = (await import("@/next.config")).default;
  return { headers: await config.headers?.(), env: config.env };
}

afterEach(() => vi.unstubAllEnvs());

describe("security headers", () => {
  it("send only the origin as referrer by default, and nothing from pages with ids or tokens in the URL", () => {
    expect(headersFor("/:path*")).toEqual({ "Referrer-Policy": "strict-origin-when-cross-origin", "X-Content-Type-Options": "nosniff" });
    for (const source of ["/quiz/results/:path*", "/auth/:path*", "/newsletter/:path*", "/join/welcome", "/sign-in", "/s/:path*"]) {
      expect(headersFor(source), source).toEqual({ "Referrer-Policy": "no-referrer" });
    }
    // The stricter rules come after the default, so they win where both match.
    const order = SECURITY_HEADERS.map((r) => r.source);
    expect(order[0]).toBe("/:path*");
  });

  it("send only the origin, even to our own pages, from admin, the dashboard and the search pages", () => {
    for (const source of ["/admin/:path*", "/dashboard/:path*", "/directory", "/directory/government", "/directory/government/search", "/join"]) {
      expect(SECURITY_HEADERS.find((r) => r.source === source && r.headers.some((h) => h.key === "Referrer-Policy"))?.headers, source).toEqual([
        { key: "Referrer-Policy", value: "strict-origin" },
      ]);
    }
    // Never no-referrer there: a form posted from such a page sends Origin: null, which the billing
    // routes' Origin check (app/dashboard/billing/*) refuses.
    const referrerOn = (source: string) =>
      SECURITY_HEADERS.filter((r) => r.source === source)
        .flatMap((r) => r.headers)
        .filter((h) => h.key === "Referrer-Policy")
        .map((h) => h.value);
    for (const source of ["/admin", "/admin/:path*", "/dashboard", "/dashboard/:path*"]) {
      expect(referrerOn(source), source).toEqual(["strict-origin"]);
    }
    // After the site-wide default, so they win.
    const order = SECURITY_HEADERS.map((r) => r.source);
    expect(order.indexOf("/dashboard/:path*")).toBeGreaterThan(order.indexOf("/:path*"));
  });

  it("keep admin and the dashboard out of other sites' frames", () => {
    const frameRules = (source: string) =>
      Object.fromEntries(
        SECURITY_HEADERS.filter((r) => r.source === source)
          .flatMap((r) => r.headers)
          .filter((h) => h.key !== "Referrer-Policy")
          .map((h) => [h.key, h.value]),
      );
    for (const source of ["/admin", "/admin/:path*", "/dashboard", "/dashboard/:path*"]) {
      expect(frameRules(source), source).toEqual({ "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'" });
    }
  });

  it("put the noindex rule first only while search indexing is not allowed", () => {
    expect(NOINDEX_RULE).toEqual({ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] });
    expect(responseHeaders({ indexingAllowed: false })).toEqual([NOINDEX_RULE, ...SECURITY_HEADERS]);
    expect(responseHeaders({ indexingAllowed: true })).toEqual([...SECURITY_HEADERS]);
    expect(responseHeaders({ indexingAllowed: true }).some((r) => r.headers.some((h) => h.key === "X-Robots-Tag"))).toBe(false);
  });
});

describe("next.config.ts headers and the pre-launch switch", () => {
  it("Netlify production with SEARCH_INDEXING=on: the security headers only, and the flag written in", async () => {
    const { headers, env } = await configHeaders({ NETLIFY: "true", CONTEXT: "production", SEARCH_INDEXING: "on" });
    expect(headers).toEqual(responseHeaders({ indexingAllowed: true }));
    expect(env).toMatchObject({ VCC_NETLIFY_CONTEXT: "production", VCC_SEARCH_INDEXING: "on" });
  });

  it("Netlify production before launch (no flag, or not exactly on): noindex on every path", async () => {
    for (const flag of ["", "true", "1", "ON", "yes"]) {
      const { headers, env } = await configHeaders({ NETLIFY: "true", CONTEXT: "production", SEARCH_INDEXING: flag });
      expect(headers?.[0], flag).toEqual(NOINDEX_RULE);
      expect(headers, flag).toEqual(responseHeaders({ indexingAllowed: false }));
      expect(env?.VCC_SEARCH_INDEXING, flag).toBe("off");
    }
  });

  it("deploy previews and branch deploys: noindex even with the flag", async () => {
    for (const context of ["deploy-preview", "branch-deploy"]) {
      const { headers } = await configHeaders({ NETLIFY: "true", CONTEXT: context, SEARCH_INDEXING: "on" });
      expect(headers?.[0], context).toEqual(NOINDEX_RULE);
    }
  });

  it("next dev: noindex; next start follows the flag", async () => {
    // Vitest's NODE_ENV is "test", which counts as development.
    expect((await configHeaders({ SEARCH_INDEXING: "on" })).headers?.[0]).toEqual(NOINDEX_RULE);
    expect((await configHeaders({ NODE_ENV: "production" })).headers?.[0]).toEqual(NOINDEX_RULE);
    expect((await configHeaders({ NODE_ENV: "production", SEARCH_INDEXING: "on" })).headers).toEqual(responseHeaders({ indexingAllowed: true }));
  });
});
