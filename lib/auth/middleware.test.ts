/**
 * middleware.ts: the matcher stays off public pages, and the redirect and cookie rules hold with
 * and without Supabase. @supabase/ssr is mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  refreshed: [] as { name: string; value: string; options: Record<string, unknown> }[],
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    { cookies }: { cookies: { setAll: (c: typeof auth.refreshed, h: Record<string, string>) => void } },
  ) => ({
    auth: {
      getUser: async () => {
        if (auth.refreshed.length > 0) cookies.setAll(auth.refreshed, { "Cache-Control": "private, no-store" });
        return { data: { user: auth.user }, error: null };
      },
    },
  }),
}));

import { config, middleware } from "@/middleware";

const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

function request(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3451${path}`, { headers: cookie ? { cookie } : {} });
}

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie();
}

beforeEach(() => {
  auth.user = null;
  auth.refreshed = [];
  vi.unstubAllEnvs();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("VCC_NETLIFY_CONTEXT", "");
});

afterEach(() => vi.unstubAllEnvs());

describe("matcher", () => {
  it("leaves every public page, API route and static file untouched", () => {
    for (const url of [
      "/",
      "/quiz",
      "/quiz/results/6f1c2c8e-0000-4000-8000-000000000000",
      "/quiz/careers/registered-nurse",
      "/directory",
      "/directory/curri",
      "/directory/industries/healthcare",
      "/news",
      "/news/some-post",
      "/join",
      "/join/checkout?tier=monthly",
      "/about",
      "/about/featured",
      "/contact",
      "/privacy",
      "/sign-in",
      "/sign-in?next=/dashboard",
      "/s/oxnard-high",
      "/api/events",
      "/api/stripe/webhook",
      "/api/cron/lapse",
      "/sitemap.xml",
      "/robots.txt",
      "/_next/static/chunks/main.js",
      "/brand/vc-careers-mark.svg",
      "/styleguide",
      "/dashboards",
      "/administrator",
      "/join/welcomes",
    ]) {
      expect(matches(url), url).toBe(false);
    }
  });

  it("runs on the signed-in areas and the auth routes", () => {
    for (const url of [
      "/dashboard",
      "/dashboard/posts/new",
      "/dashboard/posts/123",
      "/admin",
      "/admin/employers",
      "/auth/callback?code=abc",
      "/auth/sign-out",
      "/join/welcome?session_id=cs_test_123",
    ]) {
      expect(matches(url), url).toBe(true);
    }
  });
});

describe("without Supabase", () => {
  it("passes through in demo mode and records the path for requireEmployer", async () => {
    const response = await middleware(request("/dashboard/posts/new?type=event"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-request-x-vcc-pathname")).toBe("/dashboard/posts/new?type=event");
  });

  it("sends /dashboard and /admin to sign-in in production, where nobody can be signed in", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const dashboard = await middleware(request("/dashboard/posts/new"));
    expect(dashboard.status).toBe(307);
    expect(new URL(dashboard.headers.get("location")!).pathname + new URL(dashboard.headers.get("location")!).search).toBe(
      "/sign-in?next=%2Fdashboard%2Fposts%2Fnew",
    );
    const admin = await middleware(request("/admin"));
    expect(admin.headers.get("location")).toContain("/sign-in?next=%2Fadmin");
    const welcome = await middleware(request("/join/welcome?session_id=cs_test_1"));
    expect(welcome.headers.get("location")).toBeNull();
  });

  it("does the same on Netlify production, whose context next.config.ts writes in at build time", async () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
    vi.stubEnv("VCC_DEMO_MODE", "1");
    const dashboard = await middleware(request("/dashboard"));
    expect(dashboard.status).toBe(307);
    expect(dashboard.headers.get("location")).toContain("/sign-in?next=%2Fdashboard");
  });

  it("passes through on a Netlify deploy preview (demo mode)", async () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "deploy-preview");
    const response = await middleware(request("/admin"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});

describe("with Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key");
  });

  it("redirects a signed-out visitor to sign-in with next, clearing a stale hint", async () => {
    const response = await middleware(request("/dashboard/posts/new?type=event", "vcc_employer=1"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/dashboard/posts/new?type=event");
    expect(setCookies(response).some((c) => /^vcc_employer=;/.test(c) && /Max-Age=0/i.test(c))).toBe(true);
  });

  it("redirects in preview too: demo mode is only for projects without Supabase", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const response = await middleware(request("/admin/employers"));
    expect(response.headers.get("location")).toContain("/sign-in?next=%2Fadmin%2Femployers");
  });

  it("does not redirect from /join/welcome or /auth when signed out", async () => {
    for (const path of ["/join/welcome?session_id=cs_test_1", "/auth/callback?code=abc"]) {
      const response = await middleware(request(path));
      expect(response.headers.get("location"), path).toBeNull();
      expect(response.status).toBe(200);
    }
  });

  it("lets a signed-in user through, renews the hint and forwards refreshed session cookies", async () => {
    auth.user = { id: "user-1" };
    auth.refreshed = [{ name: "sb-project-auth-token", value: "new-token", options: { path: "/", httpOnly: true } }];
    const response = await middleware(request("/dashboard", "vcc_employer=1; sb-project-auth-token=old"));
    expect(response.headers.get("location")).toBeNull();
    const cookies = setCookies(response);
    expect(cookies.some((c) => c.startsWith("sb-project-auth-token=new-token"))).toBe(true);
    expect(cookies.some((c) => c.startsWith("vcc_employer=1") && /Max-Age=2592000/i.test(c))).toBe(true);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-middleware-request-x-vcc-pathname")).toBe("/dashboard");
  });

  it("keeps refreshed or cleared session cookies on the sign-in redirect", async () => {
    auth.refreshed = [{ name: "sb-project-auth-token", value: "", options: { path: "/", maxAge: 0 } }];
    const response = await middleware(request("/dashboard", "sb-project-auth-token=expired"));
    expect(response.headers.get("location")).toContain("/sign-in");
    expect(setCookies(response).some((c) => c.startsWith("sb-project-auth-token=;"))).toBe(true);
  });
});
