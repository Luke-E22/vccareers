import { describe, expect, it } from "vitest";
import { COUNTY_CITIES } from "@/lib/geo";
import {
  DIRECTORY_CITIES,
  DIRECTORY_INDUSTRIES_PATH,
  DIRECTORY_MAX_PAGE,
  DIRECTORY_MAX_QUERY_LENGTH,
  DIRECTORY_PARAMS,
  DIRECTORY_SIZES,
  EMPTY_DIRECTORY_QUERY,
  clearDirectoryFilters,
  describeDirectoryQuery,
  directoryClaimHref,
  directoryCountLine,
  directoryHiddenParams,
  directoryHref,
  directoryPlaceholder,
  directoryTrail,
  employerProfilePath,
  employerTrail,
  fetchDirectoryPages,
  hasDirectoryFilters,
  industriesTrail,
  industryDirectoryHref,
  industryPagePath,
  industryTrail,
  isDefaultDirectoryQuery,
  nextDirectoryPage,
  parseDirectoryParams,
  serializeDirectoryParams,
  toEmployerSearchParams,
  toggleChoice,
  toggleFlag,
  withSearch,
  type DirectoryQuery,
  type DirectoryVocabulary,
} from "./directory";
import type { Paged } from "./types";

const vocab: DirectoryVocabulary = {
  industries: ["healthcare", "transportation-logistics", "technology", "manufacturing", "sales-marketing"],
  careerTypes: ["registered-nurse", "cnc-machinist", "software-developer", "truck-driver-cdl"],
};

const QUERIES = [null, "haas", "nurse oxnard", "1000+ & co", "Café / 50% off"] as const;
const PAGES = [1, 2, 7, DIRECTORY_MAX_PAGE] as const;

/** Round trip through the URL string, the way a browser and Next.js see it. */
function viaUrl(query: DirectoryQuery): DirectoryQuery {
  const href = directoryHref(query);
  const search = href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
  return parseDirectoryParams(new URLSearchParams(search), vocab);
}

/** The same params as Next.js hands a page: a plain object, arrays for repeated keys. */
function asNextSearchParams(search: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(search)) {
    const prev = out[k];
    out[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return out;
}

function q(partial: Partial<DirectoryQuery>): DirectoryQuery {
  return { ...EMPTY_DIRECTORY_QUERY, ...partial };
}

/** Every subset of the eight params, each set to a value picked by rotating through its options. */
function everySubset(): DirectoryQuery[] {
  const keys = ["q", "industry", "city", "size", "careerType", "hiringNow", "membersOnly", "page"] as const;
  const out: DirectoryQuery[] = [];
  for (let mask = 0; mask < 1 << keys.length; mask++) {
    const query: DirectoryQuery = { ...EMPTY_DIRECTORY_QUERY };
    keys.forEach((key, bit) => {
      if (!(mask & (1 << bit))) return;
      const pick = <T,>(list: readonly T[]) => list[mask % list.length]!;
      if (key === "q") query.q = pick(QUERIES.filter((x): x is Exclude<typeof x, null> => x !== null));
      if (key === "industry") query.industry = pick(vocab.industries);
      if (key === "city") query.city = pick(COUNTY_CITIES);
      if (key === "size") query.size = pick(DIRECTORY_SIZES).value;
      if (key === "careerType") query.careerType = pick(vocab.careerTypes);
      if (key === "hiringNow") query.hiringNow = true;
      if (key === "membersOnly") query.membersOnly = true;
      if (key === "page") query.page = pick(PAGES.filter((p) => p > 1));
    });
    out.push(query);
  }
  return out;
}

describe("parse and serialize round trip", () => {
  it("round-trips every subset of the eight params (256 combinations)", () => {
    const subsets = everySubset();
    expect(subsets).toHaveLength(256);
    for (const query of subsets) {
      expect(viaUrl(query), directoryHref(query)).toEqual(query);
      expect(parseDirectoryParams(serializeDirectoryParams(query), vocab)).toEqual(query);
    }
  });

  it("round-trips every industry x city x size x flag combination", () => {
    const industries = [null, ...vocab.industries];
    const cities = [null, ...COUNTY_CITIES];
    const sizes = [null, ...DIRECTORY_SIZES.map((s) => s.value)];
    let n = 0;
    for (const industry of industries)
      for (const city of cities)
        for (const size of sizes)
          for (const hiringNow of [false, true])
            for (const membersOnly of [false, true]) {
              const query = q({ industry, city, size, hiringNow, membersOnly });
              expect(viaUrl(query)).toEqual(query);
              n++;
            }
    expect(n).toBe(industries.length * cities.length * sizes.length * 4);
  });

  it("round-trips every search text, career type and page", () => {
    for (const text of QUERIES)
      for (const careerType of [null, ...vocab.careerTypes])
        for (const page of PAGES) {
          const query = q({ q: text, careerType, page });
          expect(viaUrl(query)).toEqual(query);
        }
  });

  it("reads Next.js searchParams objects the same as URLSearchParams", () => {
    for (const query of everySubset()) {
      const search = serializeDirectoryParams(query).toString();
      expect(parseDirectoryParams(asNextSearchParams(search), vocab)).toEqual(query);
    }
  });

  it("serializes canonically: serialize(parse(serialize(x))) is serialize(x)", () => {
    for (const query of everySubset()) {
      const once = serializeDirectoryParams(query).toString();
      expect(serializeDirectoryParams(parseDirectoryParams(new URLSearchParams(once), vocab)).toString()).toBe(once);
    }
  });

  it("writes params in a fixed order with readable values", () => {
    const query = q({
      q: "nurse",
      industry: "healthcare",
      city: "Port Hueneme",
      size: "1000+",
      careerType: "registered-nurse",
      hiringNow: true,
      membersOnly: true,
      page: 3,
    });
    expect(directoryHref(query)).toBe(
      "/directory?q=nurse&industry=healthcare&city=port-hueneme&size=1000-plus&career_type=registered-nurse&hiring=1&members=1&page=3",
    );
    expect(directoryHref(EMPTY_DIRECTORY_QUERY)).toBe("/directory");
  });

  it("uses the param names the quiz and the spec link to", () => {
    expect(DIRECTORY_PARAMS.careerType).toBe("career_type");
    expect(parseDirectoryParams({ career_type: "registered-nurse" }, vocab).careerType).toBe("registered-nurse");
  });
});

describe("unknown values are dropped", () => {
  const parse = (search: string) => parseDirectoryParams(new URLSearchParams(search), vocab);

  it("drops unknown industries, career types, cities and sizes", () => {
    expect(parse("industry=space-mining")).toEqual(EMPTY_DIRECTORY_QUERY);
    expect(parse("career_type=astronaut")).toEqual(EMPTY_DIRECTORY_QUERY);
    expect(parse("city=los-angeles")).toEqual(EMPTY_DIRECTORY_QUERY);
    expect(parse("city=Westlake%20Village")).toEqual(EMPTY_DIRECTORY_QUERY); // a place, not one of the ten cities
    expect(parse("size=huge")).toEqual(EMPTY_DIRECTORY_QUERY);
    expect(parse("size=1000-")).toEqual(EMPTY_DIRECTORY_QUERY);
  });

  it("drops flags that are not on and pages that are not whole numbers above 1", () => {
    for (const v of ["0", "false", "no", "maybe", ""]) {
      expect(parse(`hiring=${v}&members=${v}`)).toEqual(EMPTY_DIRECTORY_QUERY);
    }
    for (const v of ["0", "-2", "1", "1.5", "two", "", "1e3", "0x10"]) {
      expect(parse(`page=${v}`).page).toBe(1);
    }
  });

  it("drops a blank or whitespace search", () => {
    expect(parse("q=")).toEqual(EMPTY_DIRECTORY_QUERY);
    expect(parse("q=%20%20%20")).toEqual(EMPTY_DIRECTORY_QUERY);
  });

  it("ignores params it does not know", () => {
    expect(parse("utm_source=newsletter&region=west&sort=name")).toEqual(EMPTY_DIRECTORY_QUERY);
  });

  it("keeps the known values when others are unknown", () => {
    expect(parse("industry=nope&city=oxnard&size=xl&members=1")).toEqual(q({ city: "Oxnard", membersOnly: true }));
  });

  it("takes the first valid value of a repeated param", () => {
    expect(parse("industry=nope&industry=healthcare&industry=technology").industry).toBe("healthcare");
    expect(parse("city=oxnard&city=ventura").city).toBe("Oxnard");
  });

  it("drops a value that an unknown param would only reach by a different vocabulary", () => {
    const other = parseDirectoryParams(new URLSearchParams("industry=healthcare"), { industries: [], careerTypes: [] });
    expect(other.industry).toBeNull();
  });
});

describe("lenient parsing, canonical output", () => {
  const parse = (search: string) => parseDirectoryParams(new URLSearchParams(search), vocab);

  it("accepts city names in any case and with spaces", () => {
    for (const city of COUNTY_CITIES) {
      expect(parse(`city=${encodeURIComponent(city)}`).city).toBe(city);
      expect(parse(`city=${encodeURIComponent(city.toUpperCase())}`).city).toBe(city);
    }
    expect(parse("city=thousand+oaks").city).toBe("Thousand Oaks");
    expect(parse("city=%20Simi%20Valley%20").city).toBe("Simi Valley");
  });

  it("accepts the database form of the size bands, including a hand-typed 1000+", () => {
    for (const s of DIRECTORY_SIZES) expect(parse(`size=${encodeURIComponent(s.value)}`).size).toBe(s.value);
    expect(parse("size=1000+").size).toBe("1000+");
    expect(directoryHref(parse("size=1000+"))).toBe("/directory?size=1000-plus");
  });

  it("accepts true, yes and on for the flags and writes 1", () => {
    for (const v of ["1", "true", "TRUE", "yes", "on"]) {
      const parsed = parse(`hiring=${v}&members=${v}`);
      expect(parsed.hiringNow && parsed.membersOnly).toBe(true);
      expect(directoryHref(parsed)).toBe("/directory?hiring=1&members=1");
    }
  });

  it("lowercases slugs and trims", () => {
    expect(parse("industry=%20HealthCare%20&career_type=Registered-Nurse")).toEqual(
      q({ industry: "healthcare", careerType: "registered-nurse" }),
    );
  });

  it("collapses whitespace in the search and caps its length", () => {
    expect(parse("q=%20%20nurse%20%20%20oxnard%20").q).toBe("nurse oxnard");
    const long = "a".repeat(DIRECTORY_MAX_QUERY_LENGTH + 50);
    expect(parse(`q=${long}`).q).toHaveLength(DIRECTORY_MAX_QUERY_LENGTH);
  });

  it("caps the page", () => {
    expect(parse(`page=${DIRECTORY_MAX_PAGE * 10}`).page).toBe(DIRECTORY_MAX_PAGE);
  });

  it("offers the ten cities as slugs", () => {
    expect(DIRECTORY_CITIES.map((c) => c.name)).toEqual([...COUNTY_CITIES]);
    expect(DIRECTORY_CITIES.find((c) => c.name === "Port Hueneme")?.param).toBe("port-hueneme");
  });
});

describe("state changes", () => {
  const base = q({ q: "nurse", industry: "healthcare", page: 3 });

  it("toggles a choice on, to another value, and off, always back to page 1", () => {
    const on = toggleChoice(base, "city", "Oxnard");
    expect(on).toEqual({ ...base, city: "Oxnard", page: 1 });
    expect(toggleChoice(on, "city", "Ventura").city).toBe("Ventura");
    expect(toggleChoice(on, "city", "Oxnard")).toEqual({ ...base, page: 1 });
    expect(toggleChoice(base, "industry", null)).toEqual({ ...base, industry: null, page: 1 });
  });

  it("toggles flags", () => {
    const on = toggleFlag(base, "membersOnly");
    expect(on.membersOnly).toBe(true);
    expect(on.page).toBe(1);
    expect(toggleFlag(on, "membersOnly")).toEqual({ ...base, page: 1 });
  });

  it("a new search keeps the filters", () => {
    expect(withSearch(base, "  haas ")).toEqual({ ...base, q: "haas", page: 1 });
    expect(withSearch(base, "   ").q).toBeNull();
  });

  it("clears filters but keeps the search", () => {
    const all = q({ q: "haas", industry: "manufacturing", city: "Oxnard", membersOnly: true, hiringNow: true, page: 2 });
    expect(clearDirectoryFilters(all)).toEqual(q({ q: "haas" }));
    expect(hasDirectoryFilters(all)).toBe(true);
    expect(hasDirectoryFilters(clearDirectoryFilters(all))).toBe(false);
  });

  it("knows the default, indexable view", () => {
    expect(isDefaultDirectoryQuery(EMPTY_DIRECTORY_QUERY)).toBe(true);
    expect(isDefaultDirectoryQuery(q({ q: "haas" }))).toBe(false);
    expect(isDefaultDirectoryQuery(q({ page: 2 }))).toBe(false);
    expect(isDefaultDirectoryQuery(q({ membersOnly: true }))).toBe(false);
  });

  it("asks for the page after the last one shown", () => {
    expect(nextDirectoryPage(q({ page: 9 }), 2).page).toBe(3);
    expect(nextDirectoryPage(EMPTY_DIRECTORY_QUERY, DIRECTORY_MAX_PAGE).page).toBe(DIRECTORY_MAX_PAGE);
  });

  it("keeps the filters, not the search or the page, as hidden search inputs", () => {
    const query = q({ q: "nurse", industry: "healthcare", city: "Thousand Oaks", size: "1000+", membersOnly: true, page: 4 });
    expect(directoryHiddenParams(query)).toEqual({
      industry: "healthcare",
      city: "thousand-oaks",
      size: "1000-plus",
      members: "1",
    });
  });
});

describe("toEmployerSearchParams", () => {
  it("maps every filter to lib/data's search params", () => {
    expect(
      toEmployerSearchParams(
        q({
          q: "haas",
          industry: "manufacturing",
          city: "Oxnard",
          size: "1000+",
          careerType: "cnc-machinist",
          hiringNow: true,
          membersOnly: true,
          page: 5,
        }),
      ),
    ).toEqual({
      q: "haas",
      industry: "manufacturing",
      city: "Oxnard",
      size: "1000+",
      careerType: "cnc-machinist",
      hiringNow: true,
      membersOnly: true,
    });
    expect(toEmployerSearchParams(EMPTY_DIRECTORY_QUERY)).toEqual({});
  });

  it("links basic listings to the claim flow on Join", () => {
    expect(directoryClaimHref("haas-automation")).toBe("/join?employer=haas-automation");
  });
});

describe("fetchDirectoryPages", () => {
  const rows = Array.from({ length: 250 }, (_, i) => i);
  function fake(total = rows.length) {
    const calls: { page: number; perPage: number }[] = [];
    const fetchPage = async (page: number, perPage: number): Promise<Paged<number>> => {
      calls.push({ page, perPage });
      const from = (page - 1) * perPage;
      return { items: rows.slice(0, total).slice(from, from + perPage), total, page, perPage };
    };
    return { calls, fetchPage };
  }

  it("shows the first 24 with one read", async () => {
    const { calls, fetchPage } = fake();
    const res = await fetchDirectoryPages(fetchPage, 1);
    expect(res.items).toEqual(rows.slice(0, 24));
    expect(res).toMatchObject({ total: 250, pagesShown: 1, hasMore: true });
    expect(calls).toEqual([{ page: 1, perPage: 24 }]);
  });

  it("shows every page up to the one asked for, in order, in reads of 96", async () => {
    const { calls, fetchPage } = fake();
    const res = await fetchDirectoryPages(fetchPage, 7);
    expect(res.items).toEqual(rows.slice(0, 168));
    expect(res).toMatchObject({ total: 250, pagesShown: 7, hasMore: true });
    expect(calls).toEqual([
      { page: 1, perPage: 96 },
      { page: 2, perPage: 96 },
    ]);
  });

  it("clamps a page past the end to the last page", async () => {
    const { calls, fetchPage } = fake(30);
    const res = await fetchDirectoryPages(fetchPage, 9);
    expect(res.items).toEqual(rows.slice(0, 30));
    expect(res).toMatchObject({ total: 30, pagesShown: 2, hasMore: false });
    expect(calls).toHaveLength(1);
  });

  it("reports an empty result", async () => {
    const { fetchPage } = fake(0);
    expect(await fetchDirectoryPages(fetchPage, 1)).toEqual({ items: [], total: 0, pagesShown: 1, hasMore: false });
  });

  it("ends exactly on a page boundary without a Load more", async () => {
    const { fetchPage } = fake(48);
    expect(await fetchDirectoryPages(fetchPage, 2)).toMatchObject({ pagesShown: 2, hasMore: false });
  });
});

describe("copy", () => {
  it("counts in sentence case", () => {
    expect(directoryCountLine(20, 20, false)).toBe("Showing all 20 employers");
    expect(directoryCountLine(24, 400, false)).toBe("Showing 24 of 400 employers");
    expect(directoryCountLine(1, 1, true)).toBe("1 employer matches");
    expect(directoryCountLine(3, 3, true)).toBe("3 employers match");
    expect(directoryCountLine(24, 60, true)).toBe("Showing 24 of 60 matching employers");
    expect(directoryCountLine(0, 0, true)).toBe("0 employers match");
  });

  it("teaches in the placeholder and carries the count", () => {
    expect(directoryPlaceholder(400)).toBe("Search 400 employers by name, city or role");
  });

  it("describes a filtered view in words", () => {
    expect(
      describeDirectoryQuery(q({ q: "haas", industry: "manufacturing", city: "Oxnard", size: "1000+", membersOnly: true }), {
        industryName: "Manufacturing",
      }),
    ).toEqual(['"haas"', "Manufacturing", "Oxnard", "1,000 or more people", "Members only"]);
    expect(describeDirectoryQuery(q({ careerType: "registered-nurse" }), { careerTypeTitle: "Registered nurse" })).toEqual([
      "Hiring for Registered nurse",
    ]);
  });
});

describe("paths and breadcrumbs", () => {
  it("builds the directory's page paths", () => {
    expect(DIRECTORY_INDUSTRIES_PATH).toBe("/directory/industries");
    expect(employerProfilePath("haas-automation")).toBe("/directory/haas-automation");
    expect(industryPagePath("healthcare")).toBe("/directory/industries/healthcare");
    expect(directoryClaimHref("haas-automation")).toBe("/join?employer=haas-automation");
  });

  it("filters the directory to one industry with the canonical URL", () => {
    expect(industryDirectoryHref("transportation-logistics")).toBe("/directory?industry=transportation-logistics");
    expect(parseDirectoryParams(new URLSearchParams("industry=transportation-logistics"), vocab).industry).toBe(
      "transportation-logistics",
    );
  });

  it("starts every trail at Home, then Directory", () => {
    expect(directoryTrail()).toEqual([
      { name: "Home", path: "/" },
      { name: "Directory", path: "/directory" },
    ]);
    expect(industriesTrail()).toEqual([...directoryTrail(), { name: "Industries", path: "/directory/industries" }]);
    expect(industryTrail({ slug: "healthcare", name: "Healthcare" })).toEqual([
      ...industriesTrail(),
      { name: "Healthcare", path: "/directory/industries/healthcare" },
    ]);
  });

  it("puts an employer under its industry when it has one", () => {
    const employer = { slug: "haas-automation", name: "Haas Automation", industry: "manufacturing", industry_name: "Manufacturing" };
    expect(employerTrail(employer)).toEqual([
      ...directoryTrail(),
      { name: "Manufacturing", path: "/directory/industries/manufacturing" },
      { name: "Haas Automation", path: "/directory/haas-automation" },
    ]);
    expect(employerTrail({ ...employer, industry: null, industry_name: null })).toEqual([
      ...directoryTrail(),
      { name: "Haas Automation", path: "/directory/haas-automation" },
    ]);
  });
});
