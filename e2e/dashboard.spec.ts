import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The employer dashboard and the news composer (SPEC 10.3, 10.4) in demo mode: no Supabase is
 * configured, so lib/auth/session serves Curri's seeded listing and membership (Weekly, active)
 * read-only, and every write returns the demo message. Runs on both Playwright projects.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DEMO = "Demo mode: no account system is connected, so nothing is saved.";
/** A Server Action round trip on a busy dev server can take a few seconds. */
const ACTION = { timeout: 20_000 };

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const violations = results.violations.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.map((n) => n.target.join(" ")) }));
  expect(violations).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("/dashboard (demo mode)", () => {
  test("renders every section: listing status, posts with the quota, stats, billing and team", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveTitle("Employer dashboard | VC Careers");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Curri" })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Demo mode" })).toBeVisible();

    // Listing status and the two listing actions.
    const status = main.getByRole("group", { name: "Listing status" });
    await expect(status.getByText("Published")).toBeVisible();
    await expect(status.getByText("Member")).toBeVisible();
    await expect(main.getByRole("link", { name: "View public profile" })).toHaveAttribute("href", "/directory/curri");
    await expect(main.getByRole("link", { name: "Edit listing" })).toHaveAttribute("href", "/dashboard/listing");

    // In-page section links.
    const nav = main.getByRole("navigation", { name: "Dashboard sections" });
    for (const name of ["Posts", "Stats", "Billing", "Team"]) await expect(nav.getByRole("link", { name })).toBeVisible();

    // Posts: the quota for this period and New post.
    const posts = page.locator("section#posts");
    await expect(posts.getByRole("heading", { level: 2, name: "Posts" })).toBeVisible();
    await expect(posts.getByTestId("quota-callout")).toContainText("1 of 1 post left this week");
    await expect(posts.getByTestId("quota-callout")).toContainText("Your next one opens on");
    await expect(posts.getByRole("link", { name: "New post" })).toHaveAttribute("href", "/dashboard/posts/new");
    await expect(posts.getByText("No posts yet.")).toBeVisible();

    // Stats: last 30 days, labeled as demo numbers.
    const stats = page.locator("section#stats");
    await expect(stats.getByRole("heading", { level: 2, name: "Stats" })).toBeVisible();
    for (const label of [
      "Profile views",
      "Quiz results appearances",
      "Clicks to your website",
      "Post views",
      "Featured appearances",
      "Featured clicks",
      "Featured click-through rate",
    ]) {
      await expect(stats.getByRole("term").filter({ hasText: label })).toBeVisible();
    }
    await expect(stats.getByText(/Demo numbers/)).toBeVisible();

    // Billing: tier and cadence, status, and the owner's Manage billing.
    const billing = page.locator("section#billing");
    await expect(billing.getByRole("heading", { level: 2, name: "Billing" })).toBeVisible();
    await expect(billing.getByText("Weekly, 1 post per week")).toBeVisible();
    await expect(billing.getByText("Active", { exact: true })).toBeVisible();
    await expect(billing.getByRole("button", { name: "Manage billing" })).toBeVisible();

    // Team (Curri's demo user is the owner): the signed-in user and the invite form.
    const team = page.locator("section#team");
    await expect(team.getByRole("heading", { level: 2, name: "Team" })).toBeVisible();
    await expect(team.getByText("demo@example.com (you)")).toBeVisible();
    await expect(team.getByRole("textbox", { name: /Editor's email/ })).toBeVisible();
    await expect(team.getByRole("button", { name: "Send invitation" })).toBeVisible();
  });

  test("Manage billing in demo mode comes back with a note saying billing is off", async ({ page }) => {
    await page.goto("/dashboard");
    const billing = page.locator("section#billing");
    await billing.getByRole("button", { name: "Manage billing" }).click();
    await expect(page).toHaveURL(/[?&]billing=demo/, ACTION);
    await expect(page.locator("section#billing").getByRole("status")).toContainText("Billing is off in the demo");
  });

  test("an invitation in demo mode saves nothing and says so", async ({ page }) => {
    await page.goto("/dashboard");
    const team = page.locator("section#team");
    await team.getByRole("textbox", { name: /Editor's email/ }).fill("editor@example.com");
    await team.getByRole("button", { name: "Send invitation" }).click();
    await expect(team.getByRole("alert")).toHaveText(DEMO, ACTION);
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: "Curri" })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe("/dashboard/posts/new composer (demo mode)", () => {
  test("renders the fields, the quota Callout and the posting rule", async ({ page }) => {
    await page.goto("/dashboard/posts/new");
    await expect(page).toHaveTitle("New post | VC Careers");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "New post" })).toBeVisible();

    const quota = main.getByTestId("quota-callout");
    await expect(quota.getByRole("heading", { name: "1 of 1 post left this week" })).toBeVisible();
    await expect(quota).toContainText("Publishing uses this week's post.");

    await expect(main.getByText(/discriminatory language/)).toBeVisible();
    await expect(main.getByRole("link", { name: "Read the employer terms" })).toHaveAttribute("href", "/employer-terms");

    await expect(main.getByRole("textbox", { name: /^Title/ })).toBeVisible();
    await expect(main.getByRole("combobox", { name: /^Type/ })).toHaveValue("opening");
    await expect(main.getByRole("textbox", { name: /^Post/ })).toBeVisible();
    await expect(main.getByRole("textbox", { name: /Summary for the news card/ })).toBeVisible();
    await expect(main.getByRole("textbox", { name: /^Link$/ })).toBeVisible();
    await expect(main.getByRole("combobox", { name: /Link button/ })).toHaveValue("Apply");
    await expect(main.getByRole("button", { name: "Publish" })).toBeEnabled();
    await expect(main.getByRole("button", { name: "Save draft" })).toBeEnabled();

    // Event fields appear only for events, and the link label follows the type.
    await expect(main.getByLabel(/Event date and time/)).toHaveCount(0);
    await main.getByRole("combobox", { name: /^Type/ }).selectOption("event");
    await expect(main.getByLabel(/Event date and time/)).toBeVisible();
    await expect(main.getByRole("textbox", { name: /Event location/ })).toBeVisible();
    await expect(main.getByRole("combobox", { name: /Link button/ })).toHaveValue("Register");
  });

  test("publishing in demo mode keeps what was typed and returns the demo message", async ({ page }) => {
    await page.goto("/dashboard/posts/new");
    const main = page.getByRole("main");
    await main.getByRole("textbox", { name: /^Title/ }).fill("Now hiring delivery drivers");
    await main.getByRole("textbox", { name: /^Post/ }).fill("We are hiring drivers in Ventura.\n\n- Paid training\n- Weekday shifts");
    await main.getByRole("button", { name: "Publish" }).click();
    const alert = main.getByRole("alert");
    await expect(alert).toHaveText(DEMO, ACTION);
    await expect(alert).toBeFocused();
    await expect(main.getByRole("textbox", { name: /^Title/ })).toHaveValue("Now hiring delivery drivers");
  });

  test("a failed save keeps an event an event: type, link button and event fields survive", async ({ page }) => {
    await page.goto("/dashboard/posts/new");
    const main = page.getByRole("main");
    await main.getByRole("textbox", { name: /^Title/ }).fill("Open house at the yard");
    await main.getByRole("combobox", { name: /^Type/ }).selectOption("event");
    await main.getByRole("combobox", { name: /Link button/ }).selectOption("Read more");
    await main.getByLabel(/Event date and time/).fill("2026-12-05T10:00");
    await main.getByRole("textbox", { name: /Event location/ }).fill("Oxnard");
    await main.getByRole("textbox", { name: /^Post/ }).fill("Come see the trucks.");
    await main.getByRole("button", { name: "Save draft" }).click();
    await expect(main.getByRole("alert")).toHaveText(DEMO, ACTION);
    // The DOM, which the next submit sends, still matches what was chosen.
    await expect(page.locator('select[name="type"]')).toHaveValue("event");
    await expect(page.locator('select[name="link_label"]')).toHaveValue("Read more");
    await expect(page.locator('input[name="event_starts_at"]')).toHaveValue("2026-12-05T10:00");
    await expect(page.locator('input[name="event_location"]')).toHaveValue("Oxnard");
    // A second submit sends the same values (the demo answer shows no type error).
    await main.getByRole("button", { name: "Save draft" }).click();
    await expect(main.getByRole("alert")).toHaveText(DEMO, ACTION);
    await expect(page.locator('select[name="type"]')).toHaveValue("event");
  });

  test("shows field errors from the server next to the fields", async ({ page }) => {
    await page.goto("/dashboard/posts/new");
    const main = page.getByRole("main");
    await main.getByRole("textbox", { name: /^Post/ }).fill("# A heading");
    await main.getByRole("button", { name: "Publish" }).click();
    await expect(main.getByRole("alert")).toHaveText(DEMO, ACTION);
    const title = main.getByRole("textbox", { name: /^Title/ });
    await expect(title).toHaveAttribute("aria-invalid", "true");
    await expect(title).toHaveAccessibleDescription(/Add a title\./);
    await expect(main.getByRole("textbox", { name: /^Post/ })).toHaveAccessibleDescription(/Remove the heading/);
    await expectNoAxeViolations(page);
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto("/dashboard/posts/new");
    await expect(page.getByTestId("quota-callout")).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("an unknown post id is a 404", async ({ page }) => {
    const response = await page.goto("/dashboard/posts/00000000-0000-4000-8000-000000000000");
    expect(response?.status()).toBe(404);
  });
});

test.describe("/dashboard/listing (demo mode)", () => {
  test("renders the onboarding fields filled from the listing and has no axe violations", async ({ page }) => {
    await page.goto("/dashboard/listing");
    await expect(page).toHaveTitle("Edit your listing | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Edit your listing" })).toBeVisible();
    await expect(main.getByRole("textbox", { name: /^Summary/ })).not.toHaveValue("");
    await expect(main.getByRole("group", { name: "Where you have a site" })).toBeVisible();
    await expect(main.getByRole("group", { name: "Career types you hire for" })).toBeVisible();
    await expect(main.getByRole("checkbox", { name: "Ventura" })).toBeChecked();
    await expect(main.getByLabel("Logo")).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("saving in demo mode returns the demo message and keeps every edit in the form", async ({ page }) => {
    await page.goto("/dashboard/listing");
    const main = page.getByRole("main");
    const size = page.locator('select[name="size"]');
    const before = await size.inputValue();
    const choice = before === "50-249" ? "250-999" : "50-249";
    await size.selectOption(choice);
    const camarillo = main.getByRole("checkbox", { name: "Camarillo" });
    const wasChecked = await camarillo.isChecked();
    await camarillo.setChecked(!wasChecked);
    await main.getByRole("button", { name: "Save listing" }).click();
    await expect(main.getByRole("alert")).toHaveText(DEMO, ACTION);
    await expect(size).toHaveValue(choice);
    await expect(camarillo).toBeChecked({ checked: !wasChecked });
  });
});
