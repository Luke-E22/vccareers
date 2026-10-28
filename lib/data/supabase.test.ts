/**
 * serviceDbOrNull only hands out the service role when the project is fully configured, so a
 * deployment with the service key but no anon key (no sign-in, and so demo mode in the past) can
 * never read the inboxes with it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  hasSupabase: false,
  env: {} as Record<string, string | undefined>,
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
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ kind: "service" }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabasePublicClient: () => ({ kind: "anon" }) }));

import { serviceDbOrNull } from "./supabase";

beforeEach(() => {
  state.hasSupabase = false;
  state.env = {};
});

describe("serviceDbOrNull", () => {
  it("is null with the URL and service role key but no anon key", () => {
    state.env = { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fake-service-key" };
    state.hasSupabase = false;
    expect(serviceDbOrNull()).toBeNull();
  });

  it("is null when Supabase is configured but the service role key is missing", () => {
    state.env = { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" };
    state.hasSupabase = true;
    expect(serviceDbOrNull()).toBeNull();
  });

  it("returns the service client when the URL, anon key and service role key are all set", () => {
    state.env = {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      SUPABASE_SERVICE_ROLE_KEY: "fake-service-key",
    };
    state.hasSupabase = true;
    expect(serviceDbOrNull()).toEqual({ kind: "service" });
  });
});
