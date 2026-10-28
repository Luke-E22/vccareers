// @vitest-environment jsdom
/**
 * Load more past the data layer: the link is the next page's URL (works with no JavaScript), a
 * click pushes it without a reload, and once the server renders the longer list focus moves to the
 * first new card. The seed sample has 20 rows, so e2e never shows this button.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EMPTY_DIRECTORY_QUERY, type DirectoryQuery } from "@/lib/data/directory";
import type { EmployerCardData } from "@/lib/data/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { DirectoryGrid } from "./DirectoryGrid";
import { DirectoryLoadMore } from "./DirectoryLoadMore";
import { DirectoryProvider } from "./DirectoryProvider";

const scrollIntoView = vi.fn();
beforeEach(() => {
  push.mockReset();
  scrollIntoView.mockReset();
  // jsdom has no layout, so no scrollIntoView.
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(cleanup);

function employers(n: number): EmployerCardData[] {
  return Array.from({ length: n }, (_, i) => ({
    slug: `employer-${i}`,
    href: `/directory/employer-${i}`,
    name: `Employer ${i}`,
    city: "Oxnard",
    cities: ["Oxnard"],
    region: ["west"],
    industry: "Manufacturing",
    industrySlug: "manufacturing",
    summary: "Makes things in Oxnard.",
    logoUrl: null,
    status: "basic",
    hiringFor: [],
  }));
}

function View({ query, shown, total }: { query: DirectoryQuery; shown: number; total: number }) {
  return (
    <DirectoryProvider query={query}>
      <DirectoryGrid employers={employers(shown)} />
      {total > shown ? <DirectoryLoadMore query={query} pagesShown={query.page} shown={shown} /> : null}
    </DirectoryProvider>
  );
}

describe("DirectoryLoadMore", () => {
  it("links to the next page's URL, keeping the search and filters", () => {
    render(
      <View query={{ ...EMPTY_DIRECTORY_QUERY, q: "oxnard", industry: "manufacturing" }} shown={24} total={60} />,
    );
    expect(screen.getByRole("link", { name: "Load more" })).toHaveAttribute(
      "href",
      "/directory?q=oxnard&industry=manufacturing&page=2",
    );
  });

  it("from page 2 links to page 3", () => {
    render(<View query={{ ...EMPTY_DIRECTORY_QUERY, page: 2 }} shown={48} total={60} />);
    expect(screen.getByRole("link", { name: "Load more" })).toHaveAttribute("href", "/directory?page=3");
  });

  it("pushes ?page=2 without a reload, then focuses the first new card", async () => {
    const page1 = { ...EMPTY_DIRECTORY_QUERY };
    const { rerender } = render(<View query={page1} shown={24} total={60} />);
    const loadMore = screen.getByRole("link", { name: "Load more" });
    loadMore.focus();

    fireEvent.click(loadMore);
    expect(push).toHaveBeenCalledWith("/directory?page=2", { scroll: false });

    // The server renders page 2: 48 cards, the query now at page 2.
    await act(async () => {
      rerender(<View query={{ ...page1, page: 2 }} shown={48} total={60} />);
    });
    const firstNew = document.querySelector<HTMLElement>('#directory-results-list [data-directory-index="24"] a');
    expect(firstNew).not.toBeNull();
    expect(firstNew).toHaveFocus();
    expect(firstNew).toHaveAttribute("href", "/join?employer=employer-24");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("leaves focus alone on a Back or Forward that nobody asked to focus", async () => {
    const { rerender } = render(<View query={{ ...EMPTY_DIRECTORY_QUERY, page: 2 }} shown={48} total={60} />);
    const loadMore = screen.getByRole("link", { name: "Load more" });
    loadMore.focus();
    await act(async () => {
      rerender(<View query={{ ...EMPTY_DIRECTORY_QUERY }} shown={24} total={60} />);
    });
    expect(screen.getByRole("link", { name: "Load more" })).toHaveFocus();
  });
});
