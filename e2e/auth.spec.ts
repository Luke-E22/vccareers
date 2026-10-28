import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Employer sign-in (Phase 5 auth). Runs without Supabase, so the site is in demo mode: the form
 * validates on the server and reports demo mode instead of sending a link (the Supabase call
 * itself is covered with a mock in lib/auth/sign-in.test.ts).
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoAxeViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
}

test.describe("/sign-in", () => {
  test("is a noindex page with its own title", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page).toHaveTitle("Employer sign-in | VC Careers");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: /Work email/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Email me a link" })).toBeVisible();
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("textbox", { name: /Work email/ })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("asks for an email when the field is blank, and focuses it", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Email me a link" }).click();
    const email = page.getByRole("textbox", { name: /Work email/ });
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAccessibleDescription(/Enter your email address\./);
    await expect(email).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test("rejects something that is not an address and keeps what was typed", async ({ page }) => {
    await page.goto("/sign-in");
    const email = page.getByRole("textbox", { name: /Work email/ });
    await email.fill("pat@curri");
    await email.press("Enter");
    await expect(page.getByText("Enter an email address like name@company.com.")).toBeVisible();
    await expect(email).toHaveValue("pat@curri");
    await expect(email).toHaveAttribute("aria-invalid", "true");
  });

  test("a valid address reaches the server, which reports demo mode and sends nothing", async ({ page }) => {
    await page.goto("/sign-in?next=%2Fdashboard%2Fposts%2Fnew");
    await page.getByRole("textbox", { name: /Work email/ }).fill("pat@curri.com");
    await page.getByRole("button", { name: "Email me a link" }).click();
    await expect(page.getByText("Demo mode: no account system is connected, so no email was sent.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: /Work email/ })).not.toHaveAttribute("aria-invalid", "true");
    await expectNoAxeViolations(page);
  });

  test("explains an expired or used link", async ({ page }) => {
    await page.goto("/sign-in?next=%2Fdashboard&error=link");
    // Next also renders an empty role="alert" route announcer, so filter by text.
    await expect(page.getByRole("alert").filter({ hasText: "That sign-in link did not work" })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("points to the demo dashboard in a preview without an account system", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "This preview has no account system" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the demo dashboard" })).toHaveAttribute("href", "/dashboard");
  });
});

test.describe("auth routes", () => {
  test("/auth/callback without Supabase goes back to sign-in and says why", async ({ page }) => {
    await page.goto("/auth/callback?code=abc&next=%2Fdashboard%2Fposts%2Fnew");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard%2Fposts%2Fnew&error=unavailable$/);
    await expect(page.getByRole("alert").filter({ hasText: "Sign-in is not available right now" })).toBeVisible();
  });

  test("POST /auth/sign-out clears the hint cookie and lands on a signed-out notice", async ({ page, baseURL }) => {
    const response = await page.request.post("/auth/sign-out", { headers: { origin: baseURL! }, maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toMatch(/\/sign-in\?signed_out=1$/);
    expect(response.headers()["set-cookie"]).toMatch(/vcc_employer=;.*Max-Age=0/i);

    const crossSite = await page.request.post("/auth/sign-out", { headers: { origin: "https://evil.example" }, maxRedirects: 0 });
    expect(crossSite.status()).toBe(403);

    await page.goto("/sign-in?signed_out=1");
    await expect(page.getByRole("status").filter({ hasText: "You are signed out" })).toBeVisible();
  });

  test("GET /auth/sign-out is not allowed", async ({ page }) => {
    const response = await page.request.get("/auth/sign-out", { maxRedirects: 0 });
    expect(response.status()).toBe(405);
  });
});

test.describe("header Dashboard link", () => {
  test("is absent for visitors", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("banner").getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  });

  test("shows for a signed-in employer (vcc_employer=1)", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "vcc_employer", value: "1", url: baseURL! }]);
    await page.goto("/");
    const link = page.getByRole("banner").getByRole("link", { name: "Dashboard" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/dashboard");
    // The header row never scrolls sideways with the extra control.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectNoAxeViolations(page);
  });
});
