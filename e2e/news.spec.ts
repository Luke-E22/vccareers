import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * /news in seed mode (no Supabase): the seed files have no posts, so the feed shows its empty state.
 * Post rendering with fixtures is covered by app/news/news.test.tsx.
 */
test.describe.configure({ timeout: 90_000 });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
// next dev compiles each route and RSC payload on first request, so navigations can take a while.
const NAV = { timeout: 30_000 };

/** Waits until React has hydrated the filter forms, so a click takes the client-side path. */
async function waitForHydration(page: Page) {
  await page.waitForFunction(
    () => {
      const form = document.querySelector("form[action=\"/news\"]");
      return !!form && Object.keys(form).some((k) => k.startsWith("__reactProps"));
    },
    undefined,
    NAV,
  );
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
}

test("news renders its heading, filters and empty state, with unique metadata", async ({ page }) => {
  await page.goto("/news");
  await expect(page).toHaveTitle("News from local employers | VC Careers");
  await expect(page.getByRole("heading", { level: 1, name: "News from local employers" })).toBeVisible();

  const type = page.getByRole("group", { name: "Type" });
  for (const label of ["All", "Openings", "Updates", "Events"]) {
    await expect(type.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  await expect(type.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  const industry = page.getByRole("group", { name: "Industry" });
  await expect(industry.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await industry.getByRole("button").count()).toBeGreaterThan(1);

  await expect(page.getByRole("heading", { name: "No news yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
  await expect(page.getByText("No posts", { exact: true })).toBeVisible();

  const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(canonical).toMatch(/\/news$/);
});

test("news has no axe violations", async ({ page }) => {
  await page.goto("/news");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("news has no horizontal scroll", async ({ page }) => {
  await page.goto("/news");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a filter chip updates the URL, the pressed state and the empty state", async ({ page }) => {
  await page.goto("/news");
  await waitForHydration(page);
  const type = page.getByRole("group", { name: "Type" });
  await type.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page).toHaveURL(/\/news\?type=event$/, NAV);
  await expect(type.getByRole("button", { name: "Events", exact: true })).toHaveAttribute("aria-pressed", "true", NAV);
  await expect(type.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("heading", { name: "No posts match these filters" })).toBeVisible();
  await expect(page).toHaveTitle("Events from local employers | VC Careers");

  // Pressing the pressed chip clears it.
  await type.getByRole("button", { name: "Events", exact: true }).click();
  await expect(page).toHaveURL(/\/news$/, NAV);
  await expect(page.getByRole("heading", { name: "No news yet" })).toBeVisible(NAV);
});

test("filtered news has no axe violations", async ({ page }) => {
  await page.goto("/news?type=opening");
  await expect(page.getByRole("heading", { name: "No posts match these filters" })).toBeVisible(NAV);
  await expectNoAxeViolations(page);
});

test("an unknown post is a 404 that points back to the feed", async ({ page }) => {
  const response = await page.goto("/news/no-such-post-2026-10-28");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "This post is not available" })).toBeVisible(NAV);
  await expect(page.getByRole("link", { name: "See all news" })).toHaveAttribute("href", "/news");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the filters still work: each chip submits its form", async ({ page }) => {
    await page.goto("/news");
    await page.getByRole("group", { name: "Type" }).getByRole("button", { name: "Openings", exact: true }).click();
    await expect(page).toHaveURL(/\/news\?type=opening$/, NAV);
    await expect(page.getByRole("group", { name: "Type" }).getByRole("button", { name: "Openings", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // The industry row carries the type filter along.
    const industry = page.getByRole("group", { name: "Industry" });
    const chip = industry.getByRole("button").nth(1);
    const slug = await chip.getAttribute("value");
    await chip.click();
    await expect(page).toHaveURL(new RegExp(`/news\\?type=opening&industry=${slug}$`), NAV);
    await expect(page.getByRole("group", { name: "Industry" }).getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "No posts match these filters" })).toBeVisible();
  });
});
