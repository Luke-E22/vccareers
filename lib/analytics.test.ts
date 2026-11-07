// @vitest-environment jsdom
/**
 * lib/analytics.ts track(): the SPEC 13.4 events reach Plausible with their properties and the
 * scrubbed page URL, never from /admin or /dashboard, and nothing at all without a provider.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track, trackPageview } from "./analytics";

const ORIGIN = window.location.origin;

function enablePlausible() {
  vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_DOMAIN", "venturacountycareers.com");
  vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
}

function at(path: string) {
  window.history.replaceState(null, "", path);
}

beforeEach(() => {
  delete window.plausible;
});

afterEach(() => {
  vi.unstubAllEnvs();
  at("/");
});

describe("track with Plausible", () => {
  it("sends the event with its props and the scrubbed URL", () => {
    enablePlausible();
    at("/quiz/results/7d2c0d6e?token=abc&school=rio-mesa#answers");
    track("quiz_complete", { top_slug: "registered-nurse", has_school_code: true });
    expect(window.plausible?.q).toEqual([
      [
        "quiz_complete",
        {
          u: `${ORIGIN}/quiz/results/[id]?school=rio-mesa`,
          url: `${ORIGIN}/quiz/results/[id]?school=rio-mesa`,
          props: { top_slug: "registered-nurse", has_school_code: true },
        },
      ],
    ]);
  });

  it("sends an event with no props without a props object", () => {
    enablePlausible();
    at("/join/welcome?session_id=cs_test_1");
    track("listing_claimed", {});
    expect(window.plausible?.q).toEqual([["listing_claimed", { u: `${ORIGIN}/join/welcome`, url: `${ORIGIN}/join/welcome` }]]);
  });

  it("uses the real plausible() once the script has loaded", () => {
    enablePlausible();
    const plausible = vi.fn();
    window.plausible = plausible;
    at("/directory?q=my+name&industry=health-care");
    track("directory_search", { query_length: 7, results: 3 });
    expect(plausible).toHaveBeenCalledWith("directory_search", {
      u: `${ORIGIN}/directory?industry=health-care`,
      url: `${ORIGIN}/directory?industry=health-care`,
      props: { query_length: 7, results: 3 },
    });
  });

  it("sends nothing from /admin or /dashboard", () => {
    enablePlausible();
    for (const path of ["/admin/employers", "/dashboard/posts/new"]) {
      at(path);
      track("filter_apply", { filter: "industry" });
      trackPageview();
    }
    expect(window.plausible).toBeUndefined();
  });

  it("never throws, even when the provider does", () => {
    enablePlausible();
    window.plausible = () => {
      throw new Error("blocked by an extension");
    };
    expect(() => track("join_view", {})).not.toThrow();
    expect(() => trackPageview()).not.toThrow();
  });
});

describe("without a provider", () => {
  it("is a no-op when NEXT_PUBLIC_PLAUSIBLE_DOMAIN is unset", () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
    track("join_view", {});
    trackPageview();
    expect(window.plausible).toBeUndefined();
  });

  it("is a no-op on deploy previews and in development, even with the domain set", () => {
    vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_DOMAIN", "venturacountycareers.com");
    for (const context of ["deploy-preview", "branch-deploy", "dev"]) {
      vi.stubEnv("VCC_NETLIFY_CONTEXT", context);
      track("join_view", {});
      trackPageview();
    }
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "");
    track("join_view", {});
    expect(window.plausible).toBeUndefined();
  });
});
