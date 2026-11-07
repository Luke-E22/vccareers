// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";

const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { ProfileViewBeacon, profileViewSource } from "./ProfileViewBeacon";
import { outboundHost } from "./ProfileOutboundLinks";

const ORIGIN = "https://venturacountycareers.com";

describe("profileViewSource", () => {
  it("prefers an explicit ?from=", () => {
    expect(profileViewSource("?from=results", "", ORIGIN)).toBe("results");
    expect(profileViewSource("?from=featured", `${ORIGIN}/news`, ORIGIN)).toBe("featured");
    expect(profileViewSource("?from=bogus", "", ORIGIN)).toBeNull();
  });

  it("reads the same-site referrer's section", () => {
    expect(profileViewSource("", `${ORIGIN}/quiz/results/abc`, ORIGIN)).toBe("results");
    expect(profileViewSource("", `${ORIGIN}/news/some-post`, ORIGIN)).toBe("news");
    expect(profileViewSource("", `${ORIGIN}/directory?q=haas`, ORIGIN)).toBe("directory");
    expect(profileViewSource("", `${ORIGIN}/newsletter`, ORIGIN)).toBeNull();
  });

  it("returns null for direct visits and other sites", () => {
    expect(profileViewSource("", "", ORIGIN)).toBeNull();
    expect(profileViewSource("", "https://www.google.com/", ORIGIN)).toBeNull();
  });
});

describe("ProfileViewBeacon", () => {
  const sendBeacon = vi.fn(() => true);
  beforeEach(() => {
    sendBeacon.mockClear();
    track.mockClear();
    Object.defineProperty(navigator, "sendBeacon", { value: sendBeacon, configurable: true });
  });
  afterEach(cleanup);

  it("sends one profile_view beacon per profile, even under Strict Mode", () => {
    render(
      <StrictMode>
        <ProfileViewBeacon employer="curri" />
      </StrictMode>,
    );
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith("/api/events", JSON.stringify({ employer: "curri", kind: "profile_view" }));
    // jsdom has no referrer and no ?from=, so employer_view has no source and is not sent.
    expect(track).not.toHaveBeenCalled();
  });
});

// News card labels are tested in ProfileNews.test.tsx, the claim link in lib/data/directory.test.ts.
describe("small profile helpers", () => {
  it("names the outbound host", () => {
    expect(outboundHost("https://www.curri.com/careers?x=1")).toBe("curri.com");
    expect(outboundHost("not a url")).toBe("");
  });
});
