/**
 * /auth/callback and /auth/sign-out with Supabase mocked: code and token_hash links, failures,
 * the employer hint cookie, invitation acceptance, and the same-site check on sign-out.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  hasSupabase: true,
  exchange: vi.fn(),
  verifyOtp: vi.fn(),
  signOut: vi.fn(),
  employerLinks: [] as unknown[],
  inviteUpdates: [] as { values: unknown; filters: string[] }[],
  serviceConfigured: true,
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

function rowsQuery(rows: unknown[]) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "not", "is", "limit", "order"]) builder[method] = () => builder;
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null });
  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { exchangeCodeForSession: state.exchange, verifyOtp: state.verifyOtp, signOut: state.signOut },
    from: () => rowsQuery(state.employerLinks),
  }),
  createSupabasePublicClient: () => {
    throw new Error("not used");
  },
}));

vi.mock("@/lib/data/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/data/supabase")>();
  return {
    ...actual,
    serviceDbOrNull: () => {
      if (!state.serviceConfigured) return null;
      return {
        from: () => ({
          update: (values: unknown) => {
            const filters: string[] = [];
            const chain = {
              eq: (column: string, value: string) => {
                filters.push(`${column}=${value}`);
                return chain;
              },
              is: (column: string, value: null) => {
                filters.push(`${column} is ${value}`);
                state.inviteUpdates.push({ values, filters });
                return Promise.resolve({ error: null });
              },
            };
            return chain;
          },
        }),
      };
    },
  };
});

import { GET as callback } from "@/app/auth/callback/route";
import { POST as signOut } from "@/app/auth/sign-out/route";

const USER = { id: "11111111-1111-4111-8111-111111111111", email: "pat@acme.example" };

function get(path: string) {
  return new NextRequest(`http://localhost:3451${path}`);
}

function location(response: Response): string {
  const url = new URL(response.headers.get("location")!);
  return `${url.pathname}${url.search}`;
}

function hintCookie(response: Response): string | undefined {
  return response.headers.getSetCookie().find((c) => c.startsWith("vcc_employer="));
}

beforeEach(() => {
  state.hasSupabase = true;
  state.serviceConfigured = true;
  state.employerLinks = [{ employer_id: "emp-1" }];
  state.inviteUpdates = [];
  state.exchange.mockReset().mockResolvedValue({ data: { user: USER, session: {} }, error: null });
  state.verifyOtp.mockReset().mockResolvedValue({ data: { user: USER, session: {} }, error: null });
  state.signOut.mockReset().mockResolvedValue({ error: null });
  vi.unstubAllEnvs();
});

describe("GET /auth/callback", () => {
  it("exchanges a PKCE code, accepts invitations, sets the hint and goes to next", async () => {
    const response = await callback(get("/auth/callback?code=abc&next=%2Fdashboard%2Fposts%2Fnew"));
    expect(state.exchange).toHaveBeenCalledWith("abc");
    expect(location(response)).toBe("/dashboard/posts/new");
    expect(hintCookie(response)).toMatch(/^vcc_employer=1;/);
    expect(hintCookie(response)).not.toMatch(/HttpOnly/i);
    expect(state.inviteUpdates).toHaveLength(1);
    // Editor invitations only: an unaccepted owner row is a purchase held for admin review
    // (supabase/tests/phase5-auth.test.ts runs the same update against the real policies).
    expect(state.inviteUpdates[0]?.filters).toEqual([`user_id=${USER.id}`, "role=editor", "accepted_at is null"]);
  });

  it("verifies a token_hash link (emails the app sends itself)", async () => {
    const response = await callback(get("/auth/callback?token_hash=th_1&type=magiclink&next=%2Fjoin%2Fwelcome"));
    expect(state.verifyOtp).toHaveBeenCalledWith({ token_hash: "th_1", type: "magiclink" });
    expect(location(response)).toBe("/join/welcome");
  });

  it("defaults next to /dashboard and never redirects off the site", async () => {
    expect(location(await callback(get("/auth/callback?code=abc")))).toBe("/dashboard");
    expect(location(await callback(get("/auth/callback?code=abc&next=https%3A%2F%2Fevil.example")))).toBe("/dashboard");
    expect(location(await callback(get("/auth/callback?code=abc&next=%2F%2Fevil.example")))).toBe("/dashboard");
  });

  it("sends an expired or used link back to sign-in with next kept", async () => {
    state.exchange.mockResolvedValue({ data: { user: null, session: null }, error: { message: "invalid flow state" } });
    expect(location(await callback(get("/auth/callback?code=old&next=%2Fdashboard%2Fposts%2Fnew")))).toBe(
      "/sign-in?next=%2Fdashboard%2Fposts%2Fnew&error=link",
    );
    expect(location(await callback(get("/auth/callback?error=access_denied&error_code=otp_expired")))).toBe(
      "/sign-in?next=%2Fdashboard&error=link",
    );
    expect(location(await callback(get("/auth/callback")))).toBe("/sign-in?next=%2Fdashboard&error=link");
    expect(location(await callback(get("/auth/callback?token_hash=x&type=recovery")))).toBe("/sign-in?next=%2Fdashboard&error=link");
  });

  it("says sign-in is unavailable without Supabase", async () => {
    state.hasSupabase = false;
    expect(location(await callback(get("/auth/callback?code=abc")))).toBe("/sign-in?next=%2Fdashboard&error=unavailable");
    expect(state.exchange).not.toHaveBeenCalled();
  });

  it("sends a user with no listing to sign-in (which offers sign-out) and clears the hint", async () => {
    state.employerLinks = [];
    const response = await callback(get("/auth/callback?code=abc"));
    expect(location(response)).toBe("/sign-in");
    expect(hintCookie(response)).toMatch(/^vcc_employer=;.*Max-Age=0/i);
  });

  it("sends an admin with no listing to /admin, or to the admin page they asked for", async () => {
    vi.stubEnv("ADMIN_EMAILS", USER.email);
    state.employerLinks = [];
    expect(location(await callback(get("/auth/callback?code=abc")))).toBe("/admin");
    expect(location(await callback(get("/auth/callback?code=abc&next=%2Fadmin%2Femployers")))).toBe("/admin/employers");
  });

  it("still signs in when the service role is not configured (no invitation step)", async () => {
    state.serviceConfigured = false;
    const response = await callback(get("/auth/callback?code=abc"));
    expect(location(response)).toBe("/dashboard");
    expect(state.inviteUpdates).toHaveLength(0);
  });
});

describe("POST /auth/sign-out", () => {
  function post(headers: Record<string, string> = {}) {
    return new NextRequest("http://localhost:3451/auth/sign-out", { method: "POST", headers: { host: "localhost:3451", ...headers } });
  }

  it("ends the session, clears the hint and lands on sign-in with a 303", async () => {
    const response = await signOut(post({ origin: "http://localhost:3451", "sec-fetch-site": "same-origin" }));
    expect(state.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(response.status).toBe(303);
    expect(location(response)).toBe("/sign-in?signed_out=1");
    expect(hintCookie(response)).toMatch(/^vcc_employer=;.*Max-Age=0/i);
  });

  it("refuses a cross-site post", async () => {
    expect((await signOut(post({ origin: "https://evil.example" }))).status).toBe(403);
    expect((await signOut(post({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(state.signOut).not.toHaveBeenCalled();
  });

  it("works without Supabase (demo) and only clears the hint", async () => {
    state.hasSupabase = false;
    const response = await signOut(post());
    expect(state.signOut).not.toHaveBeenCalled();
    expect(location(response)).toBe("/sign-in?signed_out=1");
  });
});
