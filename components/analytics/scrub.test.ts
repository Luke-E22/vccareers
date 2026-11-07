/**
 * The analytics scrubber (a beforeSend hook that lib/analytics.ts runs on every page view and
 * event): every rule in scrub.ts. Students and employers must never reach analytics as a token, an
 * email, a results id or free text (SPEC 13.4, 13.6).
 */
import { describe, expect, it } from "vitest";
import { isBlockedPath, scrubAnalyticsEvent, scrubAnalyticsUrl } from "./scrub";

const O = "https://venturacountycareers.com";

describe("scrubAnalyticsUrl", () => {
  it("replaces the results session id with [id]", () => {
    expect(scrubAnalyticsUrl(`${O}/quiz/results/7d2c0d6e-3b1f-4a52-9f0e-2a9c8e6b1f10`)).toBe(`${O}/quiz/results/[id]`);
    expect(scrubAnalyticsUrl(`${O}/quiz/results/l1-Zm9vYmFy`)).toBe(`${O}/quiz/results/[id]`);
    expect(scrubAnalyticsUrl(`${O}/quiz/results/abc/`)).toBe(`${O}/quiz/results/[id]/`);
    expect(scrubAnalyticsUrl(`${O}/quiz/results/abc?school=1`)).toBe(`${O}/quiz/results/[id]?school=1`);
    // Not a results page: unchanged.
    expect(scrubAnalyticsUrl(`${O}/quiz/careers/registered-nurse`)).toBe(`${O}/quiz/careers/registered-nurse`);
    expect(scrubAnalyticsUrl(`${O}/quiz`)).toBe(`${O}/quiz`);
  });

  it("drops the newsletter confirm token", () => {
    expect(scrubAnalyticsUrl(`${O}/newsletter/confirm?token=eyJhbGciOiJIUzI1NiJ9.abc.def`)).toBe(`${O}/newsletter/confirm`);
  });

  it("drops sign-in next", () => {
    expect(scrubAnalyticsUrl(`${O}/sign-in?next=%2Fdashboard%2Fposts%2F12`)).toBe(`${O}/sign-in`);
    expect(scrubAnalyticsUrl(`${O}/sign-in?next=/admin&error=expired`)).toBe(`${O}/sign-in?error=expired`);
  });

  it("drops the Checkout session_id on /join/welcome and keeps the page", () => {
    expect(scrubAnalyticsUrl(`${O}/join/welcome?session_id=cs_test_a1B2c3D4e5F6`)).toBe(`${O}/join/welcome`);
  });

  it("drops any param named token, email, session_id or code, in any case", () => {
    expect(scrubAnalyticsUrl(`${O}/news?token=x&type=event`)).toBe(`${O}/news?type=event`);
    expect(scrubAnalyticsUrl(`${O}/contact?email=sam%40example.com`)).toBe(`${O}/contact`);
    expect(scrubAnalyticsUrl(`${O}/join?Session_Id=cs_1&employer=curri`)).toBe(`${O}/join?employer=curri`);
    expect(scrubAnalyticsUrl(`${O}/auth/callback?code=abc123&next=%2Fdashboard`)).toBe(`${O}/auth/callback`);
    expect(scrubAnalyticsUrl(`${O}/auth/callback?token_hash=pkce_1&type=magiclink`)).toBe(`${O}/auth/callback?type=magiclink`);
    expect(scrubAnalyticsUrl(`${O}/x?CODE=1&EMAIL=a`)).toBe(`${O}/x`);
  });

  it("drops params whose names mention a token, secret, password, email, session or key", () => {
    expect(scrubAnalyticsUrl(`${O}/x?access_token=a&refresh_token=b&api_key=c&user_email=d&sessionid=e&password=f&client_secret=g&page=2`)).toBe(
      `${O}/x?page=2`,
    );
  });

  it("drops any value that looks like an email address, whatever the param is called", () => {
    expect(scrubAnalyticsUrl(`${O}/directory?city=oxnard&who=sam@example.com`)).toBe(`${O}/directory?city=oxnard`);
    expect(scrubAnalyticsUrl(`${O}/directory?who=sam%40example.com`)).toBe(`${O}/directory`);
  });

  it("drops free-text search and keeps enum and slug filters", () => {
    expect(scrubAnalyticsUrl(`${O}/directory?q=my+name+is+sam&industry=health-care&city=oxnard&page=2`)).toBe(
      `${O}/directory?industry=health-care&city=oxnard&page=2`,
    );
    expect(scrubAnalyticsUrl(`${O}/directory/government/search?q=nurse&agency=county-of-ventura`)).toBe(
      `${O}/directory/government/search?agency=county-of-ventura`,
    );
    expect(scrubAnalyticsUrl(`${O}/directory/curri?from=featured`)).toBe(`${O}/directory/curri?from=featured`);
    expect(scrubAnalyticsUrl(`${O}/news?type=opening&industry=manufacturing`)).toBe(`${O}/news?type=opening&industry=manufacturing`);
  });

  it("sends only the site's own parameters, so one added by hand never leaves the browser", () => {
    expect(scrubAnalyticsUrl(`${O}/contact?topic=privacy&name=Jane%20Doe`)).toBe(`${O}/contact?topic=privacy`);
    expect(scrubAnalyticsUrl(`${O}/quiz?school=rio-mesa&phone=8055550100&utm_source=x`)).toBe(`${O}/quiz?school=rio-mesa`);
    expect(scrubAnalyticsUrl(`${O}/join?tier=monthly&employer=curri`)).toBe(`${O}/join?tier=monthly&employer=curri`);
    expect(scrubAnalyticsUrl(`${O}/directory?city=${"x".repeat(81)}`)).toBe(`${O}/directory`);
  });

  it("redacts a path segment that looks like an email address", () => {
    expect(scrubAnalyticsUrl(`${O}/directory/foo@bar.com`)).toBe(`${O}/directory/[redacted]`);
    expect(scrubAnalyticsUrl(`${O}/news/sam%40example.com/x`)).toBe(`${O}/news/[redacted]/x`);
  });

  it("drops the hash (tokens can ride there)", () => {
    expect(scrubAnalyticsUrl(`${O}/auth/callback#access_token=abc&type=magiclink`)).toBe(`${O}/auth/callback`);
    expect(scrubAnalyticsUrl(`${O}/about#schools`)).toBe(`${O}/about`);
  });

  it("sends nothing for /admin and /dashboard pages", () => {
    expect(scrubAnalyticsUrl(`${O}/admin`)).toBeNull();
    expect(scrubAnalyticsUrl(`${O}/admin/employers?q=haas`)).toBeNull();
    expect(scrubAnalyticsUrl(`${O}/dashboard`)).toBeNull();
    expect(scrubAnalyticsUrl(`${O}/dashboard/posts/123`)).toBeNull();
    expect(scrubAnalyticsUrl(`${O}/dashboard?saved=listing`)).toBeNull();
  });

  it("does not block look-alike paths", () => {
    expect(isBlockedPath("/administration")).toBe(false);
    expect(isBlockedPath("/dashboards")).toBe(false);
    expect(scrubAnalyticsUrl(`${O}/about`)).toBe(`${O}/about`);
  });

  it("sends nothing it cannot parse", () => {
    expect(scrubAnalyticsUrl("not a url")).toBeNull();
    expect(scrubAnalyticsUrl("")).toBeNull();
  });

  it("leaves a clean URL as it is", () => {
    expect(scrubAnalyticsUrl(`${O}/`)).toBe(`${O}/`);
    expect(scrubAnalyticsUrl(`${O}/directory/haas-automation`)).toBe(`${O}/directory/haas-automation`);
    expect(scrubAnalyticsUrl(`${O}/quiz?school=rio-mesa`)).toBe(`${O}/quiz?school=rio-mesa`);
  });
});

describe("scrubAnalyticsEvent (beforeSend)", () => {
  it("keeps the event type and rewrites the URL", () => {
    expect(scrubAnalyticsEvent({ type: "pageview", url: `${O}/quiz/results/abc?token=t` })).toEqual({ type: "pageview", url: `${O}/quiz/results/[id]` });
    expect(scrubAnalyticsEvent({ type: "event", url: `${O}/join/welcome?session_id=cs_1` })).toEqual({ type: "event", url: `${O}/join/welcome` });
  });

  it("drops page views and events from /admin and /dashboard", () => {
    expect(scrubAnalyticsEvent({ type: "pageview", url: `${O}/admin/schools` })).toBeNull();
    expect(scrubAnalyticsEvent({ type: "event", url: `${O}/dashboard/posts/new` })).toBeNull();
  });
});
