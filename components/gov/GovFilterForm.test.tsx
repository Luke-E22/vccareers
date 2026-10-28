// @vitest-environment jsdom
/**
 * The City and County filter form sends filter_apply with slugs only, and the class page's
 * official links send outbound_click (SPEC 13.4).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { GovFilterForm } from "./GovFilterForm";
import { OfficialLinks } from "./OfficialLinks";

afterEach(() => {
  cleanup();
  track.mockReset();
});

describe("GovFilterForm", () => {
  it("tracks each filter's slug, or all when cleared, and never the search text", () => {
    render(
      <GovFilterForm action="/directory/government/search" label="Filter jobs">
        <input type="hidden" name="q" value="my name is sam" />
        <select name="agency" defaultValue="county-of-ventura" aria-label="Agency">
          <option value="">All agencies</option>
          <option value="county-of-ventura">County of Ventura</option>
        </select>
        <select name="series" defaultValue="" aria-label="Job family">
          <option value="">All job families</option>
        </select>
        <button type="submit">Apply filters</button>
      </GovFilterForm>,
    );
    const form = screen.getByRole("form", { name: "Filter jobs" });
    form.addEventListener("submit", (e) => e.preventDefault());
    fireEvent.submit(form);
    expect(track.mock.calls).toEqual([
      ["filter_apply", { filter: "gov_agency:county-of-ventura" }],
      ["filter_apply", { filter: "gov_series:all" }],
    ]);
  });
});

describe("OfficialLinks", () => {
  it("sends outbound_click with the agency when Current openings is followed", () => {
    render(
      <OfficialLinks
        agencyName="County of Ventura"
        title="Accountant I"
        classSpecUrl={null}
        openingsUrl="https://www.governmentjobs.com/careers/ventura"
        analyticsEmployer="county-of-ventura"
      />,
    );
    const link = screen.getByRole("link", { name: /Current openings/ });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith("outbound_click", { host: "governmentjobs.com", employer: "county-of-ventura" });
  });
});
