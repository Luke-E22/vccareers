// @vitest-environment jsdom
/**
 * The member profile's `Latest news` band (SPEC 14 Phase 4: "member profiles show description,
 * hiring-for and news"). Seed mode has no posts, so the posts path is proven here with fixtures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { NewsPost } from "@/lib/data/types";

vi.mock("server-only", () => ({}));
const getNewsPosts = vi.fn();
vi.mock("@/lib/data/news", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/news")>()),
  getNewsPosts: (...args: unknown[]) => getNewsPosts(...args),
}));

import { PROFILE_NEWS_LIMIT, ProfileNews, loadProfileNews } from "./ProfileNews";

afterEach(cleanup);
beforeEach(() => getNewsPosts.mockReset());

const CURRI = { slug: "curri", name: "Curri", logo_url: null, industry: "transportation-logistics" };

function post(n: number, partial: Partial<NewsPost> = {}): NewsPost {
  const day = String(27 - n).padStart(2, "0");
  return {
    id: `post-${n}`,
    slug: `curri-post-${n}`,
    type: "update",
    title: `Curri post ${n}`,
    excerpt: `Excerpt ${n}.`,
    body: `Body of post ${n}.`,
    link_url: null,
    link_label: null,
    event_starts_at: null,
    event_location: null,
    published_at: `2026-10-${day}T17:00:00Z`,
    employer: CURRI,
    ...partial,
  };
}

/** Seven posts, newest first: one more than the profile shows. */
const POSTS: NewsPost[] = [
  post(1, { type: "opening", link_url: "https://example.com/apply", link_label: "Apply on our site" }),
  post(2, { type: "event", link_url: "https://example.com/register", event_starts_at: "2026-11-20T17:00:00Z" }),
  post(3, { type: "opening", link_url: null }),
  post(4, { excerpt: null, body: "No stored excerpt, so the card uses the start of the body." }),
  post(5),
  post(6),
  post(7),
];

const region = () => screen.getByRole("region", { name: "Latest news" });

describe("ProfileNews with posts", () => {
  it("shows the newest six as NewsCards, each linking to its post with the employer and date", () => {
    render(<ProfileNews employerName="Curri" posts={POSTS} />);
    const items = within(region()).getAllByRole("listitem");
    expect(items).toHaveLength(PROFILE_NEWS_LIMIT);
    expect(PROFILE_NEWS_LIMIT).toBe(6);
    items.forEach((item, i) => {
      const p = POSTS[i]!;
      const link = within(item).getByRole("link");
      expect(link).toHaveAttribute("href", `/news/${p.slug}`);
      expect(within(item).getByRole("heading", { level: 3, name: p.title })).toBeInTheDocument();
      expect(link).toHaveTextContent("Curri");
      expect(item.querySelector("time")).toHaveAttribute("dateTime", p.published_at.slice(0, 10));
    });
    // The seventh post is left for /news.
    expect(within(region()).queryByText("Curri post 7")).toBeNull();
  });

  it("labels each card's link line as /news does (toNewsCardData)", () => {
    render(<ProfileNews employerName="Curri" posts={POSTS} />);
    const items = within(region()).getAllByRole("listitem");
    // An opening that links out is Apply, an event that links out is Register, anything else Read more.
    expect(items[0]).toHaveTextContent("Apply");
    expect(items[1]).toHaveTextContent("Register");
    expect(items[2]).toHaveTextContent("Read more");
    expect(items[2]).not.toHaveTextContent("Apply");
    expect(items[4]).toHaveTextContent("Read more");
    // Type Tags.
    expect(within(items[0]!).getByText("Opening")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Event")).toBeInTheDocument();
    expect(within(items[4]!).getByText("Update")).toBeInTheDocument();
    // A post with no stored excerpt shows one made from its body.
    expect(items[3]).toHaveTextContent("No stored excerpt, so the card uses the start of the body.");
  });

  it("has the Latest news h2, the From eyebrow and the All news ghost Button", () => {
    render(<ProfileNews employerName="Curri" posts={POSTS} />);
    expect(within(region()).getByRole("heading", { level: 2, name: "Latest news" })).toBeInTheDocument();
    expect(within(region()).getByText("From Curri")).toBeInTheDocument();
    const allNews = within(region()).getByRole("link", { name: "All news" });
    expect(allNews).toHaveAttribute("href", "/news");
    expect(allNews.className).toContain("vcc-btn--ghost");
    expect(within(region()).queryByText(/No news from Curri yet/)).toBeNull();
  });

  it("never shows an employer-written logo from another host", () => {
    render(
      <ProfileNews
        employerName="Curri"
        posts={[post(1, { employer: { ...CURRI, logo_url: "https://evil.example.com/logo.png" } })]}
      />,
    );
    expect(within(region()).queryByRole("img")).toBeNull();
  });
});

describe("ProfileNews without posts", () => {
  it("says what to do next and links to all news", () => {
    render(<ProfileNews employerName="Curri" posts={[]} />);
    expect(region()).toHaveTextContent("No news from Curri yet. See what other Ventura County employers are posting.");
    expect(within(region()).getByRole("link", { name: "See all news" })).toHaveAttribute("href", "/news");
    expect(within(region()).queryByRole("link", { name: "All news" })).toBeNull();
    expect(within(region()).queryAllByRole("listitem")).toHaveLength(0);
  });
});

describe("loadProfileNews", () => {
  it("reads a member's newest posts by employer slug, at most six", async () => {
    getNewsPosts.mockResolvedValue({ items: POSTS, total: POSTS.length, page: 1, perPage: 6, totalPages: 2 });
    const posts = await loadProfileNews({ slug: "curri", status: "member" });
    expect(getNewsPosts).toHaveBeenCalledTimes(1);
    expect(getNewsPosts).toHaveBeenCalledWith({ employer: "curri", perPage: PROFILE_NEWS_LIMIT });
    expect(posts.map((p) => p.id)).toEqual(POSTS.slice(0, 6).map((p) => p.id));
  });

  it.each(["basic", "lapsed"] as const)("reads nothing for a %s listing (no news band)", async (status) => {
    expect(await loadProfileNews({ slug: "haas-automation", status })).toEqual([]);
    expect(getNewsPosts).not.toHaveBeenCalled();
  });
});
