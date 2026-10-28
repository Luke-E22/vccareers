import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("home shows the header with the logo and the five sections", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "VC Careers home" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary" });
  for (const label of ["Quiz", "Directory", "News", "Join", "About"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("contentinfo")).toContainText("Keeping Ventura County talent in Ventura County.");
});

test("home has no axe violations", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
});
