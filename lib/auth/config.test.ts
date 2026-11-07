import { describe, expect, it } from "vitest";
import { deployTarget, type DeployEnv } from "@/lib/deploy";
import {
  DEFAULT_NEXT,
  authCallbackUrl,
  employerHintCookieOptions,
  hasEmployerHint,
  isAdminEmail,
  isAuthLinkType,
  isDemoMode,
  parseAdminEmails,
  requiresSignIn,
  resolveOrigin,
  safeNextPath,
  signInPath,
} from "./config";

describe("parseAdminEmails", () => {
  it("splits on commas, semicolons and whitespace, trims and lowercases", () => {
    expect(parseAdminEmails(" Luke@VenturaCountyCareers.com, ops@venturacountycareers.com ;\n team@example.org  ")).toEqual([
      "luke@venturacountycareers.com",
      "ops@venturacountycareers.com",
      "team@example.org",
    ]);
  });

  it("drops blanks, duplicates and entries that are not addresses", () => {
    expect(parseAdminEmails("a@x.com,,A@X.COM, not-an-email, @x.com, b@, c@d")).toEqual(["a@x.com"]);
  });

  it("is empty for a missing or blank variable", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails(null)).toEqual([]);
    expect(parseAdminEmails("  ")).toEqual([]);
  });
});

describe("isAdminEmail", () => {
  const list = "luke@venturacountycareers.com, Ops@VenturaCountyCareers.com";

  it("matches ignoring case and surrounding space", () => {
    expect(isAdminEmail("LUKE@venturacountycareers.com", list)).toBe(true);
    expect(isAdminEmail("  ops@venturacountycareers.com ", list)).toBe(true);
  });

  it("does not match other addresses, partial addresses or blanks", () => {
    expect(isAdminEmail("luke@vccareer.co", list)).toBe(false);
    expect(isAdminEmail("uke@venturacountycareers.com", list)).toBe(false);
    expect(isAdminEmail("venturacountycareers.com", list)).toBe(false);
    expect(isAdminEmail("", list)).toBe(false);
    expect(isAdminEmail(null, list)).toBe(false);
    expect(isAdminEmail(undefined, list)).toBe(false);
  });

  it("is false for everyone when ADMIN_EMAILS is not set", () => {
    expect(isAdminEmail("luke@venturacountycareers.com", undefined)).toBe(false);
    expect(isAdminEmail("luke@venturacountycareers.com", "")).toBe(false);
  });

  it("reads ADMIN_EMAILS at call time by default", () => {
    const before = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = "admin@example.com";
    try {
      expect(isAdminEmail("Admin@Example.com")).toBe(true);
      expect(isAdminEmail("someone@example.com")).toBe(false);
    } finally {
      if (before === undefined) delete process.env.ADMIN_EMAILS;
      else process.env.ADMIN_EMAILS = before;
    }
  });
});

describe("isDemoMode", () => {
  const demo = (supabaseConfigured: boolean, env: DeployEnv, demoFlag?: string) =>
    isDemoMode({ supabaseConfigured, deploy: deployTarget(env), demoFlag });

  it("is on only without Supabase and outside production", () => {
    expect(demo(false, {})).toBe(true);
    expect(demo(false, { VERCEL_ENV: "preview" })).toBe(true);
    expect(demo(false, { VERCEL_ENV: "development" })).toBe(true);
    expect(demo(false, { VERCEL_ENV: "production" })).toBe(false);
    expect(demo(true, {})).toBe(false);
    expect(demo(true, { VERCEL_ENV: "production" })).toBe(false);
  });

  it("is on for Netlify deploy previews, branch deploys and netlify dev, never Netlify production", () => {
    for (const CONTEXT of ["deploy-preview", "branch-deploy", "dev"]) {
      expect(demo(false, { CONTEXT, NODE_ENV: "production" }), CONTEXT).toBe(true);
      expect(demo(true, { CONTEXT, NODE_ENV: "production" }), `${CONTEXT} with Supabase`).toBe(false);
    }
    expect(demo(false, { CONTEXT: "production", NODE_ENV: "production" })).toBe(false);
    expect(demo(false, { CONTEXT: "production", NODE_ENV: "production" }, "1")).toBe(false);
    // Netlify's context wins over a stray VERCEL_ENV.
    expect(demo(false, { CONTEXT: "production", VERCEL_ENV: "preview" })).toBe(false);
  });

  it("needs VCC_DEMO_MODE=1 for a production build with no host context (next start, CI e2e)", () => {
    expect(demo(false, { NODE_ENV: "production" })).toBe(false);
    expect(demo(false, { NODE_ENV: "production" }, "1")).toBe(true);
    expect(demo(false, { NODE_ENV: "development" })).toBe(true);
    expect(demo(false, { VERCEL_ENV: "preview", NODE_ENV: "production" })).toBe(true);
    expect(demo(false, { VERCEL_ENV: "production", NODE_ENV: "production" }, "1")).toBe(false);
    expect(demo(true, { NODE_ENV: "production" }, "1")).toBe(false);
    expect(demo(false, { NODE_ENV: "production" }, "true")).toBe(false);
  });
});

describe("requiresSignIn", () => {
  it("covers /dashboard and /admin and everything under them", () => {
    for (const p of ["/dashboard", "/dashboard/posts/new", "/admin", "/admin/employers"]) expect(requiresSignIn(p), p).toBe(true);
  });

  it("leaves look-alikes and every other page alone", () => {
    for (const p of ["/", "/dashboards", "/administrator", "/join/welcome", "/auth/callback", "/sign-in", "/news"]) {
      expect(requiresSignIn(p), p).toBe(false);
    }
  });
});

describe("safeNextPath", () => {
  it("keeps same-site paths with their query and hash", () => {
    expect(safeNextPath("/dashboard/posts/new")).toBe("/dashboard/posts/new");
    expect(safeNextPath("/dashboard?tab=billing#plan")).toBe("/dashboard?tab=billing#plan");
    expect(safeNextPath("/admin")).toBe("/admin");
  });

  it("falls back for anything that could leave the site", () => {
    for (const bad of [
      "https://evil.example/x",
      "//evil.example/x",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "dashboard",
      "",
      "/dash\nboard",
      `/${"a".repeat(600)}`,
    ]) {
      expect(safeNextPath(bad), JSON.stringify(bad)).toBe(DEFAULT_NEXT);
    }
    expect(safeNextPath(undefined)).toBe(DEFAULT_NEXT);
    expect(safeNextPath(42)).toBe(DEFAULT_NEXT);
  });

  it("refuses the sign-in and /auth paths, which would loop", () => {
    expect(safeNextPath("/sign-in")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/sign-in?next=/dashboard")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/auth/callback?code=x")).toBe(DEFAULT_NEXT);
    expect(safeNextPath("/auth/sign-out")).toBe(DEFAULT_NEXT);
  });

  it("uses the fallback given", () => {
    expect(safeNextPath("//evil.example", "/admin")).toBe("/admin");
  });
});

describe("signInPath", () => {
  it("carries a safe next and extra params", () => {
    expect(signInPath("/dashboard/posts/new")).toBe("/sign-in?next=%2Fdashboard%2Fposts%2Fnew");
    expect(signInPath("https://evil.example")).toBe("/sign-in?next=%2Fdashboard");
    expect(signInPath("/admin", { error: "link" })).toBe("/sign-in?next=%2Fadmin&error=link");
  });
});

describe("hasEmployerHint", () => {
  it("finds vcc_employer=1 among other cookies", () => {
    expect(hasEmployerHint("a=1; vcc_employer=1; b=2")).toBe(true);
    expect(hasEmployerHint("vcc_employer=1")).toBe(true);
  });

  it("ignores other values and look-alike names", () => {
    expect(hasEmployerHint("")).toBe(false);
    expect(hasEmployerHint(null)).toBe(false);
    expect(hasEmployerHint("vcc_employer=0")).toBe(false);
    expect(hasEmployerHint("vcc_employer=")).toBe(false);
    expect(hasEmployerHint("xvcc_employer=1")).toBe(false);
  });
});

describe("employerHintCookieOptions", () => {
  it("is readable by the page (not HttpOnly), site-wide and Lax; Secure in production", () => {
    expect(employerHintCookieOptions(true)).toMatchObject({ path: "/", httpOnly: false, sameSite: "lax", secure: true });
    expect(employerHintCookieOptions(false).secure).toBe(false);
  });
});

describe("authCallbackUrl", () => {
  it("is the signInWithOtp redirect with a safe next", () => {
    expect(authCallbackUrl("https://venturacountycareers.com", { next: "/dashboard/posts/new" })).toBe(
      "https://venturacountycareers.com/auth/callback?next=%2Fdashboard%2Fposts%2Fnew",
    );
    expect(authCallbackUrl("http://localhost:3451", { next: "//evil.example" })).toBe(
      "http://localhost:3451/auth/callback?next=%2Fdashboard",
    );
  });

  it("builds a token_hash link for emails the app sends", () => {
    const url = new URL(authCallbackUrl("https://venturacountycareers.com", { tokenHash: "abc123", type: "invite", next: "/join/welcome" }));
    expect(url.pathname).toBe("/auth/callback");
    expect(url.searchParams.get("token_hash")).toBe("abc123");
    expect(url.searchParams.get("type")).toBe("invite");
    expect(url.searchParams.get("next")).toBe("/join/welcome");
    expect(new URL(authCallbackUrl("https://venturacountycareers.com", { tokenHash: "x" })).searchParams.get("type")).toBe("magiclink");
  });

  it("accepts only the email link types the callback verifies", () => {
    expect(isAuthLinkType("magiclink")).toBe(true);
    expect(isAuthLinkType("email")).toBe(true);
    expect(isAuthLinkType("recovery")).toBe(false);
    expect(isAuthLinkType(null)).toBe(false);
  });
});

describe("resolveOrigin", () => {
  it("prefers NEXT_PUBLIC_SITE_URL", () => {
    expect(resolveOrigin({ siteUrl: "https://venturacountycareers.com/", host: "evil.example" })).toBe("https://venturacountycareers.com");
  });

  it("uses the request host otherwise: http for localhost, https elsewhere", () => {
    expect(resolveOrigin({ host: "localhost:3451" })).toBe("http://localhost:3451");
    expect(resolveOrigin({ host: "deploy-preview-12--vccareer.netlify.app" })).toBe("https://deploy-preview-12--vccareer.netlify.app");
    expect(resolveOrigin({ host: "internal:3000", forwardedHost: "preview--vccareer.netlify.app", forwardedProto: "https" })).toBe(
      "https://preview--vccareer.netlify.app",
    );
  });

  it("ignores malformed hosts and falls back to the site URL, then the dev default", () => {
    expect(resolveOrigin({ host: "evil.example/path", fallbackUrl: "https://deploy-preview-3--vccareer.netlify.app/" })).toBe(
      "https://deploy-preview-3--vccareer.netlify.app",
    );
    expect(resolveOrigin({ fallbackUrl: "https://venturacountycareers.com" })).toBe("https://venturacountycareers.com");
    expect(resolveOrigin({ fallbackUrl: "not a url" })).toBe("http://localhost:3400");
    expect(resolveOrigin({})).toBe("http://localhost:3400");
  });
});
