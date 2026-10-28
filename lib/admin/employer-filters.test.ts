import { describe, expect, it } from "vitest";
import {
  employerFilterQuery,
  employersExportHref,
  employersHref,
  hasEmployerFilters,
  parseEditSlug,
  parseEmployerFilters,
} from "./employer-filters";

describe("parseEmployerFilters", () => {
  it("reads q, status, outreach and page", () => {
    expect(parseEmployerFilters({ q: "  Oxnard  ", status: "member", outreach: "interested", page: "2" })).toEqual({
      q: "Oxnard",
      status: "member",
      outreach: "interested",
      page: 2,
    });
  });

  it("drops unknown values and bad pages", () => {
    expect(parseEmployerFilters({ status: "gold", outreach: "maybe", page: "-3" })).toEqual({ q: "", status: null, outreach: null, page: 1 });
    expect(parseEmployerFilters({ page: "abc" }).page).toBe(1);
    expect(parseEmployerFilters({ status: ["hidden", "basic"] }).status).toBe("hidden");
    expect(parseEmployerFilters(new URLSearchParams("status=LAPSED")).status).toBe("lapsed");
  });

  it("caps q and strips control characters", () => {
    expect(parseEmployerFilters({ q: `a\u0000b\nc${"x".repeat(200)}` }).q).toHaveLength(100);
    expect(parseEmployerFilters({ q: "a\u0000b" }).q).toBe("a b");
  });
});

describe("hrefs", () => {
  it("round-trips through the URL in a fixed order, leaving out page 1 and blanks", () => {
    const filters = { q: "haas", status: "basic" as const, outreach: "contacted" as const, page: 3 };
    const href = employersHref(filters, { edit: "haas-automation" });
    expect(href).toBe("/admin/employers?q=haas&status=basic&outreach=contacted&page=3&edit=haas-automation");
    const params = new URLSearchParams(href.split("?")[1]);
    expect(parseEmployerFilters(params)).toEqual(filters);
    expect(parseEditSlug(params)).toBe("haas-automation");
    expect(employerFilterQuery({ q: "", page: 1 })).toBe("");
    expect(employersHref({}, { hash: "edit-panel" })).toBe("/admin/employers#edit-panel");
  });

  it("exports the filtered view without page or edit", () => {
    expect(employersExportHref({ q: "haas", status: null, outreach: "contacted", page: 4 })).toBe("/admin/employers/export?q=haas&outreach=contacted");
    expect(employersExportHref({})).toBe("/admin/employers/export");
  });

  it("only accepts slug-shaped edit values", () => {
    expect(parseEditSlug({ edit: "../etc" })).toBeNull();
    expect(parseEditSlug({ edit: "Curri" })).toBe("curri");
    expect(parseEditSlug({})).toBeNull();
  });

  it("knows when the view is filtered", () => {
    expect(hasEmployerFilters(parseEmployerFilters({}))).toBe(false);
    expect(hasEmployerFilters(parseEmployerFilters({ outreach: "declined" }))).toBe(true);
  });
});
