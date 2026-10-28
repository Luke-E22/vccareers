/**
 * The session API with Next and Supabase mocked: demo mode, requireEmployer's redirect with
 * `next`, requireAdmin, and the write guard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  hasSupabase: false,
  pathname: null as string | null,
  user: null as { id: string; email: string } | null,
  tables: {} as Record<string, unknown[]>,
  rpc: {} as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    get hasSupabase() {
      return state.hasSupabase;
    },
  };
});
vi.mock("next/headers", () => ({
  headers: async () => new Headers(state.pathname ? { "x-vcc-pathname": state.pathname } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function query(rows: unknown[]) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "is", "limit", "order", "update"]) builder[method] = () => builder;
  builder.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
  builder.then = (resolve: (value: { data: unknown[]; error: null }) => unknown) => resolve({ data: rows, error: null });
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () =>
        state.user
          ? { data: { user: state.user }, error: null }
          : { data: { user: null }, error: { name: "AuthSessionMissingError", message: "Auth session missing!" } },
    },
    from: (table: string) => query(state.tables[table] ?? []),
    rpc: async (fn: string) => ({ data: state.rpc[fn] ?? [], error: null }),
  }),
  createSupabasePublicClient: () => {
    throw new Error("not used");
  },
}));

import {
  DEMO_WRITE_ERROR,
  OWNER_ONLY_ERROR,
  SIGNED_OUT_WRITE_ERROR,
  employerForWrite,
  getAdminUser,
  getEmployerContext,
  getSessionUser,
  isDemo,
  requireAdmin,
  requireEmployer,
} from "./session";

const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "pat@acme.example" };
const ACME = {
  id: "22222222-2222-4222-8222-222222222222",
  slug: "acme-test",
  name: "Acme Test Co",
  status: "member",
  published: true,
  summary: null,
  description: null,
  logo_url: null,
  website: "https://acme.example",
  careers_url: null,
  cities: [],
  hq_city: null,
  size: null,
  industries: { slug: "manufacturing" },
};

function signInAs(user: typeof OWNER, role: "owner" | "editor" = "owner") {
  state.hasSupabase = true;
  state.user = user;
  state.tables = {
    employer_users: [{ employer_id: ACME.id, role, accepted_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z" }],
    employers: [ACME],
    memberships: [],
  };
  state.rpc = { employer_private_state: [{ claim_pending: false, email_domain: "acme.example" }] };
}

beforeEach(() => {
  state.hasSupabase = false;
  state.pathname = null;
  state.user = null;
  state.tables = {};
  state.rpc = {};
  vi.unstubAllEnvs();
});

afterEach(() => vi.unstubAllEnvs());

describe("demo mode", () => {
  it("returns the read-only Curri context when Supabase is missing outside production", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(isDemo()).toBe(true);
    const context = await getEmployerContext();
    expect(context).not.toBeNull();
    expect(context?.demo).toBe(true);
    expect(context?.employer.slug).toBe("curri");
    expect(context?.employer.status).toBe("member");
    expect(context?.role).toBe("owner");
    // data/members.json seeds Curri's membership; no Stripe ids or dates exist for it.
    expect(context?.membership).toMatchObject({ tier: "weekly", status: "active", stripeSubscriptionId: null });
    expect(context?.user.email).toBe("demo@example.com");
  });

  it("also applies locally, where VERCEL_ENV is unset", async () => {
    vi.stubEnv("VERCEL_ENV", undefined);
    expect((await getEmployerContext())?.demo).toBe(true);
  });

  it("never applies in production, even without Supabase", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(isDemo()).toBe(false);
    expect(await getEmployerContext()).toBeNull();
  });

  it("never applies when Supabase is configured", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    state.hasSupabase = true;
    expect(isDemo()).toBe(false);
    expect(await getEmployerContext()).toBeNull(); // signed out
  });

  it("refuses every write with the demo message", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await employerForWrite()).toEqual({ ok: false, error: DEMO_WRITE_ERROR });
    expect(DEMO_WRITE_ERROR).toBe("Demo mode: no account system is connected, so nothing is saved.");
  });
});

describe("getSessionUser and getEmployerContext with Supabase", () => {
  it("is null when signed out", async () => {
    state.hasSupabase = true;
    expect(await getSessionUser()).toBeNull();
    expect(await getEmployerContext()).toBeNull();
  });

  it("returns the verified user, lowercased, and their employer", async () => {
    signInAs({ ...OWNER, email: "Pat@Acme.Example" });
    expect(await getSessionUser()).toEqual(OWNER);
    const context = await getEmployerContext();
    expect(context).toMatchObject({
      user: OWNER,
      role: "owner",
      demo: false,
      membership: null,
      employer: { slug: "acme-test", industrySlug: "manufacturing", claimPending: false },
    });
  });

  it("reads claim_pending and email_domain from employer_private_state (no service role)", async () => {
    signInAs(OWNER);
    state.rpc.employer_private_state = [{ claim_pending: true, email_domain: "acme.example" }];
    expect(await getEmployerContext()).toMatchObject({ employer: { claimPending: true, emailDomain: "acme.example" } });
  });

  it("is null for a signed-in user who manages no listing", async () => {
    signInAs(OWNER);
    state.tables.employer_users = [];
    expect(await getEmployerContext()).toBeNull();
  });
});

describe("requireEmployer", () => {
  beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"));

  it("redirects a signed-out visitor to /sign-in with next from the middleware header", async () => {
    state.pathname = "/dashboard/posts/new?type=event";
    await expect(requireEmployer()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fdashboard%2Fposts%2Fnew%3Ftype%3Devent");
  });

  it("uses an explicit next over the header, and /dashboard when there is neither", async () => {
    state.pathname = "/dashboard";
    await expect(requireEmployer("/dashboard/posts/abc")).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fdashboard%2Fposts%2Fabc");
    state.pathname = null;
    await expect(requireEmployer()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fdashboard");
  });

  it("never carries an off-site next", async () => {
    state.pathname = "//evil.example/steal";
    await expect(requireEmployer()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fdashboard");
  });

  it("redirects a signed-in user with no listing too (the sign-in page explains)", async () => {
    signInAs(OWNER);
    state.tables.employer_users = [];
    state.pathname = "/dashboard";
    await expect(requireEmployer()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fdashboard");
  });

  it("returns the context for a signed-in employer", async () => {
    signInAs(OWNER);
    await expect(requireEmployer()).resolves.toMatchObject({ employer: { slug: "acme-test" } });
  });

  it("does not redirect in demo mode", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    await expect(requireEmployer()).resolves.toMatchObject({ demo: true, employer: { slug: "curri" } });
  });
});

describe("requireAdmin and getAdminUser", () => {
  beforeEach(() => vi.stubEnv("ADMIN_EMAILS", "luke@vccareer.example, ops@vccareer.example"));

  it("sends a signed-out visitor to sign-in with next (default /admin)", async () => {
    state.hasSupabase = true;
    state.pathname = "/admin/employers";
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fadmin%2Femployers");
    state.pathname = null;
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fadmin");
  });

  it("404s for a signed-in user who is not on ADMIN_EMAILS", async () => {
    signInAs(OWNER);
    await expect(requireAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await getAdminUser()).toBeNull();
  });

  it("returns the admin user when the email is listed, in any case", async () => {
    signInAs({ id: OWNER.id, email: "Luke@VCCareer.example" });
    await expect(requireAdmin()).resolves.toEqual({ id: OWNER.id, email: "luke@vccareer.example" });
    expect(await getAdminUser()).toEqual({ id: OWNER.id, email: "luke@vccareer.example" });
  });

  it("has no admin in demo mode", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await getAdminUser()).toBeNull();
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=%2Fadmin");
  });
});

describe("employerForWrite", () => {
  beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"));

  it("refuses when signed out", async () => {
    state.hasSupabase = true;
    expect(await employerForWrite()).toEqual({ ok: false, error: SIGNED_OUT_WRITE_ERROR });
  });

  it("lets an editor write, but not do owner-only actions", async () => {
    signInAs(OWNER, "editor");
    expect((await employerForWrite()).ok).toBe(true);
    expect(await employerForWrite({ role: "owner" })).toEqual({ ok: false, error: OWNER_ONLY_ERROR });
  });

  it("lets the owner do owner-only actions", async () => {
    signInAs(OWNER, "owner");
    const check = await employerForWrite({ role: "owner" });
    expect(check.ok && check.context.role).toBe("owner");
  });
});
