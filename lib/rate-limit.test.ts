/**
 * allowRequest only writes to the shared rate_limits table when RATE_LIMIT_SECRET is set, so an
 * unkeyed (reversible) SHA-256 of an IP never lands in the database.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  hasSupabase: true,
  env: {} as Record<string, string | undefined>,
  rpc: vi.fn(async () => ({ data: true, error: null })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  get hasSupabase() {
    return state.hasSupabase;
  },
  get env() {
    return state.env;
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ rpc: state.rpc }) }));

import { allowRequest, hashKeyPart } from "./rate-limit";

beforeEach(() => {
  state.hasSupabase = true;
  state.rpc.mockClear();
  state.env = { SUPABASE_SERVICE_ROLE_KEY: "fake-service-key" };
});

describe("allowRequest", () => {
  it("keeps limits in memory, never in the table, when RATE_LIMIT_SECRET is missing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const key = `test:${await hashKeyPart("203.0.113.9")}`;
    expect(await allowRequest(key, 2, 60)).toBe(true);
    expect(await allowRequest(key, 2, 60)).toBe(true);
    expect(await allowRequest(key, 2, 60)).toBe(false);
    expect(state.rpc).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(String(error.mock.calls[0]?.[0])).not.toContain("203.0.113.9");
    error.mockRestore();
  });

  it("uses the shared table with the secret set", async () => {
    state.env = { SUPABASE_SERVICE_ROLE_KEY: "fake-service-key", RATE_LIMIT_SECRET: "a-test-secret-of-16+" };
    expect(await allowRequest("test:with-secret", 2, 60)).toBe(true);
    expect(state.rpc).toHaveBeenCalledWith("rate_limit_hit", { p_key: "test:with-secret", p_window_seconds: 60, p_limit: 2 });
  });
});

describe("hashKeyPart", () => {
  it("is keyed by the secret when one is set", async () => {
    const plain = await hashKeyPart("203.0.113.9");
    state.env = { RATE_LIMIT_SECRET: "a-test-secret-of-16+" };
    const keyed = await hashKeyPart("203.0.113.9");
    expect(keyed).toHaveLength(32);
    expect(keyed).not.toBe(plain);
  });
});
