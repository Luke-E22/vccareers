import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * Join and onboarding (SPEC 10.2, Phase 5). Runs without Stripe keys or Supabase: tiers show
 * "Price coming soon", and /join/welcome renders the read-only demo context (Curri).
 */

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

test.describe("/join", () => {
  test("renders the hero and four tiers with Price coming soon", async ({ page }) => {
    await page.goto("/join");
    await expect(page).toHaveTitle(/Join as an employer/);
    await expect(page.getByRole("heading", { level: 1, name: "Hire local. Get in front of the next class." })).toBeVisible();
    await expect(page.getByText("For employers", { exact: true })).toBeVisible();

    // Live counts only: employers and career types from seed; quizzes taken is null in seed mode, so
    // hidden, and no tile reads 0 (audit Q4/G7). Two tiles are left, so the row stays.
    await expect(page.getByText("Employers listed")).toBeVisible();
    await expect(page.getByText("Career types in the quiz")).toBeVisible();
    await expect(page.getByText("Quizzes taken")).toHaveCount(0);
    await expect(page.locator("main dl dd").filter({ hasText: /^0$/ })).toHaveCount(0);

    const tiers = page.getByRole("list", { name: "Membership tiers" });
    // Direct children only: each tier also has its own feature list.
    await expect(tiers.locator(":scope > li")).toHaveCount(4);
    await expect(tiers.getByRole("heading", { level: 3 })).toHaveText(["Annual", "Quarterly", "Monthly", "Weekly"]);
    await expect(tiers.getByText("Price coming soon")).toHaveCount(4);
    // No tier is flagged popular while nobody can buy one (audit G16).
    await expect(tiers.getByText("Most popular")).toHaveCount(0);
    await expect(tiers.locator(".vcc-tier--popular")).toHaveCount(0);

    // PricingTier appends the tier name as hidden text; the flex layout puts a space before the colon.
    const monthly = tiers.getByRole("link", { name: /^Join at this level ?: Monthly$/ });
    await expect(monthly).toHaveAttribute("href", /\/join\/checkout\?tier=monthly$/);

    await expect(page.getByRole("heading", { name: "Featured placement add-on" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Public agencies and schools" })).toBeVisible();
    for (const q of ["What happens if my membership lapses?", "How does featured placement work?", "Can I get a refund?"]) {
      await expect(page.getByRole("heading", { level: 3, name: q })).toBeVisible();
    }
  });

  test("claim search finds Haas Automation and carries it into checkout", async ({ page }) => {
    await page.goto("/join");
    await page.getByRole("searchbox", { name: "Search for your listing" }).fill("haas");
    await page.getByRole("button", { name: "Find listing" }).click();
    await expect(page).toHaveURL(/[?&]q=haas/);

    const results = page.getByRole("list", { name: "Basic listings you can claim" });
    await expect(results.getByText("Haas Automation", { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /match(es)? "haas"/ })).toBeVisible();

    await results.getByRole("link", { name: "Claim and join: Haas Automation" }).click();
    await expect(page).toHaveURL(/[?&]employer=haas-automation/);
    await expect(page.getByRole("status").filter({ hasText: "Claiming" })).toContainText("Haas Automation");

    const tiers = page.getByRole("list", { name: "Membership tiers" });
    for (const tier of ["annual", "quarterly", "monthly", "weekly"]) {
      await expect(tiers.locator(`a[href*="/join/checkout?tier=${tier}&employer=haas-automation"]`)).toHaveCount(1);
    }
  });

  test("?employer= preselects a basic listing; a member listing is not claimable", async ({ page }) => {
    await page.goto("/join?employer=haas-automation");
    await expect(page.getByRole("status").filter({ hasText: "Claiming" })).toContainText("Haas Automation");

    await page.goto("/join?employer=curri");
    await expect(page.getByText("Curri is already claimed by a member.")).toBeVisible();
    await expect(page.locator('a[href*="employer=curri"]')).toHaveCount(0);
  });

  test("?checkout=unavailable shows a calm message", async ({ page }) => {
    await page.goto("/join?checkout=unavailable");
    const message = page.getByRole("status").filter({ hasText: "Checkout is not open yet" });
    await expect(message).toBeVisible();
    await expect(message).toContainText("Nothing was charged.");
  });

  test("every reason checkout sends a visitor back has its own message", async ({ page }) => {
    for (const [reason, title] of [
      ["invalid", "That checkout link did not work"],
      ["member", "This listing already has a member"],
      ["error", "Checkout did not open"],
    ] as const) {
      await page.goto(`/join?checkout=${reason}`);
      const message = page.getByRole("status").filter({ hasText: title });
      await expect(message, reason).toBeVisible();
      await expect(message, reason).toContainText("Nothing was charged.");
    }
  });

  test("has no axe violations, with and without search results", async ({ page }) => {
    await page.goto("/join");
    await expectNoAxeViolations(page);
    await page.goto("/join?q=haas&employer=haas-automation&checkout=unavailable");
    await expect(page.getByRole("list", { name: "Basic listings you can claim" })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto("/join?q=zzzz-nothing");
    await expect(page.getByText('No basic listings match "zzzz-nothing".')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe("/join/welcome (demo mode)", () => {
  test("renders the onboarding form read-only and is not indexed", async ({ page }) => {
    await page.goto("/join/welcome");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome, Curri" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Set up your listing" })).toBeVisible();
    await expect(page.getByText("Demo mode: no account system is connected, so nothing is saved.")).toBeVisible();

    await expect(page.getByLabel("Logo")).toBeDisabled();
    await expect(page.getByLabel("Summary")).toBeDisabled();
    await expect(page.getByLabel("Description")).toBeDisabled();
    await expect(page.getByLabel("Website")).toBeDisabled();
    await expect(page.getByLabel("Careers page")).toBeDisabled();

    const hiring = page.getByRole("group", { name: "Hiring for" });
    await expect(hiring.getByRole("checkbox")).not.toHaveCount(0);
    await expect(hiring.getByText(/\d+ (of 10 )?chosen/)).toBeVisible();
    const cities = page.getByRole("group", { name: "Cities" });
    await expect(cities.getByRole("checkbox")).toHaveCount(10);
    await expect(cities.getByRole("checkbox", { name: "Ventura" })).toBeChecked();

    await expect(page.getByRole("button", { name: /Save listing|Publish listing/ })).toBeDisabled();
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto("/join/welcome");
    await expect(page.getByRole("heading", { level: 2, name: "Set up your listing" })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
