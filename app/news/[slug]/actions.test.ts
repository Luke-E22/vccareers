/**
 * The report Server Action: honeypot, validation, rate limits, and what happens at the threshold
 * (admin notified, cached pages revalidated). lib/data's recordNewsReport is faked here; the
 * threshold itself runs on the real schema in supabase/tests/phase5-news.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const headerMap = new Map<string, string>([["x-forwarded-for", "203.0.113.7, 10.0.0.1"]]);
vi.mock("next/headers", () => ({ headers: async () => ({ get: (k: string) => headerMap.get(k) ?? null }) }));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidatePath(p) }));

const allow = vi.fn<(key: string, limit: number, windowSeconds: number) => Promise<boolean>>();
vi.mock("@/lib/rate-limit", () => ({
  allowRequest: (key: string, limit: number, windowSeconds: number) => allow(key, limit, windowSeconds),
  hashKeyPart: async (v: string) => `h(${v})`,
}));

const recordNewsReport = vi.fn();
vi.mock("@/lib/data/news", () => ({ recordNewsReport: (id: string) => recordNewsReport(id) }));

const notifyAdmin = vi.fn(async (_subject: string, _text: string) => ({ sent: false }));
vi.mock("@/lib/email/send", () => ({ notifyAdmin: (s: string, t: string) => notifyAdmin(s, t) }));

import { INITIAL_REPORT_STATE, REPORT_HONEYPOT_FIELD } from "@/components/news/report-state";
import { reportNewsPost } from "./actions";

const POST_ID = "00000000-0000-4000-8000-000000000101";
const POST = {
  id: POST_ID,
  slug: "now-hiring-2026-10-26",
  title: "Now hiring",
  status: "published",
  published_at: "2026-10-26T18:00:00Z",
  reported_count: 2,
  employer: { slug: "example-clinic", name: "Example Clinic" },
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ postId: POST_ID, slug: POST.slug, [REPORT_HONEYPOT_FIELD]: "", ...fields })) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  allow.mockReset().mockResolvedValue(true);
  recordNewsReport.mockReset();
  notifyAdmin.mockClear();
  revalidatePath.mockClear();
});

describe("reportNewsPost", () => {
  it("a filled honeypot gets a quiet thanks and records nothing", async () => {
    const state = await reportNewsPost(INITIAL_REPORT_STATE, form({ [REPORT_HONEYPOT_FIELD]: "https://spam.example" }));
    expect(state).toEqual({ status: "done", message: "Thanks. We will review this post." });
    expect(recordNewsReport).not.toHaveBeenCalled();
    expect(allow).not.toHaveBeenCalled();
  });

  it("rejects a malformed post id or slug", async () => {
    expect((await reportNewsPost(INITIAL_REPORT_STATE, form({ postId: "1 or 1=1" }))).status).toBe("error");
    expect((await reportNewsPost(INITIAL_REPORT_STATE, form({ slug: "../../admin" }))).status).toBe("error");
    expect(recordNewsReport).not.toHaveBeenCalled();
  });

  it("rate limits by a hash of the reader's IP: 10 an hour, one per post a day", async () => {
    recordNewsReport.mockResolvedValue({ ok: true, post: POST, reportedCount: 1, hidden: false, newlyHidden: false });
    await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(allow).toHaveBeenNthCalledWith(1, "news-report:h(203.0.113.7)", 10, 3600);
    expect(allow).toHaveBeenNthCalledWith(2, `news-report:${POST_ID}:h(203.0.113.7)`, 1, 86400);

    allow.mockReset().mockResolvedValueOnce(false);
    const limited = await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(limited.status).toBe("error");
    expect(limited.message).toMatch(/Try again in an hour/);

    recordNewsReport.mockClear();
    allow.mockReset().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const again = await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(again).toEqual({ status: "done", message: "Thanks. We already have your report on this post." });
    expect(recordNewsReport).not.toHaveBeenCalled();
  });

  it("a report under the threshold thanks the reader and notifies no one", async () => {
    recordNewsReport.mockResolvedValue({ ok: true, post: POST, reportedCount: 2, hidden: false, newlyHidden: false });
    const state = await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(state).toEqual({ status: "done", message: "Thanks. We will review this post." });
    expect(recordNewsReport).toHaveBeenCalledWith(POST_ID);
    expect(notifyAdmin).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("the report that hides the post notifies the admin and revalidates the pages that list it", async () => {
    recordNewsReport.mockResolvedValue({ ok: true, post: POST, reportedCount: 3, hidden: true, newlyHidden: true });
    const state = await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(state.status).toBe("done");
    expect(notifyAdmin).toHaveBeenCalledTimes(1);
    const [subject, text] = notifyAdmin.mock.calls[0]!;
    expect(subject).toBe("Post hidden for review: Now hiring");
    expect(text).toContain("Example Clinic");
    expect(text).toContain("/news/now-hiring-2026-10-26");
    expect(text).toContain("3 reader reports");
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual(["/news/now-hiring-2026-10-26", "/news", "/directory/example-clinic", "/"]);
  });

  it("explains a post that is gone, a preview without Supabase, and failures", async () => {
    recordNewsReport.mockResolvedValueOnce({ ok: false, reason: "not_found" });
    expect(await reportNewsPost(INITIAL_REPORT_STATE, form({}))).toEqual({ status: "done", message: "Thanks. This post is no longer up." });
    recordNewsReport.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    expect((await reportNewsPost(INITIAL_REPORT_STATE, form({}))).message).toMatch(/not available on this preview site/);
    recordNewsReport.mockResolvedValueOnce({ ok: false, reason: "conflict" });
    expect((await reportNewsPost(INITIAL_REPORT_STATE, form({}))).status).toBe("error");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    recordNewsReport.mockRejectedValueOnce(new Error("db down"));
    expect((await reportNewsPost(INITIAL_REPORT_STATE, form({}))).status).toBe("error");
    error.mockRestore();
    expect(notifyAdmin).not.toHaveBeenCalled();
  });

  it("no message uses an exclamation point", async () => {
    recordNewsReport.mockResolvedValue({ ok: true, post: POST, reportedCount: 1, hidden: false, newlyHidden: false });
    const state = await reportNewsPost(INITIAL_REPORT_STATE, form({}));
    expect(state.message).not.toContain("!");
  });
});
