import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * /news in seed mode (no Supabase): the seed files have no posts, so the page shows no filters and
 * the "Employer news starts soon" card (audit Q14/G9). Post rendering, the filters and their empty
 * state with fixture posts are covered by app/news/news.test.tsx and components/news/components.test.tsx.
 */
test.describe.configure({ timeout: 90_000 });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
// next dev compiles each route and RSC payload on first request, so navigations can take a while.
const NAV = { timeout: 30_000 };

/** Waits until React has hydrated the contact form, so its `?topic=` preselect has run. */
async function waitForContactForm(page: Page) {
  await page.waitForFunction(
    () => {
      const select = document.querySelector("select[name=topic]");
      return !!select && Object.keys(select).some((k) => k.startsWith("__reactProps"));
    },
    undefined,
    NAV,
  );
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
}

test("before the first post: the heading, no filters, the starts-soon card, unique metadata", async ({ page }) => {
  await page.goto("/news");
  await expect(page).toHaveTitle("News from local employers | VC Careers");
  await expect(page.getByRole("heading", { level: 1, name: "News from local employers" })).toBeVisible();

  // No filter chips while there is nothing to filter.
  await expect(page.getByRole("group", { name: "Type" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Industry" })).toHaveCount(0);
  await expect(page.getByText("No posts", { exact: true })).toHaveCount(0);

  const card = page.getByTestId("news-starts-soon");
  await expect(card.getByRole("heading", { level: 2, name: "Employer news starts soon" })).toBeVisible();
  await expect(card).toContainText(
    "Local employers will post their openings, events and updates here, in their own words. Until then:",
  );
  await expect(card.getByRole("link", { name: "Take the career quiz" })).toHaveAttribute("href", "/quiz");
  await expect(card.getByRole("link", { name: "See City and County jobs and pay" })).toHaveAttribute("href", "/directory/government");
  await expect(card.getByRole("link", { name: "Browse local employers" })).toHaveAttribute("href", "/directory");
  await expect(card.getByRole("heading", { level: 3, name: "Get local career news" })).toBeVisible();
  await expect(card.getByRole("link", { name: "Tell us you want to post." })).toHaveAttribute("href", "/contact?topic=employers");
  // Nothing in the card leads to the closed Join checkout.
  await expect(card.locator('a[href^="/join"]')).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Post news as an employer" })).toHaveCount(0);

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

test("a filtered URL from before the first post still works and shows the same card", async ({ page }) => {
  const response = await page.goto("/news?type=event&industry=healthcare");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("Events from local employers: Healthcare | VC Careers");
  await expect(page.getByRole("heading", { name: "Employer news starts soon" })).toBeVisible(NAV);
  await expect(page.getByRole("heading", { name: "No posts match these filters" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Type" })).toHaveCount(0);
});

test("filtered news has no axe violations", async ({ page }) => {
  await page.goto("/news?type=opening");
  await expect(page.getByRole("heading", { name: "Employer news starts soon" })).toBeVisible(NAV);
  await expectNoAxeViolations(page);
});

test("the employers line opens the contact form with Employers and membership chosen", async ({ page }) => {
  await page.goto("/news");
  await page.getByTestId("news-starts-soon").getByRole("link", { name: "Tell us you want to post." }).click();
  await expect(page).toHaveURL(/\/contact\?topic=employers$/, NAV);
  await waitForContactForm(page);
  await expect(page.getByLabel(/What is this about/)).toHaveValue("employers");
});

test("an unknown post is a 404 that points back to the feed", async ({ page }) => {
  const response = await page.goto("/news/no-such-post-2026-10-28");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "This post is not available" })).toBeVisible(NAV);
  await expect(page.getByRole("link", { name: "See all news" })).toHaveAttribute("href", "/news");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the starts-soon card renders on the server and its links work", async ({ page }) => {
    await page.goto("/news");
    const card = page.getByTestId("news-starts-soon");
    await expect(card.getByRole("heading", { name: "Employer news starts soon" })).toBeVisible();
    await card.getByRole("link", { name: "Browse local employers" }).click();
    await expect(page).toHaveURL(/\/directory$/, NAV);
  });
});
