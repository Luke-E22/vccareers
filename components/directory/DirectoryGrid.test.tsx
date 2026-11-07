// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { EmployerCardData } from "@/lib/data/types";

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" } };
});

import { DirectoryEmployerCard, DirectoryGrid } from "./DirectoryGrid";

afterEach(cleanup);

function employer(partial: Partial<EmployerCardData> & Pick<EmployerCardData, "slug" | "name" | "status">): EmployerCardData {
  return {
    href: `/directory/${partial.slug}`,
    city: "Oxnard",
    cities: ["Oxnard"],
    region: ["west"],
    industry: "Manufacturing",
    industrySlug: "manufacturing",
    summary: "Builds machines in Oxnard.",
    logoUrl: null,
    hiringFor: ["CNC machinist"],
    ...partial,
  };
}

describe("DirectoryGrid", () => {
  const items = [
    employer({ slug: "example-member", name: "Example Member", status: "member" }),
    employer({ slug: "example-basic", name: "Example Basic", status: "basic", city: null, industry: null, summary: null }),
  ];

  it("renders one list item per employer, in the order given, with h3 names", () => {
    render(<DirectoryGrid employers={items} />);
    const list = screen.getByRole("list");
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.getAttribute("data-directory-index"))).toEqual(["0", "1"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Example Member", "Example Basic"]);
  });

  it("labels members and links them to their profile", () => {
    render(<DirectoryGrid employers={items} />);
    const card = screen.getByRole("link", { name: /Example Member/ });
    expect(card).toHaveAttribute("href", "/directory/example-member");
    expect(within(card).getByText("Member")).toBeInTheDocument();
  });

  it("tags basic listings Basic listing and links them to their profile, never to Join", () => {
    render(<DirectoryGrid employers={items} />);
    const card = screen.getByRole("link", { name: /Example Basic/ });
    expect(card).toHaveAttribute("href", "/directory/example-basic");
    expect(card.querySelector(".vcc-employer__badge")?.textContent).toBe("Basic listing");
    expect(card).not.toHaveTextContent("Basic listing.");
    expect(card).toHaveTextContent("View profile");
    expect(card).not.toHaveTextContent(/claim/i);
    // The directory passes no hiring tags to basic listings.
    expect(within(card).queryByText("Hiring for")).toBeNull();
    // No city or industry on the row: the card says so rather than inventing one.
    expect(card).toHaveTextContent("Ventura County · Industry not listed");
  });

  it("never links a card to Join, and keeps a tall card from stretching its row", () => {
    render(<DirectoryGrid employers={items} />);
    const list = screen.getByRole("list");
    expect(list.querySelector('a[href*="/join"]')).toBeNull();
    expect(list).toHaveClass("items-start");
  });

  it("never shows a featured card", () => {
    render(<DirectoryGrid employers={items} />);
    expect(screen.queryByText("Featured employer")).toBeNull();
  });

  it("takes its list id from the page, defaulting to the directory results list", () => {
    const { rerender } = render(<DirectoryGrid employers={items} />);
    expect(screen.getByRole("list")).toHaveAttribute("id", "directory-results-list");
    rerender(<DirectoryGrid employers={items} id="industry-employers-list" />);
    expect(screen.getByRole("list")).toHaveAttribute("id", "industry-employers-list");
  });

  it("shows a member's logo only from this project's logo bucket", () => {
    const bucket = "https://abc.supabase.co/storage/v1/object/public/employer-logos/m.png";
    const { rerender } = render(
      <DirectoryEmployerCard employer={employer({ slug: "m", name: "Logo Member", status: "member", logoUrl: bucket })} />,
    );
    expect(screen.getByRole("img", { name: "Logo Member logo" })).toBeInTheDocument();
    rerender(
      <DirectoryEmployerCard
        employer={employer({ slug: "m", name: "Logo Member", status: "member", logoUrl: "https://evil.example.com/m.png" })}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
  });
});
