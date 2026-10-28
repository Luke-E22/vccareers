import { describe, expect, it } from "vitest";
import {
  feedCountLine,
  feedItemId,
  hasNewsFilters,
  newsCanonicalPath,
  newsHref,
  newsViewMeta,
  parseNewsSearchParams,
} from "./filters";

const INDUSTRIES = ["healthcare", "manufacturing"];

describe("parseNewsSearchParams", () => {
  it("reads type, industry and page", () => {
    expect(parseNewsSearchParams({ type: "event", industry: "healthcare", page: "3" }, INDUSTRIES)).toEqual({
      type: "event",
      industry: "healthcare",
      page: 3,
    });
  });

  it("treats empty values (a chip that clears a filter without JavaScript) as no filter", () => {
    expect(parseNewsSearchParams({ type: "", industry: "" })).toEqual({ type: null, industry: null, page: 1 });
  });

  it("ignores unknown types and industries instead of showing an empty feed", () => {
    expect(parseNewsSearchParams({ type: "job", industry: "space-mining" }, INDUSTRIES)).toEqual({ type: null, industry: null, page: 1 });
    expect(parseNewsSearchParams({ industry: "Not A Slug!" })).toMatchObject({ industry: null });
  });

  it("is case-insensitive and takes the last of repeated params", () => {
    expect(parseNewsSearchParams({ type: ["update", "OPENING"], industry: "HEALTHCARE" }, INDUSTRIES)).toMatchObject({
      type: "opening",
      industry: "healthcare",
    });
  });

  it("clamps page to 1..20 and ignores junk", () => {
    expect(parseNewsSearchParams({ page: "0" }).page).toBe(1);
    expect(parseNewsSearchParams({ page: "999" }).page).toBe(20);
    expect(parseNewsSearchParams({ page: "2abc" }).page).toBe(1);
    expect(parseNewsSearchParams({ page: "-4" }).page).toBe(1);
  });
});

describe("newsHref and metadata", () => {
  it("builds URLs in a fixed order and leaves page 1 out", () => {
    expect(newsHref({})).toBe("/news");
    expect(newsHref({ industry: "healthcare", type: "opening", page: 1 })).toBe("/news?type=opening&industry=healthcare");
    expect(newsHref({ type: "event", page: 2 }, feedItemId(25))).toBe("/news?type=event&page=2#post-25");
  });

  it("round-trips through the parser", () => {
    const state = { type: "update" as const, industry: "manufacturing", page: 4 };
    const url = new URL(newsHref(state), "http://localhost");
    expect(parseNewsSearchParams(Object.fromEntries(url.searchParams), INDUSTRIES)).toEqual(state);
  });

  it("canonical drops Load more pages", () => {
    expect(newsCanonicalPath({ type: "opening", industry: null })).toBe("/news?type=opening");
  });

  it("gives every filter combination its own title and description", () => {
    const views = [
      newsViewMeta({ type: null, industry: null }, null),
      newsViewMeta({ type: "opening", industry: null }, null),
      newsViewMeta({ type: null, industry: "healthcare" }, "Healthcare"),
      newsViewMeta({ type: "event", industry: "healthcare" }, "Healthcare"),
    ];
    expect(views.map((v) => v.title)).toEqual([
      "News from local employers",
      "Openings from local employers",
      "News from local employers: Healthcare",
      "Events from local employers: Healthcare",
    ]);
    expect(new Set(views.map((v) => v.description)).size).toBe(views.length);
    expect(views[3]!.description).toBe("The latest events from Ventura County employers in healthcare, posted in their own words.");
    for (const v of views) expect(v.title + v.description).not.toMatch(/!/);
  });

  it("hasNewsFilters and the count line", () => {
    expect(hasNewsFilters({ type: null, industry: null })).toBe(false);
    expect(hasNewsFilters({ type: "event", industry: null })).toBe(true);
    expect(feedCountLine(0, 0)).toBe("No posts");
    expect(feedCountLine(1, 1)).toBe("1 post");
    expect(feedCountLine(3, 3)).toBe("3 posts");
    expect(feedCountLine(24, 61)).toBe("Showing 24 of 61 posts");
  });
});
