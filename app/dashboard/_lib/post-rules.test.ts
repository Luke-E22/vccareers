import { describe, expect, it } from "vitest";
import {
  composerQuota,
  decidePostSave,
  HIDDEN_POST_ERROR,
  markdownIssues,
  normalizeWebUrl,
  parsePostForm,
  postFormRecord,
  takenPeriodKeys,
  type MembershipLike,
  type PostField,
} from "./post-rules";

const at = (iso: string) => new Date(iso);
// Wed Oct 28 2026, 11:00 Pacific (PDT).
const NOW = at("2026-10-28T18:00:00Z");

const monthly: MembershipLike = { tier: "monthly", status: "active", graceUntil: null };
const weekly: MembershipLike = { tier: "weekly", status: "active", graceUntil: null };

function form(overrides: Partial<Record<PostField, string>> = {}): Record<PostField, string> {
  return {
    title: "Now hiring delivery drivers in Oxnard",
    type: "opening",
    body: "We are hiring drivers for our Oxnard site.\n\n- Full time\n- Paid training\n\n[See the role](https://example.com/jobs/driver)",
    excerpt: "",
    link_url: "https://example.com/apply",
    link_label: "Apply",
    event_starts_at: "",
    event_location: "",
    ...overrides,
  };
}

describe("markdownIssues: paragraphs, lists and links only", () => {
  it("accepts paragraphs, bullet and numbered lists, links, emphasis and bare URLs", () => {
    const ok = [
      "First paragraph.\n\nSecond paragraph with **bold** and *italic*.",
      "- one\n- two\n* three\n+ four",
      "1. first\n2. second",
      "Apply at [our site](https://example.com/apply) or email [jobs](mailto:jobs@example.com).",
      "See https://example.com for more.",
      "Shifts start at 6 - 7 am, pay is $20 - $24.",
    ];
    for (const body of ok) expect(markdownIssues(body), body).toEqual([]);
  });

  it("names each thing outside the allowed set", () => {
    expect(markdownIssues("<b>Hi</b>")[0]).toMatch(/HTML/);
    expect(markdownIssues("<!-- note -->")[0]).toMatch(/HTML/);
    expect(markdownIssues("![logo](https://example.com/a.png)")[0]).toMatch(/image/);
    expect(markdownIssues("# Big news")[0]).toMatch(/heading/);
    expect(markdownIssues("Title\n===")[0]).toMatch(/dashes, stars or equals/);
    expect(markdownIssues("one\n\n---\n\ntwo")[0]).toMatch(/dashes/);
    expect(markdownIssues("```\ncode\n```")[0]).toMatch(/code block/);
    expect(markdownIssues("> quoted")[0]).toMatch(/quote/);
    expect(markdownIssues("| a | b |\n| --- | --- |\n| 1 | 2 |")[0]).toMatch(/table/);
    expect(markdownIssues("[click](javascript:alert(1))")[0]).toMatch(/https:\/\/ or mailto/);
    expect(markdownIssues("[click](/relative)")[0]).toMatch(/https:\/\/ or mailto/);
    expect(markdownIssues("[](https://example.com)")[0]).toMatch(/text/);
  });
});

describe("normalizeWebUrl", () => {
  it("adds https to a bare address and rejects other schemes", () => {
    expect(normalizeWebUrl("curri.com/careers")).toBe("https://curri.com/careers");
    expect(normalizeWebUrl("http://example.com")).toBe("http://example.com/");
    expect(normalizeWebUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeWebUrl("ftp://example.com")).toBeNull();
    expect(normalizeWebUrl("localhost")).toBeNull();
    expect(normalizeWebUrl("   ")).toBeNull();
  });
});

describe("parsePostForm (action validation)", () => {
  it("accepts a complete opening and keeps the employer's words", () => {
    const r = parsePostForm(form(), "publish", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      title: "Now hiring delivery drivers in Oxnard",
      type: "opening",
      excerpt: null,
      linkUrl: "https://example.com/apply",
      linkLabel: "Apply",
      eventStartsAt: null,
      eventLocation: null,
    });
    expect(r.data.body).toContain("- Paid training");
  });

  it("lets a draft have only a title, but publishing needs the body", () => {
    expect(parsePostForm(form({ body: "", link_url: "" }), "draft", NOW).ok).toBe(true);
    const r = parsePostForm(form({ body: "   " }), "publish", NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fieldErrors.body).toBe("Write the post before you publish it.");
  });

  it("requires a title under 80 characters with no HTML", () => {
    const blank = parsePostForm(form({ title: "  " }), "draft", NOW);
    expect(!blank.ok && blank.fieldErrors.title).toBe("Add a title.");
    const long = parsePostForm(form({ title: "x".repeat(80) }), "draft", NOW);
    expect(!long.ok && long.fieldErrors.title).toMatch(/under 80 characters. It is 80 now/);
    expect(parsePostForm(form({ title: "x".repeat(79) }), "draft", NOW).ok).toBe(true);
    const html = parsePostForm(form({ title: "<i>Hi</i>" }), "draft", NOW);
    expect(!html.ok && html.fieldErrors.title).toMatch(/HTML/);
  });

  it("checks the type against opening, update and event", () => {
    const r = parsePostForm(form({ type: "promo" }), "draft", NOW);
    expect(!r.ok && r.fieldErrors.type).toMatch(/opening, update or event/);
  });

  it("rejects markdown outside paragraphs, lists and links, even in drafts", () => {
    const r = parsePostForm(form({ body: "## Heading\n\nText" }), "draft", NOW);
    expect(!r.ok && r.fieldErrors.body).toMatch(/heading/);
  });

  it("limits the excerpt to plain text under 160 characters and collapses whitespace", () => {
    const long = parsePostForm(form({ excerpt: "a".repeat(160) }), "publish", NOW);
    expect(!long.ok && long.fieldErrors.excerpt).toMatch(/under 160/);
    const ok = parsePostForm(form({ excerpt: "  Two   lines\nhere " }), "publish", NOW);
    expect(ok.ok && ok.data.excerpt).toBe("Two lines here");
  });

  it("normalizes the link and defaults its label by type; no link means no label", () => {
    const bare = parsePostForm(form({ link_url: "example.com/apply", link_label: "" }), "publish", NOW);
    expect(bare.ok && [bare.data.linkUrl, bare.data.linkLabel]).toEqual(["https://example.com/apply", "Apply"]);
    const none = parsePostForm(form({ link_url: "", link_label: "Register" }), "publish", NOW);
    expect(none.ok && [none.data.linkUrl, none.data.linkLabel]).toEqual([null, null]);
    const bad = parsePostForm(form({ link_url: "javascript:alert(1)" }), "publish", NOW);
    expect(!bad.ok && bad.fieldErrors.link_url).toMatch(/full web address/);
    const label = parsePostForm(form({ link_label: "Buy now" }), "publish", NOW);
    expect(!label.ok && label.fieldErrors.link_label).toMatch(/Apply, Register or Read more/);
  });

  it("needs an upcoming date and a place to publish an event, read in Pacific time", () => {
    const event = { type: "event", link_label: "Register" };
    const missing = parsePostForm(form({ ...event }), "publish", NOW);
    expect(!missing.ok && missing.fieldErrors).toMatchObject({
      event_starts_at: "Add the date and time of the event.",
      event_location: "Add where the event is, or write Online.",
    });
    const past = parsePostForm(form({ ...event, event_starts_at: "2026-10-27T18:00", event_location: "Oxnard" }), "publish", NOW);
    expect(!past.ok && past.fieldErrors.event_starts_at).toMatch(/passed/);
    const ok = parsePostForm(form({ ...event, event_starts_at: "2026-11-14T18:00", event_location: " Ventura College " }), "publish", NOW);
    expect(ok.ok && ok.data.eventStartsAt).toBe("2026-11-15T02:00:00.000Z"); // 6 PM PST (after DST ends Nov 1)
    expect(ok.ok && ok.data.eventLocation).toBe("Ventura College");
    // A draft event may leave the date and place for later.
    expect(parsePostForm(form({ ...event }), "draft", NOW).ok).toBe(true);
  });

  it("drops event fields from posts that are not events", () => {
    const r = parsePostForm(form({ type: "update", event_starts_at: "2026-11-14T18:00", event_location: "Oxnard" }), "publish", NOW);
    expect(r.ok && [r.data.eventStartsAt, r.data.eventLocation]).toEqual([null, null]);
  });

  it("reads only string fields out of FormData", () => {
    const fd = new FormData();
    fd.set("title", "Hello");
    fd.set("type", "update");
    fd.set("body", "Body");
    fd.set("excerpt", new Blob(["x"]) as unknown as string);
    const rec = postFormRecord(fd);
    expect(rec).toMatchObject({ title: "Hello", type: "update", body: "Body", link_url: "" });
  });
});

describe("decidePostSave (quota decisions, frozen time)", () => {
  it("blocks a second Monthly post in the same month and reopens next month", () => {
    const first = decidePostSave({ intent: "publish", existing: null, membership: monthly, takenPeriodKeys: [], now: at("2026-10-05T18:00:00Z") });
    expect(first).toEqual({
      ok: true,
      mode: "publish",
      status: "published",
      periodKey: "2026-10",
      publishedAt: "2026-10-05T18:00:00.000Z",
      consumesPost: true,
    });

    const second = decidePostSave({ intent: "publish", existing: null, membership: monthly, takenPeriodKeys: ["2026-10"], now: at("2026-10-20T18:00:00Z") });
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.error).toContain("You've used this month's post.");
      expect(second.error).toContain("Your next post opens on Sunday, November 1.");
    }

    // A second publish from a draft is blocked the same way.
    const fromDraft = decidePostSave({
      intent: "publish",
      existing: { status: "draft", periodKey: null, publishedAt: null },
      membership: monthly,
      takenPeriodKeys: ["2026-10"],
      now: at("2026-10-31T23:00:00Z"), // Oct 31, 4 PM Pacific
    });
    expect(fromDraft.ok).toBe(false);

    // 2026-11-01 07:00 UTC is midnight Pacific: the November post is open.
    const nextMonth = decidePostSave({ intent: "publish", existing: null, membership: monthly, takenPeriodKeys: ["2026-10"], now: at("2026-11-01T07:00:00Z") });
    expect(nextMonth.ok && nextMonth.periodKey).toBe("2026-11");
  });

  it("allows editing a published post inside its period without using a post", () => {
    const existing = { status: "published" as const, periodKey: "2026-10", publishedAt: "2026-10-05T18:00:00.000Z" };
    // The post's own key is excluded from takenPeriodKeys by the caller; even if another key for the
    // same period were present, an edit does not count against the quota.
    const edit = decidePostSave({ intent: "publish", existing, membership: monthly, takenPeriodKeys: [], now: at("2026-10-20T18:00:00Z") });
    expect(edit).toEqual({
      ok: true,
      mode: "edit-published",
      status: "published",
      periodKey: "2026-10",
      publishedAt: "2026-10-05T18:00:00.000Z",
      consumesPost: false,
    });
  });

  it("stops edits to a published post once its period has ended", () => {
    const existing = { status: "published" as const, periodKey: "2026-10", publishedAt: "2026-10-05T18:00:00.000Z" };
    const late = decidePostSave({ intent: "publish", existing, membership: monthly, takenPeriodKeys: [], now: at("2026-11-02T18:00:00Z") });
    expect(late).toEqual({ ok: false, error: "This post's month has ended, so it can't be edited. Write a new post instead." });
  });

  it("never turns a published post back into a draft", () => {
    const existing = { status: "published" as const, periodKey: "2026-10", publishedAt: "2026-10-05T18:00:00.000Z" };
    const r = decidePostSave({ intent: "draft", existing, membership: monthly, takenPeriodKeys: [], now: NOW });
    expect(r.ok).toBe(false);
  });

  it("saves drafts whatever the quota or membership, and drafts hold no period", () => {
    for (const membership of [monthly, null, { ...monthly, status: "lapsed" as const }]) {
      const r = decidePostSave({ intent: "draft", existing: null, membership, takenPeriodKeys: ["2026-10"], now: NOW });
      expect(r).toEqual({ ok: true, mode: "draft", status: "draft", periodKey: null, publishedAt: null, consumesPost: false });
    }
  });

  it("refuses posts hidden by moderation", () => {
    const r = decidePostSave({ intent: "publish", existing: { status: "hidden", periodKey: "2026-10", publishedAt: NOW.toISOString() }, membership: monthly, takenPeriodKeys: [], now: NOW });
    expect(r).toEqual({ ok: false, error: HIDDEN_POST_ERROR });
  });

  it("needs a membership that allows posting: active, trialing, or past due inside grace", () => {
    expect(decidePostSave({ intent: "publish", existing: null, membership: null, takenPeriodKeys: [], now: NOW }).ok).toBe(false);
    expect(decidePostSave({ intent: "publish", existing: null, membership: { ...monthly, status: "lapsed" }, takenPeriodKeys: [], now: NOW }).ok).toBe(false);
    expect(decidePostSave({ intent: "publish", existing: null, membership: { ...monthly, status: "trialing" }, takenPeriodKeys: [], now: NOW }).ok).toBe(true);
    const inGrace = { ...monthly, status: "past_due" as const, graceUntil: "2026-11-10T00:00:00.000Z" };
    expect(decidePostSave({ intent: "publish", existing: null, membership: inGrace, takenPeriodKeys: [], now: NOW }).ok).toBe(true);
    const afterGrace = decidePostSave({ intent: "publish", existing: null, membership: inGrace, takenPeriodKeys: [], now: at("2026-11-11T00:00:00Z") });
    expect(!afterGrace.ok && afterGrace.error).toMatch(/membership is not active/);
  });

  it("uses ISO weeks for Weekly members", () => {
    // Monday Nov 2 2026 is week 45; Sunday Nov 1 is still week 44.
    const sunday = decidePostSave({ intent: "publish", existing: null, membership: weekly, takenPeriodKeys: ["2026-W44"], now: at("2026-11-01T20:00:00Z") });
    expect(!sunday.ok && sunday.error).toContain("Monday, November 2");
    const monday = decidePostSave({ intent: "publish", existing: null, membership: weekly, takenPeriodKeys: ["2026-W44"], now: at("2026-11-02T09:00:00Z") });
    expect(monday.ok && monday.periodKey).toBe("2026-W45");
  });
});

describe("takenPeriodKeys", () => {
  it("counts every other post that holds a period key, hidden ones included", () => {
    const posts = [
      { id: "a", periodKey: "2026-10" },
      { id: "b", periodKey: null },
      { id: "c", periodKey: "2026-09" },
    ];
    expect(takenPeriodKeys(posts)).toEqual(["2026-10", "2026-09"]);
    expect(takenPeriodKeys(posts, "a")).toEqual(["2026-09"]);
  });
});

describe("composerQuota (the Callout and Publish button)", () => {
  it("shows posts left this period and when the next one opens", () => {
    const open = composerQuota({ membership: monthly, takenPeriodKeys: [], now: NOW });
    expect(open).toMatchObject({ title: "1 of 1 post left this month", canPublish: true, publishHint: null, readOnly: false, periodKey: "2026-10" });
    expect(open.body).toBe("Publishing uses this month's post. Your next one opens on Sunday, November 1.");

    const used = composerQuota({ membership: monthly, takenPeriodKeys: ["2026-10"], now: NOW });
    expect(used).toMatchObject({ title: "0 of 1 post left this month", canPublish: false, publishHint: "Publishing opens again on Sunday, November 1." });
    expect(used.body).toContain("You can still save drafts.");
  });

  it("lets a published post in its period be saved and says it uses nothing", () => {
    const editing = { status: "published" as const, periodKey: "2026-10", publishedAt: NOW.toISOString() };
    const q = composerQuota({ membership: monthly, takenPeriodKeys: [], now: NOW, editing });
    expect(q).toMatchObject({ canPublish: true, readOnly: false, body: "Saving changes to this post does not use another post." });
    const ended = composerQuota({ membership: monthly, takenPeriodKeys: [], now: at("2026-11-03T18:00:00Z"), editing });
    expect(ended).toMatchObject({ canPublish: false, readOnly: true });
  });

  it("explains a missing or inactive membership and a hidden post", () => {
    expect(composerQuota({ membership: null, takenPeriodKeys: [], now: NOW })).toMatchObject({ canPublish: false, title: "No posts available" });
    expect(composerQuota({ membership: { ...monthly, status: "canceled" }, takenPeriodKeys: [], now: NOW })).toMatchObject({
      canPublish: false,
      publishHint: "Renew your membership to publish.",
    });
    const hidden = composerQuota({ membership: monthly, takenPeriodKeys: [], now: NOW, editing: { status: "hidden", periodKey: "2026-10", publishedAt: null } });
    expect(hidden).toMatchObject({ readOnly: true, canPublish: false });
  });

  it("says week for Weekly members, as in the demo dashboard", () => {
    expect(composerQuota({ membership: weekly, takenPeriodKeys: [], now: NOW }).title).toBe("1 of 1 post left this week");
  });
});
