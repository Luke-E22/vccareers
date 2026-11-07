import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("home shows the header with the logo and the five sections", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "VC Careers home" })).toBeVisible();
  // Under 768px the sections live in MobileDrawer behind Menu; its nav is also named "Primary".
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) await menu.click();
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

/*
 * The header's accent "Take the quiz" (audit Q5): at every width, compact beside Menu on phones, with a
 * 44px target; left out on home, the quiz and results, where the page has its own main action.
 */
const RESULTS = `/quiz/results/l1-${"3".repeat(32)}${"A".repeat(8)}`;

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const width of [320, 390, 768]) {
  test(`the header fits the logo, Take the quiz and Menu at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/quiz/careers");
    const header = page.getByRole("banner");
    const logo = header.getByRole("link", { name: "VC Careers home" });
    const cta = header.getByRole("link", { name: "Take the quiz", exact: true });
    await expect(logo).toBeVisible();
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", "/quiz");
    await expect(cta).toHaveClass(/\bvcc-btn--accent\b/);

    const boxes: Box[] = [(await logo.boundingBox())!, (await cta.boundingBox())!];
    expect(boxes[1]!.height, "44px tap target").toBeGreaterThanOrEqual(44);
    if (width < 768) {
      const menu = header.getByRole("button", { name: "Menu" });
      await expect(menu).toBeVisible();
      boxes.push((await menu.boundingBox())!);
      // Beside Menu, on the same row.
      expect(Math.abs(boxes[1]!.y + boxes[1]!.height / 2 - (boxes[2]!.y + boxes[2]!.height / 2))).toBeLessThanOrEqual(1);
    } else {
      await expect(header.getByRole("button", { name: "Menu" })).toBeHidden();
      const nav = header.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "About", exact: true })).toBeVisible();
      boxes.push((await nav.getByRole("link", { name: "About", exact: true }).boundingBox())!);
    }
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i]!, boxes[j]!), `header items ${i} and ${j} overlap`).toBe(false);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("at phone width the header leaves Take the quiz out on home, the quiz and results only", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 800 });
  for (const path of ["/", "/quiz", RESULTS]) {
    await page.goto(path);
    const header = page.getByRole("banner");
    await expect(header.getByRole("button", { name: "Menu" }), path).toBeVisible();
    await expect(header.getByRole("link", { name: "Take the quiz", exact: true }), path).toHaveCount(0);
  }
  for (const path of ["/quiz/careers/electrician", "/directory/government", "/about"]) {
    await page.goto(path);
    await expect(page.getByRole("banner").getByRole("link", { name: "Take the quiz", exact: true }), path).toBeVisible();
  }
});
