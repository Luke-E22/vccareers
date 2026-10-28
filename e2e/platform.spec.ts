import { expect, test, type Page } from "@playwright/test";

/**
 * Generated platform files (SPEC 6, 13.1): /sitemap.xml, /robots.txt and /manifest.webmanifest, in
 * seed mode. Requests only, except where a page is needed to parse XML or read the <head>.
 */

/** The URL paths that must never be in the sitemap (lib/seo/sitemap.ts SITEMAP_EXCLUDED_PATHS). */
const EXCLUDED = [
  "/quiz/results",
  "/dashboard",
  "/admin",
  "/styleguide",
  "/sign-in",
  "/auth",
  "/join/checkout",
  "/join/welcome",
  "/newsletter",
  "/directory/government/search",
  "/s",
  "/api",
];

async function parseSitemap(page: Page, xml: string): Promise<{ ok: boolean; root: string; locs: string[]; lastmods: string[] }> {
  await page.goto("about:blank");
  return page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const ok = doc.getElementsByTagName("parsererror").length === 0;
    return {
      ok,
      root: doc.documentElement.nodeName,
      locs: Array.from(doc.getElementsByTagName("loc")).map((n) => n.textContent ?? ""),
      lastmods: Array.from(doc.getElementsByTagName("lastmod")).map((n) => n.textContent ?? ""),
    };
  }, xml);
}

test.describe("sitemap.xml", () => {
  test("is valid XML with every kind of page and none of the private ones", async ({ page, request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("xml");
    const { ok, root, locs, lastmods } = await parseSitemap(page, await res.text());
    expect(ok).toBe(true);
    expect(root).toBe("urlset");
    expect(locs.length).toBeGreaterThan(1000);

    // Absolute and unique.
    expect(new Set(locs).size).toBe(locs.length);
    for (const loc of locs) expect(loc).toMatch(/^https?:\/\/[^/]+\//);
    const paths = locs.map((l) => new URL(l).pathname);

    // A career type, an employer, the news feed with no post pages (seed mode has none), a County class page.
    expect(paths).toContain("/");
    expect(paths).toContain("/quiz/careers/registered-nurse");
    expect(paths).toContain("/directory/haas-automation");
    expect(paths).toContain("/directory/curri");
    expect(paths).toContain("/news");
    expect(paths.some((p) => p.startsWith("/news/"))).toBe(false);
    expect(paths).toContain("/directory/government/county-of-ventura");
    expect(paths.some((p) => /^\/directory\/government\/county-of-ventura\/[^/]+$/.test(p))).toBe(true);
    for (const p of ["/about", "/about/schools", "/about/featured", "/about/data", "/contact", "/privacy", "/terms", "/employer-terms", "/join"]) {
      expect(paths).toContain(p);
    }

    for (const p of paths) {
      for (const x of EXCLUDED) expect(p === x || p.startsWith(`${x}/`), `${p} is excluded`).toBe(false);
    }
    for (const m of lastmods) expect(Number.isNaN(Date.parse(m))).toBe(false);
  });

  test("its dynamic URLs load", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    const paths = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
    const sample = [
      paths.find((p) => p.startsWith("/quiz/careers/")),
      paths.find((p) => /^\/directory\/government\/county-of-ventura\/[^/]+$/.test(p)),
      paths.find((p) => p.startsWith("/directory/industries/")),
      "/directory/haas-automation",
    ];
    for (const p of sample) {
      expect(p).toBeTruthy();
      expect((await request.get(p ?? "/")).status(), p).toBe(200);
    }
  });
});

test("robots.txt allows the site, disallows the private routes and names the sitemap", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  const text = await res.text();
  expect(text).toContain("User-Agent: *");
  expect(text).toContain("Allow: /\n");
  for (const d of [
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
  ]) {
    expect(text).toContain(`Disallow: ${d}\n`);
  }
  expect(text).toMatch(/^Sitemap: https?:\/\/[^/]+\/sitemap\.xml$/m);
  expect(text).not.toMatch(/^Disallow: \/$/m);
});

test.describe("manifest.webmanifest", () => {
  test("is JSON with the app name, standalone display and icons that load", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/manifest\+json|application\/json/);
    const m = (await res.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: { src: string; sizes: string; type: string }[];
    };
    expect(m.name).toBe("VC Careers");
    expect(m.short_name).toBeTruthy();
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(m.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of m.icons) {
      const img = await request.get(icon.src);
      expect(img.status(), icon.src).toBe(200);
      expect(img.headers()["content-type"]).toContain(icon.type);
    }
  });

  test("is linked from every page's head", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute("href", /\/manifest\.webmanifest$/);
  });
});
