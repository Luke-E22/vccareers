import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { parse } from "csv-parse/sync";

/**
 * Phase 4: employer profiles (/directory/[slug]), industry pages (/directory/industries/[slug]) and
 * employer OG images. Runs in seed mode (no Supabase env vars), so expectations come from data/.
 */
// Playwright loads specs as CommonJS, so __dirname (not import.meta) locates data/.
const dataFile = (name: string) => readFileSync(join(__dirname, "..", "data", name), "utf8");

const profiles = JSON.parse(dataFile("member-profiles.json")) as Record<string, { description: string }>;
const links = parse(dataFile("employer-career-types.csv"), { columns: true }) as {
  employer_slug: string;
  career_type_slug: string;
}[];

const MEMBER = "curri";
const BASIC = "haas-automation";
const INDUSTRY = "transportation-logistics";

const curriFirstSentence = profiles[MEMBER]!.description.split(/(?<=\.)\s/)[0]!;
const curriCareerTypes = links.filter((l) => l.employer_slug === MEMBER).map((l) => l.career_type_slug);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

/** The BreadcrumbList JSON-LD's names and the visible breadcrumb's names, which must match. */
async function expectBreadcrumbs(page: Page, names: string[]) {
  const list = (await jsonLd(page)).find((d) => d["@type"] === "BreadcrumbList") as
    | { itemListElement: { name: string; item: string }[] }
    | undefined;
  expect(list?.itemListElement.map((i) => i.name)).toEqual(names);
  const nav = page.getByRole("navigation", { name: "Breadcrumb" });
  expect(await nav.getByRole("listitem").allTextContents()).toEqual(names);
  await expect(nav.locator('[aria-current="page"]')).toHaveText(names.at(-1)!);
}

async function jsonLd(page: Page): Promise<Record<string, unknown>[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((text) => {
    const parsed = JSON.parse(text) as Record<string, unknown> | Record<string, unknown>[];
    return Array.isArray(parsed) ? parsed : [parsed];
  });
}

test.describe("basic listing profile", () => {
  test("shows Basic listing and the claim Callout linking to Join with the employer", async ({ page }) => {
    await page.goto(`/directory/${BASIC}`);
    await expect(page.getByRole("heading", { level: 1, name: "Haas Automation" })).toBeVisible();
    const header = page.getByRole("region", { name: "Haas Automation", exact: true });
    await expect(header.getByText("Basic listing", { exact: true })).toBeVisible();
    await expect(header.getByText("Member", { exact: true })).toHaveCount(0);

    const claim = page.getByRole("region", { name: "Claim this listing", exact: true });
    await expect(claim.getByRole("heading", { name: "Work here? Claim this listing" })).toBeVisible();
    await expect(claim.getByRole("link", { name: "Claim this listing" })).toHaveAttribute(
      "href",
      `/join?employer=${BASIC}`,
    );
    // No members-only sections on a basic listing.
    await expect(page.getByRole("region", { name: "Latest news", exact: true })).toHaveCount(0);
    await expect(page.getByText("Featured employer")).toHaveCount(0);
  });

  test("has unique metadata and Organization JSON-LD with an address", async ({ page }) => {
    await page.goto(`/directory/${BASIC}`);
    await expect(page).toHaveTitle("Haas Automation careers in Ventura County | VC Careers");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/directory/${BASIC}$`));
    const org = (await jsonLd(page)).find((d) => d["@type"] === "Organization");
    expect(org).toMatchObject({ name: "Haas Automation", address: { "@type": "PostalAddress", addressLocality: "Oxnard" } });
    await expectBreadcrumbs(page, ["Home", "Directory", "Manufacturing", "Haas Automation"]);
    // The route's own social images, not the site default.
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      new RegExp(`/directory/${BASIC}/opengraph-image`),
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
      "content",
      new RegExp(`/directory/${BASIC}/twitter-image`),
    );
  });

  test("redirects a capitalized slug to the lowercase profile", async ({ page, request }) => {
    const res = await request.get("/directory/Haas-Automation", { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toMatch(new RegExp(`/directory/${BASIC}$`));
    await page.goto("/directory/Haas-Automation");
    await expect(page).toHaveURL(new RegExp(`/directory/${BASIC}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Haas Automation" })).toBeVisible();
  });

  test("the industry link in the header is a 44px target", async ({ page }) => {
    await page.goto(`/directory/${BASIC}`);
    const header = page.getByRole("region", { name: "Haas Automation", exact: true });
    const link = header.locator("dl").getByRole("link", { name: "Manufacturing" });
    await expect(link).toHaveAttribute("href", "/directory/industries/manufacturing");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  test("with no career types listed, the empty state links the directory", async ({ page }) => {
    await page.goto("/directory/port-of-hueneme");
    const hiring = page.getByRole("region", { name: "Hiring for", exact: true });
    await expect(hiring).toContainText("No career types are listed for Port of Hueneme yet.");
    await expect(hiring.getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto(`/directory/${BASIC}`);
    await expectNoAxeViolations(page);
  });
});

test.describe("member profile", () => {
  test("shows the Member Tag, the description, hiring-for Tags and the news section", async ({ page }) => {
    await page.goto(`/directory/${MEMBER}`);
    await expect(page).toHaveTitle("Curri careers in Ventura County | VC Careers");
    const header = page.getByRole("region", { name: "Curri", exact: true });
    await expect(header.getByText("Member", { exact: true })).toBeVisible();
    await expect(header.getByRole("link", { name: /Visit website/ })).toHaveAttribute("href", /^https:\/\//);

    const about = page.getByRole("region", { name: "About", exact: true });
    await expect(about).toContainText(curriFirstSentence);

    const hiring = page.getByRole("region", { name: "Hiring for", exact: true });
    const tags = hiring.getByRole("list").getByRole("link");
    await expect(tags).toHaveCount(curriCareerTypes.length);
    for (const slug of curriCareerTypes) {
      await expect(hiring.locator(`a[href="/quiz/careers/${slug}"]`)).toHaveCount(1);
    }

    const news = page.getByRole("region", { name: "Latest news", exact: true });
    await expect(news.getByRole("heading", { level: 2, name: "Latest news" })).toBeVisible();
    // Seed data may have no posts for Curri: then the empty state says what to do next.
    const cards = news.getByRole("listitem");
    if ((await cards.count()) === 0) await expect(news).toContainText("No news from Curri yet.");

    await expect(page.getByRole("region", { name: "Claim this listing", exact: true })).toHaveCount(0);
    // Featured is a quiz-results placement only: never labeled in the directory.
    await expect(page.getByText("Featured employer")).toHaveCount(0);
  });

  test("has Organization JSON-LD", async ({ page }) => {
    await page.goto(`/directory/${MEMBER}`);
    const org = (await jsonLd(page)).find((d) => d["@type"] === "Organization");
    expect(org).toMatchObject({ "@context": "https://schema.org", name: "Curri", address: { addressLocality: "Ventura" } });
    await expectBreadcrumbs(page, ["Home", "Directory", "Transportation and logistics", "Curri"]);
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto(`/directory/${MEMBER}`);
    await expectNoAxeViolations(page);
  });

  test("serves a 1200x630 PNG OG image", async ({ request }) => {
    for (const path of [`/directory/${MEMBER}/opengraph-image`, `/directory/${BASIC}/twitter-image`]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/png");
      const png = await res.body();
      // PNG IHDR: width and height as big-endian uint32 at bytes 16 and 20.
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    }
  });
});

test("an unknown employer is a 404", async ({ page }) => {
  const res = await page.goto("/directory/no-such-employer-here");
  expect(res?.status()).toBe(404);
});

test.describe("industry page", () => {
  test("lists its employers, members first, and its career types", async ({ page }) => {
    await page.goto(`/directory/industries/${INDUSTRY}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Transportation and logistics");
    await expect(page).toHaveTitle("Transportation and logistics employers in Ventura County | VC Careers");

    const employers = page.getByRole("region", { name: "Employers", exact: true });
    const cards = employers.getByRole("listitem");
    expect(await cards.count()).toBeGreaterThan(1);
    // Curri is the one member: first, linking to its profile, with the Member Tag.
    await expect(cards.first()).toContainText("Curri");
    await expect(cards.first()).toContainText("Member");
    await expect(cards.first().getByRole("link")).toHaveAttribute("href", "/directory/curri");
    // Basic listings say so and, like every card, link to their profile; the claim offer is on it.
    const port = employers.getByRole("link", { name: /Port of Hueneme/ });
    await expect(port).toHaveAttribute("href", "/directory/port-of-hueneme");
    await expect(port).toContainText("Basic listing");
    await expect(port).toContainText("View profile");
    await expect(employers.locator('a[href^="/join"]')).toHaveCount(0);

    const careers = page.getByRole("region", { name: /^Careers in/ });
    for (const slug of ["truck-driver-cdl", "dispatcher", "warehouse-operations"]) {
      await expect(careers.locator(`a[href="/quiz/careers/${slug}"]`)).toHaveCount(1);
    }
    await expect(careers.getByRole("heading", { name: "Pay figures are county medians" })).toBeVisible();
  });

  test("has breadcrumbs from Home, the brand social images, and a 24-card limit", async ({ page, request }) => {
    await page.goto(`/directory/industries/${INDUSTRY}`);
    await expectBreadcrumbs(page, ["Home", "Directory", "Industries", "Transportation and logistics"]);
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const url = await page.locator(selector).getAttribute("content");
      expect(url, selector).toMatch(/\/(opengraph|twitter)-image\.png$/);
      expect((await request.get(new URL(url!).pathname)).status()).toBe(200);
    }
    const employers = page.getByRole("region", { name: "Employers", exact: true });
    const shown = await employers.getByRole("listitem").count();
    expect(shown).toBeLessThanOrEqual(24);
    const total = Number((await employers.locator(".type-eyebrow").textContent())?.match(/^(\d+)/)?.[1]);
    const seeAll = employers.getByRole("link", { name: /^See all \d+ in the directory$/ });
    if (total > 24) await expect(seeAll).toHaveAttribute("href", `/directory?industry=${INDUSTRY}`);
    else {
      expect(shown).toBe(total);
      await expect(seeAll).toHaveCount(0);
    }
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto(`/directory/industries/${INDUSTRY}`);
    await expectNoAxeViolations(page);
  });

  test("redirects a capitalized slug to the lowercase page", async ({ request }) => {
    const res = await request.get("/directory/industries/Healthcare", { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toMatch(/\/directory\/industries\/healthcare$/);
  });

  test("an industry left off the index still answers by URL, with no zero counts", async ({ page }) => {
    const res = await page.goto("/directory/industries/aerospace-defense");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Aerospace and defense");
    await expect(page.getByText("No employers are listed in Aerospace and defense yet.", { exact: false })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/\b0 (employers|career types)/);
  });

  test("an unknown industry is a 404", async ({ page }) => {
    const res = await page.goto("/directory/industries/no-such-industry");
    expect(res?.status()).toBe(404);
  });
});

test.describe("industries index", () => {
  test("links every industry page with its live counts, and is indexable", async ({ page }) => {
    await page.goto("/directory/industries");
    await expect(page).toHaveTitle("Employers by industry in Ventura County | VC Careers");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/directory\/industries$/);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/opengraph-image\.png$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Employers by industry in Ventura County");
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);
    await expectBreadcrumbs(page, ["Home", "Directory", "Industries"]);

    // Industries with no employer yet are left out, and no card shows a zero (audit D10).
    const industries = JSON.parse(dataFile("industries.json")) as { slug: string; name: string }[];
    const cards = page.locator(`main a[href^="/directory/industries/"]`);
    const shown = await cards.count();
    expect(shown).toBeGreaterThan(1);
    expect(shown).toBeLessThan(industries.length);
    await expect(page.locator(".type-eyebrow").first()).toHaveText(`${shown} industries`);
    await expect(page.locator('main a[href="/directory/industries/aerospace-defense"]')).toHaveCount(0);
    for (const industry of industries) {
      const card = page.locator(`main a[href="/directory/industries/${industry.slug}"]`);
      if ((await card.count()) === 0) continue;
      await expect(card.getByRole("heading", { level: 3 })).toHaveText(industry.name);
      await expect(card).toContainText(/\d+ employers?/);
      await expect(card).not.toContainText(/No employers listed yet|\b0 career types/);
    }
    // Transportation and logistics lists Curri and Port of Hueneme at least.
    await expect(page.locator(`main a[href="/directory/industries/${INDUSTRY}"]`)).not.toContainText("No employers");
    // Government also links to every City and County job.
    await expect(page.getByRole("link", { name: "Plus every City and County job with its pay" })).toHaveAttribute(
      "href",
      "/directory/government",
    );

    await page.locator(`main a[href="/directory/industries/${INDUSTRY}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/directory/industries/${INDUSTRY}$`));
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto("/directory/industries");
    await expectNoAxeViolations(page);
  });
});
