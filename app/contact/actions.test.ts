import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mutable stand-ins for env, the rate limit, the database and the email provider. */
const state = vi.hoisted(() => ({
  hasSupabase: true,
  env: { ADMIN_NOTIFY_EMAIL: "admin@example.org" as string | undefined },
  allow: true,
  db: null as unknown,
  sent: [] as { to: string | string[]; subject: string; text: string; replyTo?: string }[],
  sendResult: { sent: true } as { sent: boolean; error?: string },
  rateKeys: [] as string[],
  rateArgs: [] as [number, number][],
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }) }));
vi.mock("@/lib/env", () => ({
  get hasSupabase() {
    return state.hasSupabase;
  },
  env: state.env,
}));
vi.mock("@/lib/rate-limit", () => ({
  allowRequest: async (key: string, limit: number, windowSeconds: number) => {
    state.rateKeys.push(key);
    state.rateArgs.push([limit, windowSeconds]);
    return state.allow;
  },
  hashKeyPart: async (value: string) => `hashed(${value.length})`,
}));
vi.mock("@/lib/email/send", () => ({
  sendEmail: async (message: { to: string; subject: string; text: string; replyTo?: string }) => {
    state.sent.push(message);
    return state.sendResult;
  },
}));
vi.mock("@/lib/data/supabase", () => ({ serviceDbOrNull: () => state.db }));

import { sendContactMessage } from "./actions";
import { CONTACT_IDLE, MESSAGE_MAX } from "@/components/contact/contact-shared";

const NAME = "Pat Lee";
const EMAIL = "Pat.Lee@Example.com";
const SECRET_WORDS = "my cousin works at the port";

function fakeDb({ error = null }: { error?: { message: string; code?: string } | null } = {}) {
  const calls = { tables: [] as string[], inserts: [] as Record<string, unknown>[] };
  return {
    calls,
    from(table: string) {
      calls.tables.push(table);
      return {
        insert: async (values: Record<string, unknown>) => {
          calls.inserts.push(values);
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

const VALID = { name: NAME, email: EMAIL, topic: "general", organization: "", message: `Hello. ${SECRET_WORDS}.` };

let logs: string[] = [];

beforeEach(() => {
  state.hasSupabase = true;
  state.env.ADMIN_NOTIFY_EMAIL = "admin@example.org";
  state.allow = true;
  state.db = fakeDb();
  state.sent = [];
  state.sendResult = { sent: true };
  state.rateKeys = [];
  state.rateArgs = [];
  logs = [];
  for (const level of ["info", "warn", "error", "log"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  // Nothing the sender typed ever reaches a log line, whatever happened.
  const all = logs.join("\n").toLowerCase();
  expect(all).not.toContain("pat");
  expect(all).not.toContain("example.com");
  expect(all).not.toContain(SECRET_WORDS);
});

describe("sendContactMessage: validation", () => {
  it("names every missing required field and stores nothing", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await sendContactMessage(CONTACT_IDLE, form({}));
    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {
        name: "Enter your name.",
        email: "Enter an email address like name@example.com.",
        topic: "Choose what your message is about.",
        message: "Write your message.",
      },
    });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.rateKeys).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
  });

  it("echoes what was typed so the form keeps it", async () => {
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, email: "pat@" }));
    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.fieldErrors).toEqual({ email: "Enter an email address like name@example.com." });
    expect(result.values).toMatchObject({ name: NAME, email: "pat@", topic: "general", message: VALID.message });
  });

  it("refuses an unknown topic", async () => {
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "sales-pitch" }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { topic: "Choose what your message is about." } });
  });

  it("needs a request type for a privacy request, and ignores it for other topics", async () => {
    const missing = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "privacy" }));
    expect(missing).toMatchObject({
      status: "error",
      fieldErrors: { privacyRequest: "Choose what you want us to do with your information." },
    });
    const bogus = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "privacy", privacyRequest: "sell" }));
    expect(bogus).toMatchObject({ status: "error", fieldErrors: { privacyRequest: expect.any(String) } });
    const ignored = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "general", privacyRequest: "sell" }));
    expect(ignored).toMatchObject({ status: "success" });
  });

  it("caps the lengths", async () => {
    const result = await sendContactMessage(
      CONTACT_IDLE,
      form({ ...VALID, name: "a".repeat(121), organization: "b".repeat(161), message: "c".repeat(MESSAGE_MAX + 1) }),
    );
    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {
        name: "Use 120 characters or fewer for your name.",
        organization: "Use 160 characters or fewer for the organization.",
        message: "Keep your message under 5,000 characters.",
      },
    });
  });

  it("treats a message of only spaces as empty", async () => {
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, message: "   \n\t  " }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { message: "Write your message." } });
  });
});

describe("sendContactMessage: honeypot and rate limit", () => {
  it("drops a honeypot hit silently: success, nothing stored or sent, no rate limit hit", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, website: "https://spam.example" }));
    expect(result).toEqual({ status: "success", topic: "general", preview: false });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
    expect(state.rateKeys).toHaveLength(0);
  });

  it("drops a honeypot hit even when the rest of the form is junk", async () => {
    const result = await sendContactMessage(CONTACT_IDLE, form({ website: "x", topic: "nope" }));
    expect(result).toEqual({ status: "success", topic: "general", preview: false });
  });

  it("rate limits on a hash of the first forwarded IP, never the IP itself", async () => {
    await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(state.rateKeys).toEqual(["contact:hashed(11)"]);
    expect(state.rateArgs).toEqual([[5, 600]]);
  });

  it("stops after the rate limit, keeps the typed values, and stores nothing", async () => {
    state.allow = false;
    const db = fakeDb();
    state.db = db;
    const result = await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {},
      formError: expect.stringMatching(/Too many messages/),
      values: { name: NAME },
    });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
  });
});

describe("sendContactMessage: seed mode", () => {
  it("validates, then stores and sends nothing and logs the topic only", async () => {
    state.hasSupabase = false;
    const db = fakeDb();
    state.db = db;
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "privacy", privacyRequest: "delete" }));
    expect(result).toEqual({ status: "success", topic: "privacy", preview: true });
    expect(db.calls.inserts).toHaveLength(0);
    expect(state.sent).toHaveLength(0);
    expect(logs.join("\n")).toMatch(/\[contact\] seed mode.*topic: privacy/);
  });

  it("still returns field errors", async () => {
    state.hasSupabase = false;
    const result = await sendContactMessage(CONTACT_IDLE, form({ ...VALID, name: "" }));
    expect(result).toMatchObject({ status: "error", fieldErrors: { name: "Enter your name." } });
  });
});

describe("sendContactMessage: with Supabase", () => {
  it("inserts into contact_messages with the topic in the message, and emails the admin with reply-to", async () => {
    const db = fakeDb();
    state.db = db;
    const result = await sendContactMessage(
      CONTACT_IDLE,
      form({ ...VALID, topic: "listing", organization: "  Port of\nHueneme  ", message: "  Our hours are wrong.\r\nPlease fix.  " }),
    );
    expect(result).toEqual({ status: "success", topic: "listing", preview: false });
    expect(db.calls.tables).toEqual(["contact_messages"]);
    expect(db.calls.inserts).toEqual([
      {
        name: NAME,
        email: "pat.lee@example.com",
        organization: "Port of Hueneme",
        message: "Topic: Correct a listing\n\nOur hours are wrong.\nPlease fix.",
      },
    ]);

    expect(state.sent).toHaveLength(1);
    const notice = state.sent[0]!;
    expect(notice.to).toBe("admin@example.org");
    expect(notice.replyTo).toBe("pat.lee@example.com");
    // The subject names the topic only.
    expect(notice.subject).toBe("Contact form: Correct a listing");
    expect(notice.text).toContain("Name: Pat Lee");
    expect(notice.text).toContain("Email: pat.lee@example.com");
    expect(notice.text).toContain("Organization: Port of Hueneme");
    expect(notice.text).toContain("Our hours are wrong.\nPlease fix.");
  });

  it("records a privacy request's type, and leaves organization null when blank", async () => {
    const db = fakeDb();
    state.db = db;
    await sendContactMessage(CONTACT_IDLE, form({ ...VALID, topic: "privacy", privacyRequest: "opt_out" }));
    expect(db.calls.inserts[0]).toMatchObject({
      organization: null,
      message: expect.stringMatching(/^Topic: Privacy request about your data\nRequest: Do not sell or share my information\n\n/),
    });
    expect(state.sent[0]!.subject).toBe("Contact form: privacy request");
    expect(state.sent[0]!.text).toContain("This is a privacy request.");
  });

  it("succeeds without sending when ADMIN_NOTIFY_EMAIL is not set, and says so in the log", async () => {
    state.env.ADMIN_NOTIFY_EMAIL = undefined;
    const result = await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(result).toMatchObject({ status: "success", preview: false });
    expect(state.sent).toHaveLength(0);
    expect(logs.join("\n")).toMatch(/ADMIN_NOTIFY_EMAIL is not set/);
  });

  it("succeeds when the stored message's notice fails to send", async () => {
    state.sendResult = { sent: false, error: "provider down" };
    const result = await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(result).toMatchObject({ status: "success" });
    expect(logs.join("\n")).toMatch(/admin notice not sent: provider down/);
  });

  it("reports a database failure as a form error and sends nothing", async () => {
    state.db = fakeDb({ error: { message: "connection reset", code: "08006" } });
    const result = await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(result).toMatchObject({ status: "error", formError: expect.stringMatching(/couldn't send/), values: { name: NAME } });
    expect(state.sent).toHaveLength(0);
    expect(logs.join("\n")).toMatch(/storing the message failed insert: connection reset \(08006\)/);
  });

  it("fails closed without the service role", async () => {
    state.db = null;
    const result = await sendContactMessage(CONTACT_IDLE, form(VALID));
    expect(result).toMatchObject({ status: "error", formError: expect.any(String) });
    expect(state.sent).toHaveLength(0);
  });
});
