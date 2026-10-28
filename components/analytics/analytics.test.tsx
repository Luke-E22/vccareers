// @vitest-environment jsdom
/**
 * The analytics island and the events it wires (SPEC 13.4): SiteAnalytics with the beforeSend
 * scrubber, the in-app route history employer_view uses for `from`, outbound_click on links that
 * leave the site (OutboundClicks, the post link, the agency header) and TrackOnMount.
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

const analyticsProps = vi.fn();
vi.mock("@vercel/analytics/next", () => ({
  Analytics: (props: Record<string, unknown>) => {
    analyticsProps(props);
    return null;
  },
}));

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { SiteAnalytics } from "./SiteAnalytics";
import { RouteHistory } from "./RouteHistory";
import { OutboundClicks, outboundLinkHost } from "./OutboundClicks";
import { TrackOnMount } from "./TrackOnMount";
import { analyticsEnabled } from "./config";
import { inAppReferrer, previousInAppPath, recordPathname, resetRouteHistory } from "./route-history";
import { scrubAnalyticsEvent } from "./scrub";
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
  analyticsProps.mockClear();
  resetRouteHistory();
  pathname = "/";
  Object.defineProperty(navigator, "sendBeacon", { value: vi.fn(() => true), configurable: true });
});
afterEach(() => {
  document.removeEventListener("click", stopNavigation);
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("analyticsEnabled", () => {
  it("is on only on a Vercel deployment", () => {
    expect(analyticsEnabled({ VERCEL: "1" })).toBe(true);
    expect(analyticsEnabled({})).toBe(false);
    expect(analyticsEnabled({ VERCEL: "" })).toBe(false);
  });
});

describe("SiteAnalytics", () => {
  it("renders Vercel Analytics with the scrubber as beforeSend when enabled", () => {
    render(<SiteAnalytics enabled />);
    expect(analyticsProps).toHaveBeenCalledTimes(1);
    expect(analyticsProps.mock.calls[0]?.[0]).toEqual({ beforeSend: scrubAnalyticsEvent });
  });

  it("loads no analytics script when disabled, and still records the route", () => {
    pathname = "/news";
    render(<SiteAnalytics enabled={false} />);
    expect(analyticsProps).not.toHaveBeenCalled();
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
