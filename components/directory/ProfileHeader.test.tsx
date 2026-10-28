// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { EmployerProfile } from "@/lib/data/types";

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" } };
});

import {
  EMPLOYER_SIZE_LABEL,
  ProfileHeader,
  httpUrl,
  memberSinceLabel,
  outsideHq,
  profileCities,
} from "./ProfileHeader";

afterEach(cleanup);

const basic: EmployerProfile = {
  id: "e1",
  slug: "example-machining",
  name: "Example Machining",
  website: "https://example.com",
  careers_url: "https://example.com/jobs",
  industry: "manufacturing",
  industry_name: "Manufacturing",
  sector: "private",
  size: "250-999",
  hq_city: "Oxnard",
  cities: ["Camarillo", "Oxnard"],
  region: ["west"],
  summary: "Machines parts in Oxnard.",
  description: null,
  logo_url: null,
  status: "basic",
  claimed_at: null,
  source: "Example source",
  source_url: "https://example.org/source",
  hiringFor: [],
};

describe("profile header helpers", () => {
  it("reads Member since in Ventura County time and never guesses a missing date", () => {
    expect(memberSinceLabel("2026-10-01T03:00:00Z")).toBe("Member since September 2026");
    expect(memberSinceLabel("2026-10-15T18:00:00Z")).toBe("Member since October 2026");
    expect(memberSinceLabel(null)).toBeNull();
    expect(memberSinceLabel("not a date")).toBeNull();
  });

  it("keeps only absolute http(s) URLs", () => {
    expect(httpUrl("https://example.com/careers")).toBe("https://example.com/careers");
    expect(httpUrl("javascript:alert(1)")).toBeNull();
    expect(httpUrl("/relative")).toBeNull();
    expect(httpUrl(null)).toBeNull();
  });

  it("lists the HQ first among the sites and names an HQ outside the county", () => {
    expect(profileCities("Oxnard", ["Camarillo", "Oxnard"])).toEqual(["Oxnard", "Camarillo"]);
    expect(profileCities("Calabasas", ["Camarillo"])).toEqual(["Camarillo"]);
    expect(profileCities("Ventura", [])).toEqual(["Ventura"]);
    expect(outsideHq("Calabasas", ["Camarillo"])).toBe("Calabasas");
    expect(outsideHq("Oxnard", ["Oxnard"])).toBeNull();
  });

  it("words every size band", () => {
    expect(EMPLOYER_SIZE_LABEL["1000+"]).toBe("1,000 or more employees");
    expect(Object.keys(EMPLOYER_SIZE_LABEL)).toEqual(["1-49", "50-249", "250-999", "1000+"]);
  });
});

describe("ProfileHeader", () => {
  it("shows a basic listing with initials, place, industry link, size and outbound links", () => {
    render(<ProfileHeader employer={basic} />);
    expect(screen.getByRole("heading", { level: 1, name: "Example Machining" })).toBeInTheDocument();
    expect(screen.getByText("Basic listing")).toBeInTheDocument();
    expect(screen.queryByText("Member")).toBeNull();
    expect(screen.getByText("Oxnard, Camarillo")).toBeInTheDocument();
    expect(screen.getByText("250 to 999 employees")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Manufacturing" })[0]).toHaveAttribute(
      "href",
      "/directory/industries/manufacturing",
    );
    expect(screen.getByRole("link", { name: /Visit website/ })).toHaveAttribute("href", "https://example.com/");
    expect(screen.getByRole("link", { name: /Visit careers page/ })).toHaveAttribute("href", "https://example.com/jobs");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows a member's Tag, logo with alt text and Member since", () => {
    render(
      <ProfileHeader
        employer={{
          ...basic,
          status: "member",
          logo_url: "https://abc.supabase.co/storage/v1/object/public/employer-logos/x.png",
          claimed_at: "2026-10-15T18:00:00Z",
        }}
      />,
    );
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Example Machining logo" })).toBeInTheDocument();
    expect(screen.getByText("Member since October 2026")).toBeInTheDocument();
  });

  it("drops a member logo that is not in this project's logo bucket", () => {
    render(<ProfileHeader employer={{ ...basic, status: "member", logo_url: "https://evil.example.com/logo.png" }} />);
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("keeps each meta row valid dl content: one dt and one dd, the icon inside the dd", () => {
    const { container } = render(<ProfileHeader employer={basic} />);
    const groups = [...container.querySelectorAll("dl > div")];
    expect(groups).toHaveLength(3);
    for (const g of groups) {
      expect([...g.children].map((c) => c.tagName)).toEqual(["DT", "DD"]);
      expect(g.querySelector("dd > svg")).not.toBeNull();
    }
    // The industry link is a 44px target on its own.
    const industry = within(container.querySelector("dl")!).getByRole("link", { name: "Manufacturing" });
    expect(industry.className).toContain("min-h-11");
  });

  it("drops a website that is not http(s) and links the breadcrumb trail", () => {
    render(<ProfileHeader employer={{ ...basic, website: "javascript:alert(1)", careers_url: null }} />);
    expect(screen.queryByRole("link", { name: /Visit website/ })).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Home", "/"],
      ["Directory", "/directory"],
      ["Manufacturing", "/directory/industries/manufacturing"],
    ]);
    expect(within(nav).getByText("Example Machining")).toHaveAttribute("aria-current", "page");
  });
});
