// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EMPTY_DIRECTORY_QUERY, type DirectoryQuery } from "@/lib/data/directory";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { DirectoryFilters } from "./DirectoryFilters";
import { DirectoryProvider } from "./DirectoryProvider";
import { DirectorySearch } from "./DirectorySearch";

beforeEach(() => {
  push.mockReset();
  track.mockReset();
});
afterEach(cleanup);

const industries = [
  { slug: "healthcare", name: "Healthcare" },
  { slug: "manufacturing", name: "Manufacturing" },
];

function renderFilters(query: Partial<DirectoryQuery> = {}, careerTypeTitle: string | null = null, showHiringNow?: boolean) {
  const q = { ...EMPTY_DIRECTORY_QUERY, ...query };
  return render(
    <DirectoryProvider query={q}>
      <DirectorySearch listed={20} total={20} />
      <DirectoryFilters industries={industries} careerTypeTitle={careerTypeTitle} showHiringNow={showHiringNow} />
    </DirectoryProvider>,
  );
}

const group = (name: string) => screen.getByRole("group", { name });

describe("DirectoryFilters", () => {
  it("leaves out Hiring now and its caption when told to (audit D10), keeping Members only", () => {
    renderFilters({}, null, false);
    const showOnly = group("Show only");
    expect(within(showOnly).getAllByRole("button").map((b) => b.textContent)).toEqual(["Members only"]);
    expect(screen.queryByText("Hiring now means an opening posted in the last 30 days.")).toBeNull();
  });

  it("shows Hiring now and its caption by default", () => {
    renderFilters();
    expect(within(group("Show only")).getAllByRole("button").map((b) => b.textContent)).toEqual(["Hiring now", "Members only"]);
    expect(screen.getByText("Hiring now means an opening posted in the last 30 days.")).toBeInTheDocument();
  });

  it("renders every filter as a pressable link to its URL", () => {
    renderFilters({ industry: "healthcare", city: "Oxnard", page: 3 });
    const healthcare = within(group("Industry")).getByRole("button", { name: "Healthcare" });
    expect(healthcare.tagName).toBe("A");
    expect(healthcare).toHaveAttribute("aria-pressed", "true");
    // Pressed: the link clears it. Every link drops the page.
    expect(healthcare).toHaveAttribute("href", "/directory?city=oxnard");
    const manufacturing = within(group("Industry")).getByRole("button", { name: "Manufacturing" });
    expect(manufacturing).toHaveAttribute("aria-pressed", "false");
    expect(manufacturing).toHaveAttribute("href", "/directory?industry=manufacturing&city=oxnard");
    expect(within(group("Industry")).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    expect(within(group("City")).getByRole("button", { name: "Oxnard" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group("City")).getAllByRole("button")).toHaveLength(11);
    expect(within(group("Size, in employees")).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group("Size, in employees")).getByRole("button", { name: "1,000 or more" })).toHaveAttribute(
      "href",
      "/directory?industry=healthcare&city=oxnard&size=1000-plus",
    );
    expect(within(group("Show only")).getByRole("button", { name: "Members only" })).toHaveAttribute(
      "href",
      "/directory?industry=healthcare&city=oxnard&members=1",
    );
  });

  it("pushes the URL without a reload and tracks filter_apply", async () => {
    renderFilters();
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Members only" });
    await user.click(button);
    expect(push).toHaveBeenCalledWith("/directory?members=1", { scroll: false });
    expect(track).toHaveBeenCalledWith("filter_apply", { filter: "members" });
  });

  it("tracks the filter and its value for a choice, and nothing when turning one off", async () => {
    renderFilters({ industry: "healthcare" });
    const user = userEvent.setup();
    await user.click(within(group("City")).getByRole("button", { name: "Port Hueneme" }));
    expect(track).toHaveBeenCalledWith("filter_apply", { filter: "city:port-hueneme" });
    track.mockReset();
    await user.click(within(group("Industry")).getByRole("button", { name: "Healthcare" }));
    expect(track).not.toHaveBeenCalled();
  });

  it("activates with Enter and Space from the keyboard", async () => {
    renderFilters();
    const user = userEvent.setup();
    const healthcare = within(group("Industry")).getByRole("button", { name: "Healthcare" });
    healthcare.focus();
    await user.keyboard(" ");
    expect(push).toHaveBeenLastCalledWith("/directory?industry=healthcare", { scroll: false });
    const oxnard = within(group("City")).getByRole("button", { name: "Oxnard" });
    oxnard.focus();
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("leaves modified clicks (new tab) to the browser", () => {
    renderFilters();
    const healthcare = within(group("Industry")).getByRole("button", { name: "Healthcare" });
    act(() => {
      fireEvent.click(healthcare, { metaKey: true });
      fireEvent.click(healthcare, { ctrlKey: true });
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a removable Hiring for chip for the career type in the URL", async () => {
    renderFilters({ careerType: "registered-nurse", city: "Ventura" }, "Registered nurse");
    const chip = screen.getByRole("link", { name: "Remove filter: Hiring for Registered nurse" });
    expect(chip).toHaveAttribute("href", "/directory?city=ventura");
    await userEvent.setup().click(chip);
    expect(push).toHaveBeenCalledWith("/directory?city=ventura", { scroll: false });
  });

  it("offers Clear filters only when a filter is on, keeping the search", () => {
    renderFilters({ q: "nurse" });
    expect(screen.queryByRole("link", { name: "Clear filters" })).toBeNull();
    cleanup();
    renderFilters({ q: "nurse", hiringNow: true, size: "50-249" });
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/directory?q=nurse");
  });
});

describe("DirectorySearch", () => {
  it("is a GET form to /directory that keeps the filters as hidden inputs", () => {
    const { container } = renderFilters({ q: "nurse", industry: "healthcare", membersOnly: true, page: 2 });
    const form = screen.getByRole("search", { name: "Search employers" });
    expect(form).toHaveAttribute("action", "/directory");
    expect(form).toHaveAttribute("method", "get");
    const hidden = [...container.querySelectorAll<HTMLInputElement>('form[role="search"] input[type="hidden"]')].map(
      (i) => `${i.name}=${i.value}`,
    );
    expect(hidden).toEqual(["industry=healthcare", "members=1"]);
    expect(screen.getByRole("searchbox")).toHaveValue("nurse");
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Search 20 employers by name, city or role");
  });

  it("submits through the router and sends only the query length", async () => {
    renderFilters({ industry: "manufacturing", page: 4 });
    const user = userEvent.setup();
    await user.type(screen.getByRole("searchbox"), "  haas {Enter}");
    expect(push).toHaveBeenCalledWith("/directory?q=haas&industry=manufacturing", { scroll: false });
  });

  it("tracks directory_search with the query length and result count, never the text", () => {
    renderFilters({ q: "oxnard" });
    expect(track).toHaveBeenCalledWith("directory_search", { query_length: 6, results: 20 });
    expect(JSON.stringify(track.mock.calls)).not.toContain("oxnard");
  });
});
