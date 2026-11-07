import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mutable stand-ins for env, the rate limit, the database and the email provider. */
const state = vi.hoisted(() => ({
  hasSupabase: true,
  env: { NEWSLETTER_SECRET: "test-secret-0123456789abcdef" as string | undefined },
  allow: true,
  db: null as unknown,
  sent: [] as { to: string; subject: string; text: string }[],
  rateKeys: [] as string[],
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }) }));
vi.mock("@/lib/env", () => ({
  get hasSupabase() {
    return state.hasSupabase;
  },
  env: state.env,
  siteUrl: "https://venturacountycareers.com",
}));
vi.mock("@/lib/rate-limit", () => ({
  allowRequest: async (key: string) => {
    state.rateKeys.push(key);
    return state.allow;
  },
  hashKeyPart: async (value: string) => `hashed(${value.length})`,
}));
vi.mock("@/lib/email/send", () => ({
  sendEmail: async (message: { to: string; subject: string; text: string }) => {
    state.sent.push(message);
    return { sent: true };
  },
}));
vi.mock("@/lib/data/supabase", () => ({ serviceDbOrNull: () => state.db }));

import { subscribeToNewsletter } from "./actions";
import { NEWSLETTER_IDLE, verifyConfirmToken } from "@/lib/newsletter";

const NEW_ID = "3f2a9c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b";
const EMAIL = "Pat.Lee@Example.com";

type Existing = { id: string; confirmed: boolean; unsubscribed_at: string | null } | null;

function fakeDb({ existing = null, insertError = null }: { existing?: Existing; insertError?: { message: string; code?: string } | null } = {}) {
  const calls = { selectedEmail: [] as string[], inserts: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[] };
  return {
    calls,
    from(table: string) {
      expect(table).toBe("subscribers");
      return {
        select: () => ({
          eq: (_col: string, value: string) => {
            calls.selectedEmail.push(value);
            return { maybeSingle: async () => ({ data: existing, error: null }) };
          },
        }),
        update: (values: Record<string, unknown>) => {
          calls.updates.push(values);
          return { eq: async () => ({ error: null }) };
        },
        insert: (values: Record<string, unknown>) => {
          calls.inserts.push(values);
          return {
            select: () => ({
              single: async () => (insertError ? { data: null, error: insertError } : { data: { id: NEW_ID }, error: null }),
            }),
          };
        },
      };
    },
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

let logs: string[] = [];

beforeEach(() => {
  state.hasSupabase = true;
  state.env.NEWSLETTER_SECRET = "test-secret-0123456789abcdef";
  state.allow = true;
  state.db = fakeDb();
  state.sent = [];
  state.rateKeys = [];
  logs = [];
  for (const level of ["info", "warn", "error", "log"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  // The address never reaches a log line, whatever happened.
  expect(logs.join("\n").toLowerCase()).not.toContain("pat.lee");
});

describe("subscribeToNewsletter", () => {
  it("stores a new subscriber unconfirmed with consent and emails a signed link", async () => {
    const db = fakeDb();
    state.db = db;
    const state1 = await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL, audience: "college", source: "quiz_results" }));
    expect(state1).toEqual({ status: "success", audience: "college", stored: true });
    expect(db.calls.selectedEmail).toEqual(["pat.lee@example.com"]);
    expect(db.calls.inserts).toHaveLength(1);
    expect(db.calls.inserts[0]).toMatchObject({
      email: "pat.lee@example.com",
      audience: "college",
      source: "quiz_results",
      confirmed: false,
    });
    expect(Date.parse(String(db.calls.inserts[0]!.consent_at))).not.toBeNaN();

    expect(state.sent).toHaveLength(1);
    expect(state.sent[0]!.to).toBe("pat.lee@example.com");
    const link = state.sent[0]!.text.match(/https:\/\/venturacountycareers\.com\/newsletter\/confirm\?token=\S+/)?.[0];
    expect(link).toBeTruthy();
    const token = new URL(link!).searchParams.get("token");
    expect(await verifyConfirmToken(token, "test-secret-0123456789abcdef")).toMatchObject({ ok: true, subscriberId: NEW_ID });
    // Rate limited on a hash of the first forwarded IP, never the IP itself.
    expect(state.rateKeys).toEqual(["newsletter:hashed(11)"]);
  });

  it("drops a honeypot hit silently: success, nothing stored or sent", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL, website: "https://spam.example" }));
    expect(result).toEqual({ status: "success", audience: null, stored: false });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
    expect(state.rateKeys).toHaveLength(0);
  });

  it("asks for a valid email without touching the database", async () => {
    const db = fakeDb();
    state.db = db;
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: "pat@" }))).toEqual({
      status: "error",
      fieldError: "Enter an email address like name@example.com.",
    });
    expect(db.calls.selectedEmail).toHaveLength(0);
  });

  it("refuses an unknown audience or source as a form error", async () => {
    const result = await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL, audience: "teacher" }));
    expect(result).toMatchObject({ status: "error", formError: expect.any(String) });
  });

  it("stops after the rate limit", async () => {
    state.allow = false;
    const result = await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }));
    expect(result).toMatchObject({ status: "error", formError: expect.stringMatching(/Too many tries/) });
    expect(state.sent).toHaveLength(0);
  });

  it("in seed mode says success, stores nothing, sends nothing and logs why", async () => {
    state.hasSupabase = false;
    const db = fakeDb();
    state.db = db;
    const result = await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL, audience: "employer" }));
    expect(result).toEqual({ status: "success", audience: "employer", stored: false });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
    expect(logs.join("\n")).toMatch(/seed mode/);
  });

  it("gives an already confirmed address the same answer and sends nothing", async () => {
    const db = fakeDb({ existing: { id: NEW_ID, confirmed: true, unsubscribed_at: null } });
    state.db = db;
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }))).toEqual({
      status: "success",
      audience: null,
      stored: true,
    });
    expect(db.calls.inserts).toHaveLength(0);
    expect(db.calls.updates).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
  });

  it("re-asks an unconfirmed or unsubscribed address to confirm, with fresh consent", async () => {
    const db = fakeDb({ existing: { id: NEW_ID, confirmed: true, unsubscribed_at: "2026-01-01T00:00:00Z" } });
    state.db = db;
    await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL, audience: "high_school" }));
    expect(db.calls.updates[0]).toMatchObject({ audience: "high_school", confirmed: false, unsubscribed_at: null });
    expect(state.sent).toHaveLength(1);
  });

  it("treats a unique-violation race as success", async () => {
    state.db = fakeDb({ insertError: { message: "duplicate key value", code: "23505" } });
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }))).toMatchObject({ status: "success" });
    expect(state.sent).toHaveLength(0);
  });

  it("fails closed without NEWSLETTER_SECRET or the service role", async () => {
    state.env.NEWSLETTER_SECRET = undefined;
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }))).toMatchObject({ status: "error" });
    state.env.NEWSLETTER_SECRET = "test-secret-0123456789abcdef";
    state.db = null;
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }))).toMatchObject({ status: "error" });
    expect(state.sent).toHaveLength(0);
  });

  it("reports a database failure as a form error", async () => {
    state.db = fakeDb({ insertError: { message: "connection reset" } });
    expect(await subscribeToNewsletter(NEWSLETTER_IDLE, form({ email: EMAIL }))).toMatchObject({
      status: "error",
      formError: expect.any(String),
    });
    expect(logs.join("\n")).toMatch(/sign-up failed/);
  });
});
