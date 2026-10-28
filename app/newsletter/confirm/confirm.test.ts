import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  hasSupabase: true,
  env: { NEWSLETTER_SECRET: "test-secret-0123456789abcdef" as string | undefined },
  db: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  get hasSupabase() {
    return state.hasSupabase;
  },
  env: state.env,
}));
vi.mock("@/lib/data/supabase", () => ({ serviceDbOrNull: () => state.db }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
}));

import { redirect } from "next/navigation";
import { signConfirmToken } from "@/lib/newsletter";
import { confirmNewsletter } from "./actions";
import { checkConfirmToken, confirmedPath, confirmSubscription } from "./confirm";

const ID = "3f2a9c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b";
const SECRET = "test-secret-0123456789abcdef";

function fakeDb(rows: { id: string }[] = [{ id: ID }], error: { message: string } | null = null) {
  const calls: { update?: Record<string, unknown>; id?: string; unsubscribedIsNull?: boolean; count: number } = { count: 0 };
  return {
    calls,
    from: (table: string) => {
      expect(table).toBe("subscribers");
      return {
        update: (values: Record<string, unknown>) => {
          calls.count += 1;
          calls.update = values;
          return {
            eq: (_col: string, id: string) => {
              calls.id = id;
              return {
                is: (col: string, value: null) => {
                  calls.unsubscribedIsNull = col === "unsubscribed_at" && value === null;
                  return { select: async () => ({ data: error ? null : rows, error }) };
                },
              };
            },
          };
        },
      };
    },
  };
}

beforeEach(() => {
  state.hasSupabase = true;
  state.env.NEWSLETTER_SECRET = SECRET;
  state.db = fakeDb();
  vi.mocked(redirect).mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("opening the link (checkConfirmToken)", () => {
  it("accepts a valid token without writing anything, so a link scanner confirms nobody", async () => {
    const db = fakeDb();
    state.db = db;
    expect(await checkConfirmToken(await signConfirmToken(ID, SECRET))).toBe("valid");
    expect(db.calls.count).toBe(0);
  });

  it("says expired for an old token and invalid for a forged, missing or malformed one", async () => {
    const old = await signConfirmToken(ID, SECRET, { now: new Date("2020-01-01T00:00:00Z") });
    expect(await checkConfirmToken(old)).toBe("expired");
    expect(await checkConfirmToken(await signConfirmToken(ID, "another-secret-0123456789"))).toBe("invalid");
    expect(await checkConfirmToken(undefined)).toBe("invalid");
    expect(await checkConfirmToken(["v1.a.b"])).toBe("invalid");
    expect(await checkConfirmToken("v1.x.y")).toBe("invalid");
  });

  it("says unavailable in seed mode or without a secret", async () => {
    const token = await signConfirmToken(ID, SECRET);
    state.hasSupabase = false;
    expect(await checkConfirmToken(token)).toBe("unavailable");
    state.hasSupabase = true;
    state.env.NEWSLETTER_SECRET = undefined;
    expect(await checkConfirmToken(token)).toBe("unavailable");
  });
});

describe("pressing Confirm (confirmSubscription)", () => {
  it("confirms the subscriber the token names, only while subscribed", async () => {
    const db = fakeDb();
    state.db = db;
    expect(await confirmSubscription(await signConfirmToken(ID, SECRET))).toBe("confirmed");
    expect(db.calls).toEqual({ update: { confirmed: true }, id: ID, unsubscribedIsNull: true, count: 1 });
  });

  it("checks the token again: expired and forged tokens confirm nothing", async () => {
    const db = fakeDb();
    state.db = db;
    const old = await signConfirmToken(ID, SECRET, { now: new Date("2020-01-01T00:00:00Z") });
    expect(await confirmSubscription(old)).toBe("expired");
    expect(await confirmSubscription(await signConfirmToken(ID, "another-secret-0123456789"))).toBe("invalid");
    expect(await confirmSubscription(null)).toBe("invalid");
    expect(db.calls.count).toBe(0);
  });

  it("says invalid when no subscribed row matched (deleted or unsubscribed)", async () => {
    state.db = fakeDb([]);
    expect(await confirmSubscription(await signConfirmToken(ID, SECRET))).toBe("invalid");
  });

  it("says unavailable in seed mode, without a secret, or when the update fails", async () => {
    const token = await signConfirmToken(ID, SECRET);
    state.hasSupabase = false;
    expect(await confirmSubscription(token)).toBe("unavailable");
    state.hasSupabase = true;
    state.env.NEWSLETTER_SECRET = undefined;
    expect(await confirmSubscription(token)).toBe("unavailable");
    state.env.NEWSLETTER_SECRET = SECRET;
    state.db = fakeDb([], { message: "boom" });
    expect(await confirmSubscription(token)).toBe("unavailable");
  });
});

describe("confirmNewsletter (the Confirm button's action)", () => {
  async function post(token: string | null): Promise<string> {
    const form = new FormData();
    if (token !== null) form.set("token", token);
    try {
      await confirmNewsletter(form);
    } catch (err) {
      return (err as { url: string }).url;
    }
    throw new Error("confirmNewsletter did not redirect");
  }

  it("redirects to the confirmed page with the outcome and no token", async () => {
    const token = await signConfirmToken(ID, SECRET);
    const url = await post(token);
    expect(url).toBe("/newsletter/confirmed?status=confirmed");
    expect(url).not.toContain(token);
    expect(await post(null)).toBe(confirmedPath("invalid"));
    state.hasSupabase = false;
    expect(await post(token)).toBe(confirmedPath("unavailable"));
  });
});
