import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const SECRET = "test-cron-secret-0123456789abcdef";

async function loadRoute(cronSecret: string | undefined) {
  vi.resetModules();
  vi.doMock("@/lib/env", async (importOriginal) => {
    const original = await importOriginal<typeof import("@/lib/env")>();
    return {
      ...original,
      hasSupabase: false,
      env: { ...original.env, CRON_SECRET: cronSecret, NEXT_PUBLIC_SUPABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined },
    };
  });
  return import("./route");
}

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/lapse", { headers: authorization ? { authorization } : {} });

afterEach(() => {
  vi.doUnmock("@/lib/env");
});

describe("GET /api/cron/lapse", () => {
  it("rejects a missing or wrong bearer token", async () => {
    const { GET } = await loadRoute(SECRET);
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request("Bearer wrong-token-of-some-length"))).status).toBe(401);
    expect((await GET(request(SECRET))).status).toBe(401);
    expect((await GET(request(`Basic ${SECRET}`))).status).toBe(401);
    expect(await (await GET(request())).json()).toEqual({ error: "unauthorized" });
  });

  it("rejects every request when CRON_SECRET is not set", async () => {
    const { GET } = await loadRoute(undefined);
    expect((await GET(request("Bearer "))).status).toBe(401);
    expect((await GET(request(`Bearer ${SECRET}`))).status).toBe(401);
  });

  it("runs with the right token (skipped here: no database configured)", async () => {
    const { GET } = await loadRoute(SECRET);
    const res = await GET(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ skipped: "database not configured" });
  });
});
