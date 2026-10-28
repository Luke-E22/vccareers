import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mutable stand-ins for env, the rate limit, the database and the admin notice. */
const state = vi.hoisted(() => ({
  hasSupabase: true,
  allow: true,
  db: null as unknown,
  notices: [] as { subject: string; text: string }[],
  rateKeys: [] as string[],
  noticeResult: { sent: true } as { sent: boolean; error?: string },
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }) }));
vi.mock("@/lib/env", () => ({
  get hasSupabase() {
    return state.hasSupabase;
  },
  env: {},
}));
vi.mock("@/lib/rate-limit", () => ({
  allowRequest: async (key: string) => {
    state.rateKeys.push(key);
    return state.allow;
  },
  hashKeyPart: async (value: string) => `hashed(${value.length})`,
}));
vi.mock("@/lib/email/send", () => ({
  notifyAdmin: async (subject: string, text: string) => {
    state.notices.push({ subject, text });
    return state.noticeResult;
  },
}));
vi.mock("@/lib/data/supabase", () => ({ serviceDbOrNull: () => state.db }));

import { submitSchoolInquiry } from "./actions";
import { SCHOOL_INQUIRY_COPY, SCHOOL_INQUIRY_HONEYPOT, SCHOOL_INQUIRY_IDLE } from "@/components/about/school-inquiry-shared";

function fakeDb({ error = null }: { error?: { message: string; code?: string } | null } = {}) {
  const inserts: Record<string, unknown>[] = [];
  return {
    inserts,
    from(table: string) {
      expect(table).toBe("school_inquiries");
      return {
        insert: async (values: Record<string, unknown>) => {
          inserts.push(values);
          return { error };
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

const VALID = {
  name: "Pat Lee",
  organization: "Oxnard High School",
  role: "Counselor",
  email: "Pat.Lee@Example.org",
  message: "We would like to try this with our juniors.",
};

let logs: string[] = [];
beforeEach(() => {
  state.hasSupabase = true;
  state.allow = true;
  state.db = fakeDb();
  state.notices = [];
  state.rateKeys = [];
  state.noticeResult = { sent: true };
  logs = [];
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});
afterEach(() => vi.restoreAllMocks());

describe("submitSchoolInquiry", () => {
  it("stores a valid inquiry with the service role, notifies admin and reports success", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "success" });
    expect(db.inserts).toEqual([
      { name: "Pat Lee", organization: "Oxnard High School", role: "Counselor", email: "pat.lee@example.org", message: VALID.message },
    ]);
    expect(state.notices).toHaveLength(1);
    expect(state.notices[0]!.subject).toBe("School inquiry: Oxnard High School");
    expect(state.notices[0]!.text).toContain("pat.lee@example.org");
  });

  it("rate limits on a hash of the first forwarded IP, never the IP itself", async () => {
    await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(state.rateKeys).toEqual(["school-inquiry:hashed(11)"]);
    expect(state.rateKeys.join()).not.toContain("203.0.113.9");
  });

  it("returns field errors and stores nothing when the form is invalid", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form({ ...VALID, email: "pat", message: "" }));
    expect(result).toEqual({
      status: "error",
      fieldErrors: {
        email: "Enter an email address like name@example.com.",
        message: "Tell us a little about your school or what you need.",
      },
    });
    expect(db.inserts).toEqual([]);
    expect(state.notices).toEqual([]);
    expect(state.rateKeys).toEqual([]);
  });

  it("looks like a success to a bot that fills the honeypot, and stores and sends nothing", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form({ ...VALID, [SCHOOL_INQUIRY_HONEYPOT]: "spam" }));
    expect(result).toEqual({ status: "success" });
    expect(db.inserts).toEqual([]);
    expect(state.notices).toEqual([]);
    expect(state.rateKeys).toEqual([]);
  });

  it("refuses when the rate limit is used up", async () => {
    state.allow = false;
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tooMany });
    expect(db.inserts).toEqual([]);
  });

  it("in seed mode validates, stores nothing, sends nothing, and tells the visitor this preview sent nothing", async () => {
    state.hasSupabase = false;
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "success", preview: true });
    expect(db.inserts).toEqual([]);
    expect(state.notices).toEqual([]);
    expect(logs.some((l) => l.includes("seed mode") && l.includes("not stored"))).toBe(true);
    // Seed mode still validates.
    const invalid = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form({ ...VALID, name: "" }));
    expect(invalid).toEqual({ status: "error", fieldErrors: { name: "Enter your name." } });
  });

  it("asks the visitor to try later when the service role key is missing", async () => {
    state.db = null;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tryLater });
    expect(state.notices).toEqual([]);
  });

  it("asks the visitor to try later when the insert fails, and logs no personal data", async () => {
    state.db = fakeDb({ error: { message: "boom", code: "42501" } });
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tryLater });
    expect(state.notices).toEqual([]);
    const all = logs.join("\n");
    expect(all).toContain("42501");
    for (const secret of ["Pat", "pat.lee", "Oxnard High", "juniors"]) expect(all).not.toContain(secret);
  });

  it("still succeeds when the admin notice cannot be sent (the inquiry is stored)", async () => {
    state.noticeResult = { sent: false, error: "ADMIN_NOTIFY_EMAIL not set" };
    const db = fakeDb();
    state.db = db;
    const result = await submitSchoolInquiry(SCHOOL_INQUIRY_IDLE, form(VALID));
    expect(result).toEqual({ status: "success" });
    expect(db.inserts).toHaveLength(1);
    expect(logs.some((l) => l.includes("admin notice not sent: ADMIN_NOTIFY_EMAIL not set"))).toBe(true);
  });
});
