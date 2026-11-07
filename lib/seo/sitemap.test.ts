// @vitest-environment jsdom
/**
 * sitemap.xml and robots.txt (SPEC 13.1). The builder on fixtures, then app/sitemap.ts on the real
 * seed data (no Supabase) with its counts checked against lib/data, then the robots rules. The XML
 * and the robots text are produced by Next's own serializers, so what is checked here is what ships.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  hasSupabase: false,
  siteUrl: "https://venturacountycareers.com",
}));

import { resolveRobots, resolveSitemap } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import { getCareerTypes } from "@/lib/data/careers";
import { getPublishedEmployerSlugs } from "@/lib/data/employers";
import { getGovAgencies, getGovClasses } from "@/lib/data/gov";
import { getIndustries } from "@/lib/data/industries";
import { getNewsPosts } from "@/lib/data/news";
import {
  ROBOTS_DISALLOW,
  SITEMAP_EXCLUDED_PATHS,
  SITEMAP_URL_LIMIT,
  STATIC_SITEMAP_PATHS,
  buildRobots,
  buildSitemap,
  isExcludedFromSitemap,
  latestDate,
  sitemapPaths,
  toLastModified,
  type SitemapData,
} from "./sitemap";

const BASE = "https://venturacountycareers.com";

const FIXTURE: SitemapData = {
  careerTypeSlugs: ["registered-nurse", "electrician"],
  employerSlugs: ["curri", "haas-automation", "basic-co"],
  industrySlugs: ["health-care", "manufacturing"],
  newsPosts: [
    { slug: "now-hiring-drivers-2026-10-01", publishedAt: "2026-10-01T16:00:00+00:00" },
    { slug: "open-house-2026-10-20", publishedAt: "2026-10-20T09:30:00Z" },
  ],
  govAgencies: [
    {
      href: "/directory/government/county-of-ventura",
      lastModified: "2026-10-27T18:04:11.000Z",
      classHrefs: ["/directory/government/county-of-ventura/accountant-i", "/directory/government/county-of-ventura/nurse-ii"],
    },
    { href: "/directory/government/city-of-ojai", lastModified: null, classHrefs: ["/directory/government/city-of-ojai/planner"] },
  ],
};

function parseXml(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
  return doc;
}

function locs(doc: Document): string[] {
  return Array.from(doc.getElementsByTagName("loc")).map((n) => n.textContent ?? "");
}

function pathOf(url: string): string {
  return new URL(url).pathname;
}

describe("sitemapPaths and buildSitemap (fixtures)", () => {
  it("lists every static page, then career types, employers, industries, posts and City and County pages", () => {
    const paths = sitemapPaths(FIXTURE).map((p) => p.path);
    expect(paths.slice(0, STATIC_SITEMAP_PATHS.length)).toEqual([...STATIC_SITEMAP_PATHS]);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/quiz/careers/registered-nurse",
        "/directory/basic-co",
        "/directory/industries/manufacturing",
        "/news/open-house-2026-10-20",
        "/directory/government/county-of-ventura",
        "/directory/government/county-of-ventura/nurse-ii",
        "/directory/government/city-of-ojai/planner",
      ]),
    );
    const dynamic =
      FIXTURE.careerTypeSlugs.length +
      FIXTURE.employerSlugs.length +
      FIXTURE.industrySlugs.length +
      FIXTURE.newsPosts.length +
      FIXTURE.govAgencies.reduce((n, a) => n + 1 + a.classHrefs.length, 0);
    expect(paths).toHaveLength(STATIC_SITEMAP_PATHS.length + dynamic);
  });

  it("makes every URL absolute on the site URL", () => {
    const entries = buildSitemap(FIXTURE, BASE);
    for (const e of entries) expect(e.url.startsWith(`${BASE}/`)).toBe(true);
    expect(entries[0]?.url).toBe(`${BASE}/`);
    expect(buildSitemap(FIXTURE, "https://preview.example.com")[1]?.url).toBe("https://preview.example.com/quiz");
  });

  it("sets lastModified only where the data has a date", () => {
    const byPath = new Map(sitemapPaths(FIXTURE).map((p) => [p.path, p.lastModified]));
    expect(byPath.get("/news/now-hiring-drivers-2026-10-01")).toBe("2026-10-01T16:00:00.000Z");
    expect(byPath.get("/news")).toBe("2026-10-20T09:30:00.000Z");
    expect(byPath.get("/directory/government/county-of-ventura")).toBe("2026-10-27T18:04:11.000Z");
    expect(byPath.get("/directory/government/county-of-ventura/accountant-i")).toBe("2026-10-27T18:04:11.000Z");
    expect(byPath.get("/directory/government")).toBe("2026-10-27T18:04:11.000Z");
    expect(byPath.get("/directory/government/city-of-ojai")).toBeUndefined();
    expect(byPath.get("/quiz/careers/registered-nurse")).toBeUndefined();
    expect(byPath.get("/directory/curri")).toBeUndefined();
    expect(byPath.get("/")).toBeUndefined();
  });

  it("drops duplicates and anything under an excluded route", () => {
    const data: SitemapData = {
      ...FIXTURE,
      employerSlugs: ["curri", "curri"],
      govAgencies: [{ href: "/directory/government/search", lastModified: null, classHrefs: ["/directory/government/search/x"] }],
    };
    const paths = sitemapPaths(data).map((p) => p.path);
    expect(paths.filter((p) => p === "/directory/curri")).toHaveLength(1);
    expect(paths.some((p) => p.startsWith("/directory/government/search"))).toBe(false);
  });

  it("encodes slugs so <loc> is valid XML (Next does not escape it)", () => {
    const entries = buildSitemap({ ...FIXTURE, employerSlugs: ["a&b", "o'neil", "x<y"] }, BASE);
    const urls = entries.map((e) => e.url);
    expect(urls).toContain(`${BASE}/directory/a%26b`);
    expect(urls).toContain(`${BASE}/directory/o%27neil`);
    expect(urls).toContain(`${BASE}/directory/x%3Cy`);
    parseXml(resolveSitemap(entries));
  });

  it("serializes to XML that parses, one <url> per entry", () => {
    const entries = buildSitemap(FIXTURE, BASE);
    const doc = parseXml(resolveSitemap(entries));
    expect(doc.documentElement.nodeName).toBe("urlset");
    expect(doc.documentElement.getAttribute("xmlns")).toBe("http://www.sitemaps.org/schemas/sitemap/0.9");
    expect(locs(doc)).toEqual(entries.map((e) => e.url));
  });
});

describe("isExcludedFromSitemap", () => {
  it("matches each excluded route and everything under it, not look-alikes", () => {
    for (const p of SITEMAP_EXCLUDED_PATHS) {
      expect(isExcludedFromSitemap(p)).toBe(true);
      expect(isExcludedFromSitemap(`${p}/anything`)).toBe(true);
    }
    expect(isExcludedFromSitemap("/quiz/results/l1-abc?x=1")).toBe(true);
    expect(isExcludedFromSitemap("/newsletter/confirm")).toBe(true);
    expect(isExcludedFromSitemap("/s/abc123")).toBe(true);
    expect(isExcludedFromSitemap("/quiz")).toBe(false);
    expect(isExcludedFromSitemap("/quiz/careers")).toBe(false);
    expect(isExcludedFromSitemap("/join")).toBe(false);
    expect(isExcludedFromSitemap("/directory/government")).toBe(false);
    expect(isExcludedFromSitemap("/directory/government/county-of-ventura")).toBe(false);
    expect(isExcludedFromSitemap("/sign-in-help")).toBe(false);
    expect(isExcludedFromSitemap("/news")).toBe(false);
  });
});

describe("date helpers", () => {
  it("normalizes valid dates and drops the rest", () => {
    expect(toLastModified("2026-10-01")).toBe("2026-10-01T00:00:00.000Z");
    expect(toLastModified(null)).toBeUndefined();
    expect(toLastModified("")).toBeUndefined();
    expect(toLastModified("not a date")).toBeUndefined();
    expect(latestDate(["2026-01-01", null, "bogus", "2026-03-01T00:00:00Z"])).toBe("2026-03-01T00:00:00.000Z");
    expect(latestDate([null, undefined])).toBeUndefined();
  });
});

describe("app/sitemap.ts on the seed data", () => {
  it("has every static page and as many dynamic URLs as lib/data publishes", async () => {
    const entries = await sitemap();
    const paths = entries.map((e) => pathOf(e.url));

    const [careerTypes, employers, industries, news, agencies] = await Promise.all([
      getCareerTypes(),
      getPublishedEmployerSlugs(),
      getIndustries(),
      getNewsPosts({ perPage: 100 }),
      getGovAgencies(),
    ]);
    const available = agencies.filter((a) => a.available);
    const classes = (await Promise.all(available.map((a) => getGovClasses(a.slug)))).flat();

    for (const p of STATIC_SITEMAP_PATHS) expect(paths).toContain(p);
    const count = (re: RegExp) => paths.filter((p) => re.test(p)).length;
    expect(count(/^\/quiz\/careers\/[^/]+$/)).toBe(careerTypes.length);
    expect(count(/^\/directory\/industries\/[^/]+$/)).toBe(industries.length);
    expect(count(/^\/news\/[^/]+$/)).toBe(news.total);
    expect(count(/^\/directory\/government\/[^/]+$/)).toBe(available.length);
    expect(count(/^\/directory\/government\/[^/]+\/[^/]+$/)).toBe(classes.length);
    // Employer profiles: /directory/<slug>, minus the static /directory/industries and /directory/government.
    expect(count(/^\/directory\/[^/]+$/) - 2).toBe(employers.length);

    expect(careerTypes.length).toBeGreaterThan(0);
    expect(employers.length).toBeGreaterThan(0);
    expect(classes.length).toBeGreaterThan(1000);
    for (const ct of careerTypes) expect(paths).toContain(`/quiz/careers/${ct.slug}`);
    for (const slug of employers) expect(paths).toContain(`/directory/${slug}`);
    for (const c of classes) expect(paths).toContain(c.href);
    expect(entries.length).toBe(STATIC_SITEMAP_PATHS.length + careerTypes.length + employers.length + industries.length + news.total + available.length + classes.length);
    expect(entries.length).toBeLessThan(SITEMAP_URL_LIMIT);
  });

  it("is absolute, unique, free of excluded routes, and valid XML", async () => {
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url.startsWith(`${BASE}/`)).toBe(true);
      expect(isExcludedFromSitemap(pathOf(url))).toBe(false);
      expect(url).not.toMatch(/[?#]/);
    }
    const doc = parseXml(resolveSitemap(entries));
    expect(locs(doc)).toHaveLength(entries.length);
    for (const mod of Array.from(doc.getElementsByTagName("lastmod"))) {
      expect(Number.isFinite(Date.parse(mod.textContent ?? ""))).toBe(true);
    }
  });

  it("seed mode has no news posts, so the feed is listed and no post page is", async () => {
    const paths = (await sitemap()).map((e) => pathOf(e.url));
    expect(paths).toContain("/news");
    expect(paths.some((p) => p.startsWith("/news/"))).toBe(false);
  });

  it("dates City and County pages with when we downloaded the pay schedules", async () => {
    const entries = await sitemap();
    const county = entries.find((e) => pathOf(e.url) === "/directory/government/county-of-ventura");
    expect(county).toBeDefined();
    expect(typeof county?.lastModified).toBe("string");
    const agency = (await getGovAgencies()).find((a) => a.slug === "county-of-ventura");
    expect(county?.lastModified).toBe(latestDate(agency?.sourceDocuments.map((d) => d.retrievedAt) ?? []));
  });
});

describe("robots", () => {
  const disallowAll = "User-Agent: *\nDisallow: /\n\n";

  /** The deploy variables app/robots.ts reads, all cleared, then the case's values. */
  function stubDeploy(vars: Record<string, string>) {
    for (const name of ["VCC_NETLIFY_CONTEXT", "VCC_SEARCH_INDEXING", "SEARCH_INDEXING", "NETLIFY", "CONTEXT", "VERCEL_ENV"]) vi.stubEnv(name, "");
    for (const [name, value] of Object.entries(vars)) vi.stubEnv(name, value);
  }

  it("allows all but the private routes once indexing is allowed, and names the sitemap", () => {
    const r = buildRobots({ indexingAllowed: true, baseUrl: BASE });
    expect(r.sitemap).toBe(`${BASE}/sitemap.xml`);
    const text = resolveRobots(r);
    expect(text).toContain("User-Agent: *\nAllow: /\n");
    for (const d of ROBOTS_DISALLOW) expect(text).toContain(`Disallow: ${d}\n`);
    expect(text).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    expect(text).not.toMatch(/^Disallow: \/$/m);
  });

  it("covers the SPEC 13.1 list and the private routes", () => {
    expect([...ROBOTS_DISALLOW]).toEqual(
      expect.arrayContaining([
        "/quiz/results/",
        "/dashboard",
        "/admin",
        "/styleguide",
        "/api/",
        "/auth/",
        "/sign-in",
        "/join/checkout",
        "/join/welcome",
        "/newsletter/",
        "/directory/government/search",
      ]),
    );
  });

  it("disallows everything before launch and on previews, with no sitemap line", () => {
    const r = buildRobots({ indexingAllowed: false, baseUrl: BASE });
    expect(r.sitemap).toBeUndefined();
    expect(resolveRobots(r)).toBe(disallowAll);
  });

  it("app/robots.ts: Netlify production is indexed only with SEARCH_INDEXING=on", () => {
    stubDeploy({ VCC_NETLIFY_CONTEXT: "production" });
    expect(resolveRobots(robots()), "production, no flag").toBe(disallowAll);
    stubDeploy({ VCC_NETLIFY_CONTEXT: "production", VCC_SEARCH_INDEXING: "off", SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots()), "the build's copy wins").toBe(disallowAll);
    stubDeploy({ VCC_NETLIFY_CONTEXT: "production", VCC_SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots())).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    stubDeploy({ NETLIFY: "true", CONTEXT: "production", SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots()), "during the Netlify build").toContain(`Sitemap: ${BASE}/sitemap.xml`);
    vi.unstubAllEnvs();
  });

  it("app/robots.ts: deploy previews, branch deploys and development never are, even with the flag", () => {
    for (const context of ["deploy-preview", "branch-deploy", "preview-server", "dev"]) {
      stubDeploy({ VCC_NETLIFY_CONTEXT: context, VCC_SEARCH_INDEXING: "on", SEARCH_INDEXING: "on" });
      expect(resolveRobots(robots()), context).toBe(disallowAll);
    }
    // Vitest runs with NODE_ENV=test: development, like next dev.
    stubDeploy({ SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots()), "next dev").toBe(disallowAll);
    vi.unstubAllEnvs();
  });

  it("app/robots.ts keeps the Vercel fallback, and a production build with no host follows the flag", () => {
    stubDeploy({ VERCEL_ENV: "preview", SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots())).toBe(disallowAll);
    stubDeploy({ VERCEL_ENV: "production" });
    expect(resolveRobots(robots())).toBe(disallowAll);
    stubDeploy({ VERCEL_ENV: "production", SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots())).toContain(`Sitemap: ${BASE}/sitemap.xml`);
    stubDeploy({ NODE_ENV: "production" });
    expect(resolveRobots(robots()), "next start").toBe(disallowAll);
    stubDeploy({ NODE_ENV: "production", SEARCH_INDEXING: "on" });
    expect(resolveRobots(robots()), "next start, CI e2e").toContain(`Sitemap: ${BASE}/sitemap.xml`);
    vi.unstubAllEnvs();
  });

  it("every disallowed route is also kept out of the sitemap", () => {
    for (const d of ROBOTS_DISALLOW) expect(isExcludedFromSitemap(d.replace(/\/$/, ""))).toBe(true);
  });
});
