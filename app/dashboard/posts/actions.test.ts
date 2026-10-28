import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmployerContext } from "@/lib/auth/types";
import type { DashboardPost, PostWrite } from "@/lib/data/dashboard";

/*
 * The composer's Server Actions with their collaborators replaced: the session, the dashboard data
 * layer (the RLS writes), rate limiting, email and Next's cache and navigation. Time is frozen, so
 * the server-side quota re-check is tested as the action runs it.
 */

vi.mock("server-only", () => ({}));

const session = vi.hoisted(() => ({ ctx: null as EmployerContext | null }));
vi.mock("@/lib/auth/session", () => ({
  getEmployerContext: vi.fn(async () => session.ctx),
  SIGNED_OUT_WRITE_ERROR: "Your session has ended. Sign in again, then save your changes.",
}));

const data = vi.hoisted(() => ({
  posts: [] as DashboardPost[],
  insertPost: vi.fn(),
  updatePost: vi.fn(),
  deleteDraftPost: vi.fn(),
}));
vi.mock("@/lib/data/dashboard", () => ({
  getDashboardPosts: vi.fn(async () => data.posts),
  insertPost: data.insertPost,
  updatePost: data.updatePost,
  deleteDraftPost: data.deleteDraftPost,
  isUuid: (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v),
}));

vi.mock("@/lib/rate-limit", () => ({ allowRequest: vi.fn(async () => true), hashKeyPart: vi.fn(async () => "hash") }));

const mail = vi.hoisted(() => ({ sendEmail: vi.fn(async (_message: { to: string; subject: string; text: string }) => ({ sent: false })) }));
vi.mock("@/lib/email/send", () => mail);

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

class RedirectSignal extends Error {
  constructor(public readonly url: string) {
    super(`redirect ${url}`);
  }
}
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectSignal(url);
  }),
}));

const { savePost, deleteDraft } = await import("./actions");
const { DEMO_WRITE_ERROR } = await import("@/lib/auth/config");

const EMPLOYER_ID = "00000000-0000-4000-8000-0000000000e1";
const POST_ID = "00000000-0000-4000-8000-0000000000a1";
const idle = { status: "idle" as const, message: null, fieldErrors: {} };

function context(overrides: Partial<EmployerContext> = {}): EmployerContext {
  return {
    user: { id: "00000000-0000-4000-8000-000000000001", email: "owner@example.com" },
    employer: {
      id: EMPLOYER_ID,
      slug: "example-clinic",
      name: "Example Clinic",
      status: "member",
      published: true,
      claimPending: false,
      summary: null,
      description: null,
      logoUrl: null,
      website: null,
      careersUrl: null,
      cities: ["Ventura"],
      hqCity: "Ventura",
      industrySlug: "healthcare",
      size: null,
      emailDomain: null,
    },
    role: "owner",
    membership: {
      tier: "monthly",
      status: "active",
      currentPeriodStart: null,
      currentPeriodEnd: null,
      graceUntil: null,
      cancelAt: null,
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
    },
    demo: false,
    ...overrides,
  };
}

function post(overrides: Partial<DashboardPost> = {}): DashboardPost {
  return {
    id: POST_ID,
    slug: "october-openings-2026-10-05",
    type: "opening",
    title: "October openings",
    excerpt: null,
    body: "Text",
    linkUrl: null,
    linkLabel: null,
    eventStartsAt: null,
    eventLocation: null,
    status: "published",
    publishedAt: "2026-10-05T18:00:00.000Z",
    periodKey: "2026-10",
    ...overrides,
  };
}

function fd(fields: Record<string, string>): FormData {
  const f = new FormData();
  const base = {
    title: "Medical assistants wanted",
    type: "opening",
    body: "We are hiring two medical assistants in Ventura.\n\n- Paid training\n- Weekday shifts",
    excerpt: "",
    link_url: "https://example.com/apply",
    link_label: "Apply",
    intent: "publish",
    ...fields,
  };
  for (const [k, v] of Object.entries(base)) f.set(k, v);
  return f;
}

async function run(action: () => Promise<unknown>): Promise<{ redirect?: string; state?: unknown }> {
  try {
    return { state: await action() };
  } catch (err) {
    if (err instanceof RedirectSignal) return { redirect: err.url };
    throw err;
  }
}

/** The row of the last insertPost(employerId, row) call. */
function written(fn: typeof data.insertPost): PostWrite {
  return fn.mock.calls.at(-1)?.[1] as PostWrite;
}

beforeEach(() => {
  vi.useFakeTimers();
  session.ctx = context();
  data.posts = [];
  data.insertPost.mockReset().mockImplementation(async (_e: string, row: PostWrite) => ({ ok: true, value: { id: "new-id", slug: row.slug } }));
  data.updatePost.mockReset().mockImplementation(async (_e: string, id: string, row: PostWrite) => ({ ok: true, value: { id, slug: row.slug } }));
  data.deleteDraftPost.mockReset().mockResolvedValue({ ok: true, value: null });
  mail.sendEmail.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("savePost: quota re-checked on the server (frozen time)", () => {
  it("publishes the month's first post with the period key from the tier and emails the owner", async () => {
    vi.setSystemTime(new Date("2026-10-05T18:00:00Z"));
    const r = await run(() => savePost(idle, fd({})));
    expect(r.redirect).toBe("/dashboard?saved=publish#posts");
    expect(data.insertPost).toHaveBeenCalledTimes(1);
    const row = written(data.insertPost);
    expect(row).toMatchObject({
      status: "published",
      period_key: "2026-10",
      published_at: "2026-10-05T18:00:00.000Z",
      slug: "medical-assistants-wanted-2026-10-05",
      link_label: "Apply",
    });
    // Blank excerpt: filled from the body, under 160 characters, the employer's own words.
    expect(row.excerpt).toBe("We are hiring two medical assistants in Ventura. Paid training Weekday shifts");
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendEmail.mock.calls[0]?.[0]).toMatchObject({ to: "owner@example.com", subject: "Your post is live on VC Careers" });
  });

  it("blocks a second Monthly post in the same month even when the form asks to publish, and reopens next month", async () => {
    data.posts = [post()];
    vi.setSystemTime(new Date("2026-10-20T18:00:00Z"));
    const blocked = await run(() => savePost(idle, fd({})));
    expect(blocked.state).toMatchObject({ status: "error", message: expect.stringContaining("You've used this month's post.") });
    expect(data.insertPost).not.toHaveBeenCalled();

    vi.setSystemTime(new Date("2026-11-01T08:00:00Z")); // Nov 1, 1 AM Pacific
    const open = await run(() => savePost(idle, fd({})));
    expect(open.redirect).toBe("/dashboard?saved=publish#posts");
    expect(written(data.insertPost)).toMatchObject({ period_key: "2026-11" });
  });

  it("edits a published post inside its period without using a post: period key, date and slug stay", async () => {
    data.posts = [post()];
    vi.setSystemTime(new Date("2026-10-20T18:00:00Z"));
    const r = await run(() => savePost(idle, fd({ id: POST_ID, title: "October openings, updated" })));
    expect(r.redirect).toBe("/dashboard?saved=edit-published#posts");
    expect(data.updatePost).toHaveBeenCalledWith(
      EMPLOYER_ID,
      POST_ID,
      expect.objectContaining({
        title: "October openings, updated",
        status: "published",
        period_key: "2026-10",
        published_at: "2026-10-05T18:00:00.000Z",
        slug: "october-openings-2026-10-05",
      }),
    );
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it("saves a draft with no period even when the quota is used", async () => {
    data.posts = [post()];
    vi.setSystemTime(new Date("2026-10-20T18:00:00Z"));
    const r = await run(() => savePost(idle, fd({ intent: "draft", body: "" })));
    expect(r.redirect).toBe("/dashboard?saved=draft#posts");
    expect(written(data.insertPost)).toMatchObject({ status: "draft", period_key: null, published_at: null, excerpt: null });
  });

  it("turns the unique-index race into a plain message", async () => {
    vi.setSystemTime(new Date("2026-10-05T18:00:00Z"));
    data.insertPost.mockResolvedValueOnce({ ok: false, code: "period_taken", message: "duplicate key" });
    const r = await run(() => savePost(idle, fd({})));
    expect(r.state).toMatchObject({ status: "error", message: expect.stringMatching(/Another post was just published/) });
  });

  it("retries a taken slug with -2", async () => {
    vi.setSystemTime(new Date("2026-10-05T18:00:00Z"));
    data.insertPost.mockResolvedValueOnce({ ok: false, code: "slug_taken", message: "duplicate key" });
    const r = await run(() => savePost(idle, fd({})));
    expect(r.redirect).toBe("/dashboard?saved=publish#posts");
    expect(data.insertPost.mock.calls.map((c) => (c[1] as PostWrite).slug)).toEqual([
      "medical-assistants-wanted-2026-10-05",
      "medical-assistants-wanted-2026-10-05-2",
    ]);
  });
});

describe("savePost: validation and guards", () => {
  it("returns field errors and writes nothing for an invalid form", async () => {
    vi.setSystemTime(new Date("2026-10-05T18:00:00Z"));
    const r = await run(() => savePost(idle, fd({ title: "", body: "# Heading" })));
    expect(r.state).toEqual({
      status: "error",
      message: "Check the fields marked below.",
      fieldErrors: { title: "Add a title.", body: expect.stringMatching(/heading/) },
      // What was sent comes back, so the form can show it again.
      values: expect.objectContaining({ title: "", body: "# Heading", type: "opening" }),
    });
    expect(data.insertPost).not.toHaveBeenCalled();
  });

  it("returns the demo message in demo mode, with any field errors, and saves nothing", async () => {
    session.ctx = context({ demo: true });
    const valid = await run(() => savePost(idle, fd({})));
    expect(valid.state).toMatchObject({ status: "error", message: DEMO_WRITE_ERROR, fieldErrors: {} });
    const invalid = await run(() => savePost(idle, fd({ title: "" })));
    expect(invalid.state).toMatchObject({ message: DEMO_WRITE_ERROR, fieldErrors: { title: "Add a title." } });
    expect(data.insertPost).not.toHaveBeenCalled();
    expect(data.updatePost).not.toHaveBeenCalled();
  });

  it("asks a signed-out caller to sign in again", async () => {
    session.ctx = null;
    const r = await run(() => savePost(idle, fd({})));
    expect(r.state).toMatchObject({ status: "error", message: expect.stringMatching(/Sign in again/) });
  });

  it("refuses a post id that is not the employer's", async () => {
    vi.setSystemTime(new Date("2026-10-05T18:00:00Z"));
    const r = await run(() => savePost(idle, fd({ id: "00000000-0000-4000-8000-0000000000ff" })));
    expect(r.state).toMatchObject({ status: "error", message: expect.stringMatching(/couldn't find that post/) });
  });
});

describe("deleteDraft", () => {
  it("deletes drafts only", async () => {
    data.posts = [post({ status: "draft", periodKey: null, publishedAt: null })];
    const ok = await run(() => deleteDraft(idle, fd({ id: POST_ID })));
    expect(ok.redirect).toBe("/dashboard?saved=deleted#posts");
    expect(data.deleteDraftPost).toHaveBeenCalledWith(EMPLOYER_ID, POST_ID);

    data.posts = [post()];
    const published = await run(() => deleteDraft(idle, fd({ id: POST_ID })));
    expect(published.state).toMatchObject({ message: expect.stringMatching(/Only drafts can be deleted/) });
  });

  it("is a no-op in demo mode", async () => {
    session.ctx = context({ demo: true });
    const r = await run(() => deleteDraft(idle, fd({ id: POST_ID })));
    expect(r.state).toMatchObject({ message: DEMO_WRITE_ERROR });
    expect(data.deleteDraftPost).not.toHaveBeenCalled();
  });
});
