/**
 * lib/data/news.ts: the pure helpers (excerptFromBody, postSlug), the feed rules that mirror RLS in
 * seed mode (events after their date hide, lapsed memberships hide), the report threshold logic,
 * and the seed-mode reads. Fixtures are fictional (Example Clinic, Sample Logistics...).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import {
  EXCERPT_MAX_LENGTH,
  NEWS_MAX_PAGES,
  REPORT_HIDE_THRESHOLD,
  applyReport,
  cardLinkLabel,
  clampFeedPages,
  countyDateKey,
  eventHasPassed,
  excerptFromBody,
  getEmployerPost,
  getEmployerPosts,
  getMorePostsFromEmployer,
  getNewsFeed,
  getNewsPost,
  getNewsPosts,
  isPubliclyVisible,
  markdownToPlainText,
  membershipShowsPosts,
  nextReportState,
  postExcerpt,
  postLinkLabel,
  postSlug,
  safePostLink,
  selectFeed,
  seedFeedCandidates,
  toNewsCardData,
  withSlugSuffix,
  type FeedCandidate,
  type ReportStore,
  type ReportablePost,
} from "./news";
import { getSeedStore } from "./seed-store";

// 10am Pacific (PDT) on Wednesday, October 28 2026. The county day began at 07:00 UTC.
const NOW = new Date("2026-10-28T17:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();
const ahead = (days: number) => new Date(NOW.getTime() + days * DAY_MS).toISOString();

const IS_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------------------------------------------------------------------------------------------
// excerptFromBody
// ---------------------------------------------------------------------------------------------

describe("excerptFromBody", () => {
  it("returns a short plain body as it is", () => {
    expect(excerptFromBody("We are hiring two dispatchers in Oxnard.")).toBe("We are hiring two dispatchers in Oxnard.");
  });

  it("turns the composer's markdown into plain text", () => {
    const body = [
      "**Now hiring** CNC operators for the *day shift*.",
      "",
      "- Paid training",
      "- Benefits from day one",
      "1. Apply online",
      "2. Interview in Oxnard",
      "",
      "[See the openings](https://example.com/jobs) or email <mailto:jobs@example.com>.",
    ].join("\n");
    expect(markdownToPlainText(body)).toBe(
      "Now hiring CNC operators for the day shift. Paid training Benefits from day one Apply online Interview in Oxnard See the openings or email jobs@example.com.",
    );
    expect(excerptFromBody("**Now hiring** CNC operators.\n\n- Paid training\n- [Apply](https://example.com/jobs)")).toBe(
      "Now hiring CNC operators. Paid training Apply",
    );
  });

  it("drops HTML tags, images, headings, quotes, code fences and rules", () => {
    expect(markdownToPlainText("<b>Bold</b> claim")).toBe("Bold claim");
    expect(markdownToPlainText("# Open house\n\n> Doors at 6\n\n---\n\n```\ncode\n```\n![Our shop](https://example.com/a.png)")).toBe(
      "Open house Doors at 6 code Our shop",
    );
  });

  it("keeps underscores inside words and literal asterisks with spaces around them", () => {
    expect(markdownToPlainText("Use the job_code field. 5 * 3 = 15.")).toBe("Use the job_code field. 5 * 3 = 15.");
    expect(markdownToPlainText("_Paid_ and __unpaid__ \\*escaped\\*")).toBe("Paid and unpaid *escaped*");
  });

  it("cuts a long body under 160 characters at a word, with an ellipsis and nothing else added", () => {
    const body = `${"Our warehouse team in Camarillo is growing and we are looking for people who like to keep things moving. ".repeat(4)}`;
    const excerpt = excerptFromBody(body);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(EXCERPT_MAX_LENGTH);
    expect(Array.from(excerpt).length).toBeLessThan(160);
    expect(excerpt.endsWith("…")).toBe(true);
    // Every word before the ellipsis is the employer's, in order.
    const words = excerpt.slice(0, -1).split(" ");
    expect(body.replace(/\s+/g, " ").startsWith(words.join(" "))).toBe(true);
    expect(excerpt).not.toMatch(/[\s.,]…$/);
  });

  it("counts code points, as Postgres char_length does", () => {
    const body = "🚚".repeat(200);
    const excerpt = excerptFromBody(body);
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(EXCERPT_MAX_LENGTH);
    // No broken surrogate pair.
    expect(excerpt).toBe(`${"🚚".repeat(EXCERPT_MAX_LENGTH - 1)}…`);
  });

  it("returns an empty string for an empty body", () => {
    expect(excerptFromBody("")).toBe("");
    expect(excerptFromBody("   \n\n  ")).toBe("");
  });

  it("postExcerpt prefers the stored excerpt", () => {
    expect(postExcerpt({ excerpt: "Stored.", body: "Body text." })).toBe("Stored.");
    expect(postExcerpt({ excerpt: null, body: "**Body** text." })).toBe("Body text.");
    expect(postExcerpt({ excerpt: "  ", body: "Body text." })).toBe("Body text.");
  });
});

// ---------------------------------------------------------------------------------------------
// postSlug
// ---------------------------------------------------------------------------------------------

describe("postSlug", () => {
  it("is the kebab title plus the county day", () => {
    expect(postSlug("Now hiring CNC operators", NOW)).toBe("now-hiring-cnc-operators-2026-10-28");
  });

  it("uses the Ventura County day, not the UTC day", () => {
    // 03:00 UTC on the 29th is 8pm on the 28th in Ventura County.
    expect(postSlug("Open house", new Date("2026-10-29T03:00:00Z"))).toBe("open-house-2026-10-28");
    expect(countyDateKey("2026-11-02")).toBe("2026-11-02");
  });

  it("folds accents, drops apostrophes and spells out &", () => {
    expect(postSlug("Café crew & Señor's kitchen: now open", "2026-10-28")).toBe("cafe-crew-and-senors-kitchen-now-open-2026-10-28");
  });

  it("cuts a long title at a word, at most 60 characters", () => {
    const slug = postSlug("Summer internship program for high school students who want to learn welding and fabrication", "2026-10-28");
    const head = slug.replace(/-2026-10-28$/, "");
    expect(head.length).toBeLessThanOrEqual(60);
    expect("summer-internship-program-for-high-school-students-who-want-to-learn-welding".startsWith(head)).toBe(true);
    expect(head.endsWith("-")).toBe(false);
  });

  it("falls back to `post` when the title has no letters or digits", () => {
    expect(postSlug("!!! ???", "2026-10-28")).toBe("post-2026-10-28");
  });

  it("always satisfies public.is_slug", () => {
    for (const title of ["  Hello  World  ", "--Dash--", "Ünïcödé", "100% paid training", "a/b\\c", "🎉 Party 🎉", ""]) {
      expect(postSlug(title, NOW), title).toMatch(IS_SLUG);
    }
  });

  it("rejects an invalid date", () => {
    expect(() => postSlug("Title", "not a date")).toThrow(RangeError);
  });

  it("withSlugSuffix numbers a taken slug", () => {
    expect(withSlugSuffix("open-house-2026-10-28", 1)).toBe("open-house-2026-10-28");
    expect(withSlugSuffix("open-house-2026-10-28", 2)).toBe("open-house-2026-10-28-2");
    expect(withSlugSuffix("open-house-2026-10-28", 2)).toMatch(IS_SLUG);
  });
});

// ---------------------------------------------------------------------------------------------
// Link labels and card data
// ---------------------------------------------------------------------------------------------

describe("labels and links", () => {
  it("uses the employer's link label, else one by type", () => {
    expect(postLinkLabel({ type: "opening", link_label: "See the job" })).toBe("See the job");
    expect(postLinkLabel({ type: "opening", link_label: null })).toBe("Apply");
    expect(postLinkLabel({ type: "event", link_label: " " })).toBe("Register");
    expect(postLinkLabel({ type: "update", link_label: null })).toBe("Read more");
  });

  it("card link line says Apply or Register only when the post links out", () => {
    expect(cardLinkLabel({ type: "opening", link_url: "https://example.com" })).toBe("Apply");
    expect(cardLinkLabel({ type: "event", link_url: "https://example.com" })).toBe("Register");
    expect(cardLinkLabel({ type: "opening", link_url: null })).toBe("Read more");
    expect(cardLinkLabel({ type: "update", link_url: "https://example.com" })).toBe("Read more");
  });

  it("renders only http and https post links", () => {
    expect(safePostLink("https://example.com/jobs?a=1")).toBe("https://example.com/jobs?a=1");
    expect(safePostLink(" http://example.com ")).toBe("http://example.com/");
    expect(safePostLink("javascript:alert(1)")).toBeNull();
    expect(safePostLink("mailto:jobs@example.com")).toBeNull();
    expect(safePostLink("/relative")).toBeNull();
    expect(safePostLink(null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------
// Feed rules
// ---------------------------------------------------------------------------------------------

let n = 0;
function candidate(over: {
  slug?: string;
  type?: "opening" | "update" | "event";
  status?: "draft" | "published" | "hidden";
  published_at?: string | null;
  event_starts_at?: string | null;
  industry?: string | null;
  employer?: string;
  employerStatus?: "basic" | "member" | "lapsed" | "hidden";
  employerPublished?: boolean;
  memberships?: FeedCandidate["memberships"];
}): FeedCandidate {
  n += 1;
  const slug = over.slug ?? `post-${n}`;
  return {
    post: {
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      slug,
      type: over.type ?? "update",
      title: `Title ${slug}`,
      excerpt: `Excerpt ${slug}.`,
      body: "",
      link_url: null,
      link_label: null,
      event_starts_at: over.event_starts_at ?? null,
      event_location: null,
      status: over.status ?? "published",
      published_at: over.published_at === undefined ? ago(1) : over.published_at,
    },
    employer: {
      slug: over.employer ?? "example-clinic",
      name: "Example Clinic",
      logo_url: null,
      industry: over.industry === undefined ? "healthcare" : over.industry,
      published: over.employerPublished ?? true,
      status: over.employerStatus ?? "member",
    },
    memberships: over.memberships ?? [{ status: "active", grace_until: ahead(30) }],
  };
}

const slugs = (posts: { slug: string }[]) => posts.map((p) => p.slug);

describe("feed: events hide after their date", () => {
  it("keeps an event through the county day it starts on, and drops it the day after", () => {
    const yesterday = candidate({ slug: "yesterday", type: "event", event_starts_at: "2026-10-28T02:00:00Z" }); // 7pm Oct 27 PDT
    const earlierToday = candidate({ slug: "earlier-today", type: "event", event_starts_at: "2026-10-28T08:00:00Z" }); // 1am today
    const tomorrow = candidate({ slug: "tomorrow", type: "event", event_starts_at: ahead(1) });
    const noDate = candidate({ slug: "no-date", type: "event", event_starts_at: null });
    const feed = selectFeed([yesterday, earlierToday, tomorrow, noDate], {}, NOW);
    expect(slugs(feed).sort()).toEqual(["earlier-today", "no-date", "tomorrow"]);
    expect(eventHasPassed(yesterday.post, NOW)).toBe(true);
    expect(eventHasPassed(earlierToday.post, NOW)).toBe(false);
  });

  it("only applies to events", () => {
    const update = candidate({ slug: "update-with-old-date", type: "update", event_starts_at: ago(10) });
    expect(slugs(selectFeed([update], {}, NOW))).toEqual(["update-with-old-date"]);
  });
});

describe("feed: posts from lapsed memberships hide (mirrors RLS in seed mode)", () => {
  const cases: Array<[string, FeedCandidate["memberships"], boolean]> = [
    ["active", [{ status: "active", grace_until: ago(400) }], true],
    ["trialing", [{ status: "trialing", grace_until: null }], true],
    ["past_due within grace", [{ status: "past_due", grace_until: ahead(5) }], true],
    ["canceled within grace", [{ status: "canceled", grace_until: ahead(1) }], true],
    ["canceled past grace", [{ status: "canceled", grace_until: ago(1) }], false],
    ["lapsed, even inside grace_until", [{ status: "lapsed", grace_until: ahead(10) }], false],
    ["no membership", [], false],
    ["an old lapsed and a new active membership", [{ status: "lapsed", grace_until: ago(30) }, { status: "active", grace_until: ahead(30) }], true],
  ];
  for (const [name, memberships, visible] of cases) {
    it(`${name}: ${visible ? "shows" : "hides"}`, () => {
      expect(membershipShowsPosts(memberships, NOW)).toBe(visible);
      const c = candidate({ memberships });
      expect(isPubliclyVisible(c, NOW)).toBe(visible);
      expect(selectFeed([c], {}, NOW)).toHaveLength(visible ? 1 : 0);
    });
  }

  it("hides drafts, hidden posts, future posts and posts of hidden or unpublished employers", () => {
    const shown = candidate({ slug: "shown" });
    const hidden = [
      candidate({ status: "draft", published_at: null }),
      candidate({ status: "hidden" }),
      candidate({ published_at: ahead(1) }),
      candidate({ published_at: null }),
      candidate({ employerStatus: "hidden" }),
      candidate({ employerPublished: false }),
      candidate({ employerStatus: "lapsed", memberships: [{ status: "lapsed", grace_until: ago(1) }] }),
    ];
    expect(slugs(selectFeed([shown, ...hidden], {}, NOW))).toEqual(["shown"]);
  });
});

describe("feed: order and filters", () => {
  const a = candidate({ slug: "a-opening-health", type: "opening", industry: "healthcare", published_at: ago(3) });
  const b = candidate({ slug: "b-update-mfg", type: "update", industry: "manufacturing", employer: "sample-works", published_at: ago(1) });
  const c = candidate({ slug: "c-event-health", type: "event", industry: "healthcare", event_starts_at: ahead(7), published_at: ago(2) });
  const d = candidate({ slug: "d-opening-none", type: "opening", industry: null, employer: "sample-works", published_at: ago(5) });
  const all = [a, b, c, d];

  it("is newest first", () => {
    expect(slugs(selectFeed(all, {}, NOW))).toEqual(["b-update-mfg", "c-event-health", "a-opening-health", "d-opening-none"]);
  });

  it("filters by type, by industry and by both", () => {
    expect(slugs(selectFeed(all, { type: "opening" }, NOW))).toEqual(["a-opening-health", "d-opening-none"]);
    expect(slugs(selectFeed(all, { industry: "healthcare" }, NOW))).toEqual(["c-event-health", "a-opening-health"]);
    expect(slugs(selectFeed(all, { type: "event", industry: "healthcare" }, NOW))).toEqual(["c-event-health"]);
    expect(selectFeed(all, { type: "event", industry: "manufacturing" }, NOW)).toEqual([]);
  });

  it("filters by employer and leaves one post out (More from)", () => {
    expect(slugs(selectFeed(all, { employer: "sample-works", excludeSlug: "b-update-mfg" }, NOW))).toEqual(["d-opening-none"]);
  });

  it("returns NewsPost shapes without the status, with the employer's public fields", () => {
    const [post] = selectFeed([a], {}, NOW);
    expect(post).not.toHaveProperty("status");
    expect(post?.employer).toEqual({ slug: "example-clinic", name: "Example Clinic", logo_url: null, industry: "healthcare" });
    expect(toNewsCardData(post!)).toMatchObject({
      href: "/news/a-opening-health",
      employer: { name: "Example Clinic", logoUrl: null },
      excerpt: "Excerpt a-opening-health.",
      linkLabel: "Read more",
    });
  });

  it("clamps Load more pages", () => {
    expect(clampFeedPages(undefined)).toBe(1);
    expect(clampFeedPages(0)).toBe(1);
    expect(clampFeedPages(3.7)).toBe(3);
    expect(clampFeedPages(999)).toBe(NEWS_MAX_PAGES);
    expect(clampFeedPages(Number.NaN)).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------------------------

function memoryStore(post: Omit<ReportablePost, "employer"> & { employer?: ReportablePost["employer"] }) {
  const row: ReportablePost = { employer: { slug: "example-clinic", name: "Example Clinic" }, ...post };
  const writes: number[] = [];
  let interfere = 0;
  const store: ReportStore & { row: ReportablePost; writes: number[]; interfereNext: (times: number) => void } = {
    row,
    writes,
    interfereNext(times) {
      interfere = times;
    },
    async read(id) {
      return id === row.id ? { ...row } : null;
    },
    async write(id, expected, next) {
      if (interfere > 0) {
        // Another reader's report lands between this read and this write.
        interfere -= 1;
        row.reported_count += 1;
      }
      if (id !== row.id || row.reported_count !== expected) return false;
      row.reported_count = next.reported_count;
      row.status = next.status;
      writes.push(next.reported_count);
      return true;
    },
  };
  return store;
}

const POST_ID = "00000000-0000-4000-8000-000000000999";

describe("reports", () => {
  it("nextReportState hides at the threshold", () => {
    expect(REPORT_HIDE_THRESHOLD).toBe(3);
    expect(nextReportState(0)).toEqual({ reported_count: 1, status: "published" });
    expect(nextReportState(1)).toEqual({ reported_count: 2, status: "published" });
    expect(nextReportState(2)).toEqual({ reported_count: 3, status: "hidden" });
  });

  it("the third report hides the post, and only that report is newly hidden", async () => {
    const store = memoryStore({ id: POST_ID, slug: "p", title: "P", status: "published", published_at: ago(1), reported_count: 0 });
    const r1 = await applyReport(store, POST_ID, { now: NOW });
    const r2 = await applyReport(store, POST_ID, { now: NOW });
    const r3 = await applyReport(store, POST_ID, { now: NOW });
    expect([r1, r2, r3].map((r) => (r.ok ? [r.reportedCount, r.hidden, r.newlyHidden] : r.reason))).toEqual([
      [1, false, false],
      [2, false, false],
      [3, true, true],
    ]);
    expect(store.row.status).toBe("hidden");
    // A hidden post takes no more reports.
    expect(await applyReport(store, POST_ID, { now: NOW })).toEqual({ ok: false, reason: "not_found" });
    expect(store.row.reported_count).toBe(3);
  });

  it("never loses a concurrent report: a stale write retries on the new count", async () => {
    const store = memoryStore({ id: POST_ID, slug: "p", title: "P", status: "published", published_at: ago(1), reported_count: 1 });
    store.interfereNext(1);
    const r = await applyReport(store, POST_ID, { now: NOW });
    // 1 + the other reader's report + this one = 3: hidden.
    expect(r).toMatchObject({ ok: true, reportedCount: 3, hidden: true, newlyHidden: true });
    expect(store.writes).toEqual([3]);
  });

  it("gives up after repeated conflicts", async () => {
    const store = memoryStore({ id: POST_ID, slug: "p", title: "P", status: "published", published_at: ago(1), reported_count: 0 });
    store.interfereNext(10);
    expect(await applyReport(store, POST_ID, { now: NOW, attempts: 3 })).toEqual({ ok: false, reason: "conflict" });
  });

  it("refuses drafts, future posts and unknown ids", async () => {
    const draft = memoryStore({ id: POST_ID, slug: "p", title: "P", status: "draft", published_at: null, reported_count: 0 });
    expect(await applyReport(draft, POST_ID, { now: NOW })).toEqual({ ok: false, reason: "not_found" });
    const future = memoryStore({ id: POST_ID, slug: "p", title: "P", status: "published", published_at: ahead(1), reported_count: 0 });
    expect(await applyReport(future, POST_ID, { now: NOW })).toEqual({ ok: false, reason: "not_found" });
    expect(await applyReport(future, "00000000-0000-4000-8000-000000000001", { now: NOW })).toEqual({ ok: false, reason: "not_found" });
  });
});

// ---------------------------------------------------------------------------------------------
// Seed mode (no Supabase): the seed files have no posts
// ---------------------------------------------------------------------------------------------

describe("seed mode", () => {
  it("has no seed posts, so every read is empty", async () => {
    expect(seedFeedCandidates(getSeedStore())).toEqual([]);
    expect(await getNewsPosts()).toEqual({ items: [], total: 0, page: 1, perPage: 24 });
    expect(await getNewsPosts({ type: "event", industry: "healthcare", page: 2 })).toEqual({ items: [], total: 0, page: 2, perPage: 24 });
    expect(await getNewsFeed({ pages: 3 })).toEqual({ items: [], total: 0, pages: 3, perPage: 24, hasMore: false });
    expect(await getNewsPost("anything")).toBeNull();
    expect(await getMorePostsFromEmployer("curri", "anything", 3)).toEqual([]);
  });

  it("dashboard reads are empty in demo mode (no Supabase)", async () => {
    expect(await getEmployerPosts("00000000-0000-4000-8000-000000000001")).toEqual([]);
    expect(await getEmployerPost("00000000-0000-4000-8000-000000000001", POST_ID)).toBeNull();
  });
});

describe("getEmployerPosts with a client", () => {
  it("reads the employer's posts, newest first, and throws on a database error", async () => {
    const calls: unknown[][] = [];
    const rows = [{ id: "x", slug: "x", status: "draft" }];
    const chain = (result: { data: unknown; error: unknown }) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) {
        q[m] = (...args: unknown[]) => {
          calls.push([m, ...args]);
          return q;
        };
      }
      q.then = (resolve: (v: unknown) => void) => resolve(result);
      return { from: (table: string) => (calls.push(["from", table]), q) };
    };
    const db = chain({ data: rows, error: null }) as unknown as Parameters<typeof getEmployerPosts>[1];
    expect(await getEmployerPosts("emp-1", db)).toEqual(rows);
    expect(calls).toContainEqual(["from", "news_posts"]);
    expect(calls).toContainEqual(["eq", "employer_id", "emp-1"]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);

    const failing = chain({ data: null, error: { message: "boom", code: "XX000" } }) as unknown as Parameters<typeof getEmployerPosts>[1];
    await expect(getEmployerPosts("emp-1", failing)).rejects.toThrow(/getEmployerPosts: boom/);
  });
});
