// @vitest-environment jsdom
/**
 * The analytics island and the events it wires (SPEC 13.4): SiteAnalytics with the Plausible script
 * and scrubbed page views, the provider config, the in-app route history employer_view uses for
 * `from`, outbound_click on links that leave the site (OutboundClicks, the post link, the agency
 * header) and TrackOnMount.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

const track = vi.fn();
vi.mock("@/lib/analytics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/analytics")>()),
  track: (...args: unknown[]) => track(...args),
}));

const scriptProps = vi.fn();
vi.mock("next/script", () => ({
  default: (props: Record<string, unknown>) => {
    scriptProps(props);
    return null;
  },
}));

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { SiteAnalytics } from "./SiteAnalytics";
import { RouteHistory } from "./RouteHistory";
import { OutboundClicks, outboundLinkHost } from "./OutboundClicks";
import { TrackOnMount } from "./TrackOnMount";
import { PLAUSIBLE_DEFAULT_SRC, acceptedPlausibleSrc, analyticsConfig, analyticsEnabled, resolveAnalyticsConfig } from "./config";
import { inAppReferrer, previousInAppPath, recordPathname, resetRouteHistory } from "./route-history";
import { ProfileViewBeacon } from "@/components/directory/ProfileViewBeacon";
import { PostLinkButton } from "@/components/news/PostLinkButton";
import { AgencyHeader } from "@/components/gov/AgencyHeader";
import { getGovAgency } from "@/lib/data/gov";

const ORIGIN = window.location.origin;

// jsdom cannot navigate; stop link clicks after React has handled them.
const stopNavigation = (e: Event) => e.preventDefault();

beforeEach(() => {
  document.addEventListener("click", stopNavigation);
  track.mockClear();
  scriptProps.mockClear();
  delete window.plausible;
  resetRouteHistory();
  pathname = "/";
  Object.defineProperty(navigator, "sendBeacon", { value: vi.fn(() => true), configurable: true });
});
afterEach(() => {
  document.removeEventListener("click", stopNavigation);
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Plausible on, as on Netlify production with NEXT_PUBLIC_PLAUSIBLE_DOMAIN set. */
function enablePlausible() {
  vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_DOMAIN", "venturacountycareers.com");
  vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_SRC", "");
  vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
}

/** What window.plausible receives for a scrubbed URL: the same value as u and url. */
const sent = (url: string) => ({ u: url, url });

describe("analytics config", () => {
  it("is Plausible only with NEXT_PUBLIC_PLAUSIBLE_DOMAIN set, in production", () => {
    expect(resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc: undefined, context: "production" })).toEqual({
      provider: "plausible",
      domain: "venturacountycareers.com",
      src: PLAUSIBLE_DEFAULT_SRC,
    });
    expect(PLAUSIBLE_DEFAULT_SRC).toBe("https://plausible.io/js/script.manual.js");
    expect(resolveAnalyticsConfig({ plausibleDomain: undefined, plausibleSrc: undefined, context: "production" })).toBeNull();
    expect(resolveAnalyticsConfig({ plausibleDomain: " ", plausibleSrc: undefined, context: "production" })).toBeNull();
    expect(resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc: undefined, context: "preview" })).toBeNull();
    expect(resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc: undefined, context: "development" })).toBeNull();
  });

  it("takes NEXT_PUBLIC_PLAUSIBLE_SRC only when it is Plausible's manual script, on plausible.io or a same-origin path", () => {
    const src = (plausibleSrc: string) => resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc, context: "production" })?.src;
    expect(src("https://plausible.io/js/script.manual.js")).toBe(PLAUSIBLE_DEFAULT_SRC);
    expect(src("  https://plausible.io/js/script.manual.js ")).toBe(PLAUSIBLE_DEFAULT_SRC);
    expect(src("/js/script.manual.js")).toBe("/js/script.manual.js");
    expect(src("/stats/js/script.manual.js")).toBe("/stats/js/script.manual.js");
    expect(src("/script.manual.js")).toBe("/script.manual.js");
    // Blank means the default.
    expect(src("  ")).toBe(PLAUSIBLE_DEFAULT_SRC);
  });

  it("turns analytics off for any other script, such as Plausible's per-site pa-*.js, and says why", () => {
    const warn = vi.fn();
    const config = (plausibleSrc: string) => resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc, context: "production", warn });
    const refused = [
      "https://plausible.io/js/pa-XXyyZZ123.js",
      "/js/pa-XXyyZZ123.js",
      "https://plausible.io/js/script.js",
      "https://plausible.io/js/script.manual.outbound-links.js",
      "https://plausible.io/js/script.manual.js?x=1",
      "https://plausible.io/js/script.manual.js#x",
      "https://plausible.io/js/script.manual.js?",
      "https://plausible.io:8443/js/script.manual.js",
      "https://user:pw@plausible.io/js/script.manual.js",
      "https://plausible.io.evil.example/js/script.manual.js",
      "https://stats.example.org/js/script.manual.js",
      "http://plausible.io/js/script.manual.js",
      "//plausible.io/js/script.manual.js",
      "/js/../script.manual.js",
      "/./script.manual.js",
      "/js/script.manual.js?u=1",
      "/\\evil.example/script.manual.js",
      "javascript:alert(1)",
      "plausible.io/js/script.manual.js",
    ];
    for (const plausibleSrc of refused) {
      expect(config(plausibleSrc), plausibleSrc).toBeNull();
      expect(acceptedPlausibleSrc(plausibleSrc), plausibleSrc).toBeNull();
    }
    expect(warn).toHaveBeenCalledTimes(refused.length);
    expect(warn.mock.calls[0]?.[0]).toMatch(/NEXT_PUBLIC_PLAUSIBLE_SRC .*analytics is off/);
    // No override, a preview, or no domain: nothing to warn about.
    warn.mockClear();
    config("");
    resolveAnalyticsConfig({ plausibleDomain: "venturacountycareers.com", plausibleSrc: "https://plausible.io/js/pa-x.js", context: "preview", warn });
    expect(warn).not.toHaveBeenCalled();
  });

  it("analyticsConfig logs a refused script once per process", async () => {
    vi.resetModules();
    const fresh = await import("./config");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    enablePlausible();
    vi.stubEnv("NEXT_PUBLIC_PLAUSIBLE_SRC", "https://plausible.io/js/pa-XXyyZZ123.js");
    expect(fresh.analyticsConfig()).toBeNull();
    expect(fresh.analyticsEnabled()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("refuses a domain that is not a host name", () => {
    for (const plausibleDomain of ["vccareer", "https://venturacountycareers.com", "venturacountycareers.com/x", "a b.com"]) {
      expect(resolveAnalyticsConfig({ plausibleDomain, plausibleSrc: undefined, context: "production" }), plausibleDomain).toBeNull();
    }
    expect(resolveAnalyticsConfig({ plausibleDomain: "VenturaCountyCareers.com,staging.venturacountycareers.com", plausibleSrc: undefined, context: "production" })?.domain).toBe(
      "venturacountycareers.com,staging.venturacountycareers.com",
    );
  });

  it("reads the environment: off by default, on for Netlify production, off on deploy previews", () => {
    expect(analyticsEnabled()).toBe(false);
    enablePlausible();
    expect(analyticsConfig()).toMatchObject({ provider: "plausible", domain: "venturacountycareers.com" });
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "deploy-preview");
    expect(analyticsEnabled()).toBe(false);
  });
});

describe("SiteAnalytics", () => {
  it("loads Plausible's script with the domain and sends a scrubbed page view", () => {
    enablePlausible();
    pathname = "/quiz/results/abc";
    window.history.replaceState(null, "", "/quiz/results/abc?token=t&school=rio-mesa#x");
    render(
      <StrictMode>
        <SiteAnalytics config={analyticsConfig()} />
      </StrictMode>,
    );
    expect(scriptProps).toHaveBeenCalled();
    expect(scriptProps.mock.calls[0]?.[0]).toMatchObject({
      id: "plausible",
      src: PLAUSIBLE_DEFAULT_SRC,
      "data-domain": "venturacountycareers.com",
      strategy: "afterInteractive",
    });
    // One page view (also under Strict Mode), queued until the script loads.
    expect(window.plausible?.q).toEqual([["pageview", sent(`${ORIGIN}/quiz/results/[id]?school=rio-mesa`)]]);
  });

  it("sends a page view per pathname, and none for /admin or /dashboard", () => {
    enablePlausible();
    pathname = "/news";
    window.history.replaceState(null, "", "/news");
    const { rerender } = render(<SiteAnalytics config={analyticsConfig()} />);
    pathname = "/admin/employers";
    window.history.replaceState(null, "", "/admin/employers?q=haas");
    rerender(<SiteAnalytics config={analyticsConfig()} />);
    pathname = "/directory/curri";
    window.history.replaceState(null, "", "/directory/curri?from=featured");
    rerender(<SiteAnalytics config={analyticsConfig()} />);
    expect(window.plausible?.q).toEqual([
      ["pageview", sent(`${ORIGIN}/news`)],
      ["pageview", sent(`${ORIGIN}/directory/curri?from=featured`)],
    ]);
  });

  it("does not render the third-party script on /admin or /dashboard pages", () => {
    enablePlausible();
    for (const path of ["/admin", "/admin/employers", "/dashboard", "/dashboard/posts/new"]) {
      pathname = path;
      window.history.replaceState(null, "", path);
      render(<SiteAnalytics config={analyticsConfig()} />);
      expect(scriptProps, path).not.toHaveBeenCalled();
      cleanup();
    }
    expect(window.plausible).toBeUndefined();
    // A public page renders it; a look-alike path is not blocked.
    pathname = "/administration-jobs";
    window.history.replaceState(null, "", "/administration-jobs");
    render(<SiteAnalytics config={analyticsConfig()} />);
    expect(scriptProps).toHaveBeenCalledTimes(1);
  });

  it("renders the script after a client-side move from /admin to a public page", () => {
    enablePlausible();
    pathname = "/admin/employers";
    window.history.replaceState(null, "", "/admin/employers");
    const { rerender } = render(<SiteAnalytics config={analyticsConfig()} />);
    expect(scriptProps).not.toHaveBeenCalled();
    pathname = "/news";
    window.history.replaceState(null, "", "/news");
    rerender(<SiteAnalytics config={analyticsConfig()} />);
    expect(scriptProps).toHaveBeenCalled();
    expect(window.plausible?.q).toEqual([["pageview", sent(`${ORIGIN}/news`)]]);
  });

  it("loads no analytics script when no provider is configured, and still records the route", () => {
    pathname = "/news";
    render(<SiteAnalytics config={null} />);
    expect(scriptProps).not.toHaveBeenCalled();
    expect(window.plausible).toBeUndefined();
    expect(previousInAppPath("/directory/curri")).toBe("/news");
  });
});

describe("route history", () => {
  it("is empty after a full page load", () => {
    expect(previousInAppPath("/directory/curri")).toBeNull();
    recordPathname("/directory/curri");
    expect(previousInAppPath("/directory/curri")).toBeNull();
    expect(inAppReferrer("/directory/curri", ORIGIN)).toBeNull();
  });

  it("names the page before, whether or not the current page is recorded yet", () => {
    recordPathname("/quiz/results/abc");
    // The profile's effect can run before RouteHistory's (children first).
    expect(previousInAppPath("/directory/curri")).toBe("/quiz/results/abc");
    recordPathname("/directory/curri");
    expect(previousInAppPath("/directory/curri")).toBe("/quiz/results/abc");
    expect(inAppReferrer("/directory/curri", ORIGIN)).toBe(`${ORIGIN}/quiz/results/abc`);
  });

  it("ignores repeats of the same pathname", () => {
    recordPathname("/news");
    recordPathname("/directory/curri");
    recordPathname("/directory/curri");
    expect(previousInAppPath("/directory/curri")).toBe("/news");
  });

  it("RouteHistory records each pathname the router shows", () => {
    pathname = "/directory";
    const { rerender } = render(<RouteHistory />);
    pathname = "/directory/haas-automation";
    rerender(<RouteHistory />);
    expect(previousInAppPath("/directory/haas-automation")).toBe("/directory");
  });
});

describe("employer_view after a client-side navigation", () => {
  it("takes `from` from the in-app referrer, not the stale document.referrer", () => {
    // document.referrer is "" in jsdom (as after a direct visit); the visitor then clicked a card on /news.
    recordPathname("/news");
    window.history.replaceState(null, "", "/directory/curri");
    render(
      <StrictMode>
        <ProfileViewBeacon employer="curri" />
      </StrictMode>,
    );
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("employer_view", { slug: "curri", from: "news" });
  });

  it("an explicit ?from= still wins", () => {
    recordPathname("/quiz/results/abc");
    window.history.replaceState(null, "", "/directory/curri?from=featured");
    render(<ProfileViewBeacon employer="curri" />);
    expect(track).toHaveBeenCalledWith("employer_view", { slug: "curri", from: "featured" });
  });

  it("names results and directory sources", () => {
    recordPathname("/quiz/results/abc");
    window.history.replaceState(null, "", "/directory/curri");
    render(<ProfileViewBeacon employer="curri" />);
    expect(track).toHaveBeenLastCalledWith("employer_view", { slug: "curri", from: "results" });
    cleanup();
    resetRouteHistory();
    recordPathname("/directory");
    window.history.replaceState(null, "", "/directory/haas-automation");
    render(<ProfileViewBeacon employer="haas-automation" />);
    expect(track).toHaveBeenLastCalledWith("employer_view", { slug: "haas-automation", from: "directory" });
  });
});

describe("outbound_click", () => {
  it("outboundLinkHost names other sites only", () => {
    expect(outboundLinkHost("https://www.governmentjobs.com/careers/ventura", ORIGIN)).toBe("governmentjobs.com");
    expect(outboundLinkHost("http://example.org/a?b=c", ORIGIN)).toBe("example.org");
    expect(outboundLinkHost("/directory/county-of-ventura", ORIGIN)).toBeNull();
    expect(outboundLinkHost(`${ORIGIN}/news`, ORIGIN)).toBeNull();
    expect(outboundLinkHost("mailto:hr@example.org", ORIGIN)).toBeNull();
    expect(outboundLinkHost("http://[bad", ORIGIN)).toBeNull();
  });

  it("OutboundClicks sends host and employer for links that leave the site, nothing for internal ones", () => {
    render(
      <OutboundClicks employer="county-of-ventura" className="flex gap-3">
        <a href="https://www.governmentjobs.com/careers/ventura">
          <span>See open jobs</span>
        </a>
        {/* A plain same-site anchor, as Button renders for internal links. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/directory/county-of-ventura">Employer profile</a>
      </OutboundClicks>,
    );
    fireEvent.click(screen.getByText("See open jobs"));
    expect(track).toHaveBeenCalledWith("outbound_click", { host: "governmentjobs.com", employer: "county-of-ventura" });
    track.mockClear();
    fireEvent.click(screen.getByText("Employer profile"));
    expect(track).not.toHaveBeenCalled();
  });

  it("OutboundClicks renders one plain div with the class it is given", () => {
    const { container } = render(
      <OutboundClicks employer="x" className="flex flex-wrap gap-3">
        <span>child</span>
      </OutboundClicks>,
    );
    expect(container.innerHTML).toBe('<div class="flex flex-wrap gap-3"><span>child</span></div>');
  });

  it("the post link sends post_click and outbound_click", () => {
    render(<PostLinkButton href="https://jobs.example.org/apply?ref=vcc" label="Apply" postId="p1" postSlug="drivers-2026-10-01" employerSlug="curri" />);
    fireEvent.click(screen.getByRole("link", { name: /Apply/ }));
    expect(track).toHaveBeenCalledWith("post_click", { slug: "drivers-2026-10-01" });
    expect(track).toHaveBeenCalledWith("outbound_click", { host: "jobs.example.org", employer: "curri" });
  });

  it("the agency header counts its jobs board link and not its profile link", async () => {
    const agency = await getGovAgency("county-of-ventura");
    expect(agency).not.toBeNull();
    if (!agency) return;
    render(<AgencyHeader agency={agency} crumbs={[]} />);
    fireEvent.click(screen.getByRole("link", { name: /See open jobs/ }));
    expect(track).toHaveBeenCalledWith("outbound_click", {
      host: new URL(agency.jobsUrl).hostname.replace(/^www\./, ""),
      employer: agency.employerSlug ?? agency.slug,
    });
    if (agency.employerSlug) {
      track.mockClear();
      fireEvent.click(screen.getByRole("link", { name: "Employer profile" }));
      expect(track).not.toHaveBeenCalled();
    }
  });
});

describe("TrackOnMount", () => {
  it("sends its event once, also under Strict Mode", () => {
    render(
      <StrictMode>
        <TrackOnMount name="school_inquiry" props={{}} />
      </StrictMode>,
    );
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("school_inquiry", {});
  });
});
