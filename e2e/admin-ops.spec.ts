import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The operations side of admin (SPEC 10.5) in demo mode: no Supabase, so lib/auth/session serves
 * the demo admin, every page renders read-only, and nothing is stored (no posts, sessions, school
 * codes or inquiries), so each section shows its empty state. The careers review reads the
 * catalog in data/public.
 *
 * School codes in seed mode: data/school-codes.json does not exist, so /s/<code> can only be
 * checked for an unknown code here. That an existing code sets the cookie and attributes the
 * saved session is proven against the migrations in supabase/tests/admin-ops.test.ts ("school
 * codes create and attribute sessions") and in app/s/[schoolCode]/route.test.ts.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DEMO = "Demo mode: no account system is connected, so nothing is saved.";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const violations = results.violations.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.map((n) => n.target.join(" ")) }));
  expect(violations).toEqual([]);
}

async function open(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("admin operations pages (demo mode)", () => {
  test("/admin/news shows the empty queue and post list, read-only", async ({ page }) => {
    await open(page, "/admin/news");
    await expect(page).toHaveTitle("Admin: news moderation | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "News moderation" })).toBeVisible();
    await expect(main.getByText(DEMO)).toBeVisible();
    await expect(main.getByRole("heading", { level: 2, name: "Reported posts" })).toBeVisible();
    await expect(main.getByText("No reported posts")).toBeVisible();
    await expect(main.getByText("No posts yet")).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Status" })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Employer" })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("/admin/news filters by URL and says when nothing matches", async ({ page }) => {
    await open(page, "/admin/news?status=hidden");
    const main = page.getByRole("main");
    await expect(main.getByRole("combobox", { name: "Status" })).toHaveValue("hidden");
    await expect(main.getByText("No posts match these filters")).toBeVisible();
    await expect(main.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/admin/news");
  });

  test("/admin/quiz shows empty states for every section and no made-up numbers", async ({ page }) => {
    await open(page, "/admin/quiz");
    await expect(page).toHaveTitle("Admin: quiz stats | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Quiz stats" })).toBeVisible();
    const range = main.getByRole("navigation", { name: "Date range" });
    await expect(range.getByRole("link", { name: "Last 30 days" })).toHaveAttribute("aria-current", "page");
    await expect(main.getByText("No database is connected, so no quiz sessions are saved.")).toBeVisible();
    await expect(main.getByText("No totals yet")).toBeVisible();
    await expect(main.getByText(/These counts are self-reported/)).toBeVisible();
    for (const empty of ["No sessions yet", "No results yet", "No school sessions yet", "No campus results yet", "No district results yet", "No featured appearances yet"]) {
      await expect(main.getByText(empty, { exact: true })).toBeVisible();
    }
    await expectNoAxeViolations(page);

    await range.getByRole("link", { name: "Last 90 days" }).click();
    await expect(page).toHaveURL(/\/admin\/quiz\?range=90$/);
    await expect(page.getByRole("navigation", { name: "Date range" }).getByRole("link", { name: "Last 90 days" })).toHaveAttribute("aria-current", "page");
  });

  test("/admin/schools shows the create form read-only and no codes", async ({ page }) => {
    await open(page, "/admin/schools");
    await expect(page).toHaveTitle("Admin: school codes | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "School codes" })).toBeVisible();
    for (const label of ["Code", "School name", "District", "Counselor's name", "Counselor's email"]) {
      await expect(main.getByLabel(label, { exact: false }).first()).toBeVisible();
    }
    const create = main.getByRole("button", { name: "Create code" });
    await expect(create).toBeDisabled();
    await expect(create).toHaveAccessibleDescription(DEMO);
    await expect(main.getByText("No school codes yet")).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("/admin/inquiries lists each inbox with nothing open", async ({ page }) => {
    await open(page, "/admin/inquiries");
    await expect(page).toHaveTitle("Admin: inquiries | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Inquiries" })).toBeVisible();
    for (const title of ["School inquiries (0 open)", "Contact messages (0 open)", "Employer inquiries (0 open)"]) {
      await expect(main.getByRole("heading", { level: 2, name: title })).toBeVisible();
    }
    await expect(main.getByText("Nothing open")).toHaveCount(3);
    await expect(main.getByRole("navigation", { name: "Which messages" }).getByRole("link", { name: "Open" })).toHaveAttribute("aria-current", "page");
    await expectNoAxeViolations(page);

    await open(page, "/admin/inquiries?show=all");
    await expect(page.getByRole("main").getByText("Nothing here yet")).toHaveCount(3);
  });

  test("/admin/careers lists the catalog's proposed steps read-only, by agency and page", async ({ page }) => {
    await open(page, "/admin/careers");
    await expect(page).toHaveTitle("Admin: public careers review | VC Careers");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { level: 1, name: "Public careers review" })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Approved does not mean official" })).toBeVisible();
    await expect(main.getByText("This list is read from the catalog files in data/public.")).toBeVisible();
    const table = main.getByRole("table");
    await expect(table.getByRole("row")).toHaveCount(51); // header + one page of 50
    await expect(table.getByText("Inferred from job titles and pay").first()).toBeVisible();
    const approve = table.getByRole("button", { name: /^Approve: .+ to .+$/ }).first();
    await expect(approve).toBeDisabled();
    await expect(main.getByRole("navigation", { name: "Pages" }).getByText(/^Page 1 of \d+$/)).toBeVisible();
    await expectNoAxeViolations(page);

    await main.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Next page" }).click();
    await expect(page).toHaveURL(/\/admin\/careers\?page=2$/);

    await open(page, "/admin/careers?agency=city-of-ojai");
    const filtered = page.getByRole("main");
    await expect(filtered.getByRole("combobox", { name: "Agency" })).toHaveValue("city-of-ojai");
    const agencyCells = filtered.getByRole("table").locator("tbody tr td:nth-child(2)");
    const count = await agencyCells.count();
    for (let i = 0; i < count; i++) await expect(agencyCells.nth(i)).toHaveText("City of Ojai");

    await open(page, "/admin/careers?view=links");
    const links = page.getByRole("main");
    await expect(links.getByRole("navigation", { name: "What to review" }).getByRole("link", { name: /^Career type links/ })).toHaveAttribute("aria-current", "page");
    await expect(links.getByRole("columnheader", { name: "Career type" })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe("school attribution and quiz starts (seed mode)", () => {
  test("/s/<unknown code> goes to the plain quiz and sets no cookie", async ({ page, context }) => {
    await page.goto("/s/no-such-school");
    await expect(page).toHaveURL(/\/quiz$/);
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === "vcc_school")).toBeUndefined();
  });

  test("POST /api/quiz/start answers 204 with no database and 400 for a bad body", async ({ request }) => {
    expect((await request.post("/api/quiz/start", { data: "{}", headers: { "content-type": "text/plain" } })).status()).toBe(204);
    expect((await request.post("/api/quiz/start", { data: "{nope", headers: { "content-type": "text/plain" } })).status()).toBe(400);
  });

  test("pressing Start sends one start beacon with no school", async ({ page }) => {
    await page.goto("/quiz");
    await page.locator("[data-quiz-ready]").waitFor({ state: "attached", timeout: 30_000 });
    const beacon = page.waitForRequest((r) => r.url().endsWith("/api/quiz/start") && r.method() === "POST");
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const request = await beacon;
    expect(request.postData()).toBe("{}");
  });
});
