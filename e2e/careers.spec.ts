import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** Phase 3: /quiz/careers (index) and /quiz/careers/[slug] (career type pages). */

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Navigates and waits for a good response. Under next dev, other work in this checkout makes the
 * server recompile, and a Fast Refresh full reload can abort a navigation (net::ERR_ABORTED) or a
 * route can answer 404 for a moment, so a failed load is retried (same helper as quiz-flow.spec.ts).
 */
async function open(page: Page, path: string) {
  await expect(async () => {
    const response = await page.goto(path);
    expect(response?.status() ?? 0).toBeLessThan(400);
  }).toPass({ timeout: 90_000 });
}

async function careerTypeLinks(page: Page): Promise<string[]> {
  await open(page, "/quiz/careers");
  const hrefs = await page
    .getByRole("main")
    .locator('a[href^="/quiz/careers/"]')
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return [...new Set(hrefs)];
}

async function jsonLdTypes(page: Page): Promise<string[]> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((text) => {
    const data = JSON.parse(text) as Record<string, unknown> | Record<string, unknown>[];
    return (Array.isArray(data) ? data : [data]).map((d) => String(d["@type"]));
  });
}

test("the index lists all 20 career types grouped by industry, with a link to the quiz", async ({ page }) => {
  const links = await careerTypeLinks(page);
  expect(links).toHaveLength(20);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Careers you can start right here");
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Take the quiz" })).toHaveAttribute("href", "/quiz");
  await expect(main.getByRole("heading", { level: 2, name: "Healthcare" })).toBeVisible();
  await expect(page.getByTestId("onet-attribution")).toContainText("O*NET 31.0 Database");
  expect(await jsonLdTypes(page)).toContain("BreadcrumbList");
});

test("every career type page renders its header, stats, pathway and Occupation JSON-LD", async ({ page }) => {
  test.slow();
  const links = await careerTypeLinks(page);
  expect(links.length).toBeGreaterThanOrEqual(20);

  for (const href of links) {
    await open(page, href);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1, href).toHaveCount(1);
    await expect(h1, href).not.toBeEmpty();
    await expect(page, href).toHaveTitle(/^How to (become|work in) .+ in Ventura County \| VC Careers$/);

    // Four stats, each a figure or "Not published".
    const stats = page.getByTestId("career-stats");
    await expect(stats.locator("dd"), href).toHaveCount(4);
    for (const value of await stats.locator("dd").allTextContents()) {
      expect(value, href).toMatch(/^(\$[\d,]+|[\d,]+|Not published|.+(years?|yrs?|months?))$/);
    }
    await expect(page.getByRole("heading", { name: "Pay figures are county medians" }), href).toHaveCount(1);

    const pathway = page.getByRole("list", { name: "How to get there" });
    expect(await pathway.locator(":scope > li").count(), href).toBeGreaterThanOrEqual(3);

    await expect(page.getByRole("heading", { level: 2, name: "Who hires for this here" }), href).toBeVisible();
    // Paid placement never appears on a career type page.
    await expect(page.getByText("Featured employer", { exact: true }), href).toHaveCount(0);

    const types = await jsonLdTypes(page);
    expect(types, href).toContain("Occupation");
    expect(types, href).toContain("BreadcrumbList");
    await expect(page.getByTestId("onet-attribution"), href).toHaveCount(1);
  }
});

test("a career type without published pay says Not published and leaves estimatedSalary out", async ({ page }) => {
  await open(page, "/quiz/careers/product-designer");
  const stats = page.getByTestId("career-stats");
  await expect(stats.getByText("Not published")).toHaveCount(2);
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(blocks.join("")).not.toContain("estimatedSalary");
});

test("every employer card, basic listings too, links to its profile, never to Join", async ({ page }) => {
  await open(page, "/quiz/careers/software-developer");
  const band = page.getByRole("region", { name: "Who hires for this here" });
  const cards = band.locator("a.vcc-employer");
  expect(await cards.count()).toBeGreaterThan(0);
  for (const href of await cards.evaluateAll((els) => els.map((el) => el.getAttribute("href")))) {
    expect(href).toMatch(/^\/directory\/[a-z0-9-]+$/);
  }
  await expect(band.locator("a.vcc-employer--basic").first()).toContainText("View profile");
  await expect(band.locator('a[href^="/join"]')).toHaveCount(0);
  await expect(band.getByRole("link", { name: "See all in the directory" })).toHaveAttribute(
    "href",
    "/directory?career_type=software-developer",
  );
});

test("an unknown career type is a 404", async ({ request }) => {
  // request.get, not page.goto: under next dev a navigation can come back null mid-recompile.
  expect((await request.get("/quiz/careers/not-a-career")).status()).toBe(404);
});

test("the career type OG image renders", async ({ request }) => {
  const response = await request.get("/quiz/careers/electrician/opengraph-image");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
});

test("the career types index has no axe violations", async ({ page }) => {
  await open(page, "/quiz/careers");
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("a career type page has no axe violations", async ({ page }) => {
  await open(page, "/quiz/careers/registered-nurse");
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});
