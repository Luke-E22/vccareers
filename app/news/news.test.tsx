// @vitest-environment jsdom
/**
 * /news and /news/[slug] rendered with fixture posts (seed mode has none, so the e2e test only
 * sees the empty state). lib/data reads are faked; everything else is the real page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
const sendPostEvent = vi.fn();
vi.mock("@/components/news/beacon", () => ({ sendPostEvent: (e: unknown) => sendPostEvent(e) }));
vi.mock("./[slug]/actions", () => ({ reportNewsPost: vi.fn(async () => ({ status: "done", message: "Thanks." })) }));
vi.mock("@/app/newsletter/actions", () => ({ subscribeToNewsletter: vi.fn() }));

const feed = vi.fn();
const post = vi.fn();
const more = vi.fn();
vi.mock("@/lib/data/news", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/news")>()),
  getNewsFeed: (q: unknown) => feed(q),
  getNewsPost: (slug: string) => post(slug),
  getMorePostsFromEmployer: (...args: unknown[]) => more(...args),
}));
vi.mock("@/lib/data/industries", () => ({
  getIndustries: async () => [
    { id: "i1", slug: "healthcare", name: "Healthcare", description: null, icon: null, sort_order: 1 },
    { id: "i2", slug: "manufacturing", name: "Manufacturing", description: null, icon: null, sort_order: 2 },
  ],
}));

import { EVENT, OPENING, UPDATE, newsPostFixture } from "@/components/news/fixtures";
import NewsPostPage, { generateMetadata as postMetadata, revalidate } from "./[slug]/page";
import NewsPage, { generateMetadata as feedMetadata } from "./page";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T17:00:00Z"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  feed.mockReset();
  post.mockReset();
  more.mockReset();
  sendPostEvent.mockReset();
});

const sp = (v: Record<string, string> = {}) => ({ searchParams: Promise.resolve(v) });

/**
 * axe-core in jsdom: the structural WCAG A and AA rules (names, roles, ARIA, lists, landmarks).
 * jsdom has no layout, so color contrast is left to the Playwright run.
 */
async function axeViolations(root: HTMLElement): Promise<string[]> {
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe("/news", () => {
  it("renders the h1, both filter groups and the posts newest first", async () => {
    feed.mockResolvedValue({ items: [OPENING, EVENT, UPDATE], total: 3, pages: 1, perPage: 24, hasMore: false });
    render(await NewsPage(sp()));
    expect(screen.getByRole("heading", { level: 1, name: "News from local employers" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Type" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Industry" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Now hiring medical assistants",
      "Open house for students",
      "New clinic hours",
    ]);
    expect(screen.getByText("3 posts")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("link", { name: "Load more" })).toBeNull();
    expect(feed).toHaveBeenCalledWith({ type: undefined, industry: undefined, pages: 1 });
  });

  it("passes the URL filters to the feed and presses the matching chips", async () => {
    feed.mockResolvedValue({ items: [EVENT], total: 1, pages: 1, perPage: 24, hasMore: false });
    render(await NewsPage(sp({ type: "event", industry: "manufacturing" })));
    expect(feed).toHaveBeenCalledWith({ type: "event", industry: "manufacturing", pages: 1 });
    expect(within(screen.getByRole("group", { name: "Type" })).getByRole("button", { name: "Events" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("group", { name: "Industry" })).getByRole("button", { name: "Manufacturing" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows Load more to the next page, jumping to the first new card", async () => {
    const items = Array.from({ length: 24 }, (_, i) =>
      newsPostFixture({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, slug: `post-${i + 1}-2026-10-01` }),
    );
    feed.mockResolvedValue({ items, total: 61, pages: 1, perPage: 24, hasMore: true });
    render(await NewsPage(sp({ type: "opening" })));
    expect(screen.getByText("Showing 24 of 61 posts")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Load more" })).toHaveAttribute("href", "/news?type=opening&page=2#post-25");
  });

  it("a feed with posts has no axe violations", async () => {
    vi.useRealTimers();
    feed.mockResolvedValue({ items: [OPENING, EVENT, UPDATE], total: 30, pages: 1, perPage: 24, hasMore: true });
    const { container } = render(<main>{await NewsPage(sp({ type: "opening" }))}</main>);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("before the first post shows no filters, only the starts-soon card (seed mode, audit Q14/G9)", async () => {
    feed.mockResolvedValue({ items: [], total: 0, pages: 1, perPage: 24, hasMore: false });
    render(await NewsPage(sp()));
    expect(screen.getByRole("heading", { level: 1, name: "News from local employers" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Type" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Industry" })).toBeNull();
    expect(screen.queryByText("No posts")).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Employer news starts soon" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Take the career quiz" })).toHaveAttribute("href", "/quiz");
    expect(screen.queryByRole("link", { name: "Post news as an employer" })).toBeNull();
    expect(document.querySelector('main a[href^="/join"], a[href="/join"]')).toBeNull();
    // Unfiltered: one feed read is enough to know there are no posts.
    expect(feed).toHaveBeenCalledTimes(1);
  });

  it("a filtered URL before the first post shows the starts-soon card too, not No posts match", async () => {
    feed.mockResolvedValue({ items: [], total: 0, pages: 1, perPage: 24, hasMore: false });
    render(await NewsPage(sp({ type: "event" })));
    expect(feed).toHaveBeenNthCalledWith(1, { type: "event", industry: undefined, pages: 1 });
    expect(feed).toHaveBeenNthCalledWith(2, {});
    expect(screen.getByRole("heading", { name: "Employer news starts soon" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "No posts match these filters" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Type" })).toBeNull();
  });

  it("a filter that matches nothing while other posts exist keeps the filters and offers to clear them", async () => {
    feed
      .mockResolvedValueOnce({ items: [], total: 0, pages: 1, perPage: 24, hasMore: false })
      .mockResolvedValueOnce({ items: [OPENING], total: 1, pages: 1, perPage: 24, hasMore: false });
    render(await NewsPage(sp({ type: "event" })));
    expect(screen.getByRole("group", { name: "Type" })).toBeInTheDocument();
    expect(screen.getByText("No posts")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No posts match these filters" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Employer news starts soon" })).toBeNull();
  });

  it("the starts-soon page has no axe violations", async () => {
    vi.useRealTimers();
    feed.mockResolvedValue({ items: [], total: 0, pages: 1, perPage: 24, hasMore: false });
    const { container } = render(<main>{await NewsPage(sp())}</main>);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("has unique metadata per filter view, canonical without Load more pages", async () => {
    const plain = await feedMetadata(sp());
    const filtered = await feedMetadata(sp({ type: "event", industry: "healthcare", page: "3" }));
    expect(plain.title).toBe("News from local employers");
    expect(filtered.title).toBe("Events from local employers: Healthcare");
    expect(plain.description).not.toBe(filtered.description);
    expect(filtered.alternates?.canonical).toBe("/news?type=event&industry=healthcare");
  });
});

describe("/news/[slug]", () => {
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

  it("is ISR with a ten minute revalidate", () => {
    expect(revalidate).toBe(600);
  });

  it("renders the by-line, title, date, body, the post's one link Button and More from", async () => {
    post.mockResolvedValue(OPENING);
    more.mockResolvedValue([UPDATE]);
    render(await NewsPostPage(params(OPENING.slug)));

    expect(screen.getByRole("link", { name: "Example Clinic" })).toHaveAttribute("href", "/directory/example-clinic");
    expect(screen.getByRole("heading", { level: 1, name: "Now hiring medical assistants" })).toBeInTheDocument();
    expect(screen.getByText(/Posted by Example Clinic on/)).toHaveTextContent("October 26, 2026");
    expect(screen.getByText("two full-time openings").tagName).toBe("STRONG");

    const apply = screen.getByRole("link", { name: /^Apply/ });
    expect(apply).toHaveAttribute("href", "https://example.com/jobs/ma");
    expect(apply.getAttribute("rel")?.split(" ").sort()).toEqual(["nofollow", "noopener", "ugc"]);
    apply.addEventListener("click", (e) => e.preventDefault());
    apply.click();
    expect(sendPostEvent).toHaveBeenCalledWith({ employer: "example-clinic", kind: "post_click", post: OPENING.id });
    // The view beacon fired on mount.
    expect(sendPostEvent).toHaveBeenCalledWith({ employer: "example-clinic", kind: "post_view", post: OPENING.id });

    expect(more).toHaveBeenCalledWith("example-clinic", OPENING.slug, 3);
    expect(screen.getByRole("heading", { level: 2, name: "More from Example Clinic" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "New clinic hours" })).toBeInTheDocument();
    expect(screen.getByText("Report this post")).toBeInTheDocument();
  });

  it("an event shows when and where and carries Event JSON-LD", async () => {
    post.mockResolvedValue(EVENT);
    more.mockResolvedValue([]);
    const { container } = render(await NewsPostPage(params(EVENT.slug)));
    expect(screen.getByText("When")).toBeInTheDocument();
    expect(screen.getByText("Example Works, 100 Example Way, Camarillo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Register/ })).toHaveAttribute("href", "https://example.com/register");
    expect(screen.queryByText(/More from/)).toBeNull();
    const ld = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.innerHTML) as Array<{ "@type": string }>;
    expect(ld.map((d) => d["@type"])).toEqual(["BreadcrumbList", "Event"]);
  });

  it("a past event says so and drops its Register button", async () => {
    post.mockResolvedValue({ ...EVENT, event_starts_at: "2026-10-20T02:00:00Z" });
    more.mockResolvedValue([]);
    render(await NewsPostPage(params(EVENT.slug)));
    expect(screen.getByText("This event has passed")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Register/ })).toBeNull();
  });

  it("an unsafe or missing link renders no Button", async () => {
    post.mockResolvedValue({ ...OPENING, link_url: "javascript:alert(1)" });
    more.mockResolvedValue([]);
    render(await NewsPostPage(params(OPENING.slug)));
    expect(screen.queryByRole("link", { name: /^Apply/ })).toBeNull();
  });

  it("a post page with its Report confirmation open has no axe violations", async () => {
    vi.useRealTimers();
    post.mockResolvedValue(EVENT);
    more.mockResolvedValue([OPENING, UPDATE]);
    const { container } = render(<main>{await NewsPostPage(params(EVENT.slug))}</main>);
    await userEvent.click(screen.getByText("Report this post").closest("summary")!);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("has unique metadata, and a missing post is a noindex 404", async () => {
    post.mockResolvedValue(OPENING);
    const meta = await postMetadata(params(OPENING.slug));
    expect(meta.title).toBe("Now hiring medical assistants: Example Clinic");
    expect(meta.description).toBe("Two full-time openings at our Oxnard clinic.");
    expect(meta.alternates?.canonical).toBe(`/news/${OPENING.slug}`);

    post.mockResolvedValue(null);
    expect((await postMetadata(params("gone"))).robots).toEqual({ index: false, follow: false });
    await expect(NewsPostPage(params("gone"))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });
});
