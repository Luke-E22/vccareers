import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The admin employer side (SPEC 10.5) in demo mode: no Supabase is configured, so requireAdmin
 * returns the demo admin, the pages show the seed files read-only, and every write returns the
 * demo message. Runs on both Playwright projects.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DEMO = "Demo mode: no account system is connected, so nothing is saved.";
/** A Server Action round trip on a busy dev server can take a few seconds. */
const ACTION = { timeout: 20_000 };
const NAV = { timeout: 30_000 };

const EXPORT_HEADER =
  "slug,name,website,careers_url,industry,sector,size,hq_city,cities,summary,source,source_url,priority,contact_name,contact_title,contact_email,contact_phone,outreach_notes," +
  "status,published,outreach_status,last_contacted_at,next_followup_at,career_types,claim_pending,claim_requested_email,claimed_at,email_domain,region,industry_name,description,logo_url,id,created_at,updated_at";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const violations = results.violations.map((v) => ({ id: v.id, help: v.help, targets: v.nodes.map((n) => n.target.join(" ")) }));
  expect(violations).toEqual([]);
}

/** Waits until React has hydrated the admin nav (and, when given, one form), so clicks take the client path. */
async function hydrated(page: Page, formLabel?: string) {
  await page.waitForFunction(
    (label) => {
      const reactive = (el: Element | null) => !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
      const nav = document.querySelector('nav[aria-label="Admin"] a');
      const form = label ? document.querySelector(`form[aria-label="${label}"]`) : document.body;
      return reactive(nav) && (label ? reactive(form) : true);
    },
    formLabel ?? null,
    NAV,
  );
}

async function open(page: Page, url: string, formLabel?: string) {
  await page.goto(url, { waitUntil: "load" });
  await hydrated(page, formLabel);
}

async function expectAdminChrome(page: Page, title: string) {
  await expect(page).toHaveTitle(`${title} | VC Careers`);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByText("Signed in as admin@example.com")).toBeVisible();
  await expect(page.getByText(/Demo mode: no account system or database is connected/)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("/admin (demo mode)", () => {
  test("renders the overview with live seed counts and a link to every section", async ({ page }) => {
    await open(page, "/admin");
    await expectAdminChrome(page, "Admin");
    await expect(page.getByRole("heading", { level: 1, name: "Admin" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Admin" });
    for (const name of ["Overview", "Employers", "Claims", "Memberships", "Featured", "News", "Quiz stats", "School codes", "Inquiries", "Public careers review"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: /Employers.*\d+ listings, \d+ published, 1 member/ })).toHaveAttribute("href", "/admin/employers");
    await expect(main.getByRole("link", { name: /Claims.*No claims waiting/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /Featured.*1 active placement/ })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe("/admin/employers (demo mode)", () => {
  test("lists the seed employers with the outreach columns", async ({ page }) => {
    await open(page, "/admin/employers");
    await expectAdminChrome(page, "Admin: employers");
    await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Employers" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("status").filter({ hasText: /^\d+ employers$/ })).toBeVisible();
    const table = page.getByRole("table", { name: "Employer list" });
    for (const name of ["Employer", "Status", "Published", "Outreach", "Priority", "Contact", "Last contacted", "Next follow-up", "Hiring for"]) {
      await expect(table.getByRole("columnheader", { name, exact: true })).toBeVisible();
    }
    // The wide table scrolls inside its own region; the page never scrolls sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await expectNoAxeViolations(page);

    // The list shows 50 rows a page, so find the rows this test names by searching.
    await open(page, "/admin/employers?q=curri");
    const curri = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Curri/ }) });
    await expect(curri.getByText("Member", { exact: true })).toBeVisible();
    await open(page, "/admin/employers?q=haas");
    await expect(table.getByRole("rowheader", { name: /Haas Automation/ })).toBeVisible();
  });

  test("filters round-trip through the URL: apply, reload, Back", async ({ page }) => {
    await open(page, "/admin/employers");
    const filters = page.getByRole("search", { name: "Filter employers" });
    await filters.getByRole("textbox", { name: "Search name, slug or city" }).fill("oxnard");
    await filters.getByRole("combobox", { name: "Status" }).selectOption("basic");
    await filters.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL(/\/admin\/employers\?q=oxnard&status=basic&outreach=$/);
    await expect(page.getByRole("status").filter({ hasText: 'matching "oxnard", with status basic' })).toBeVisible();
    const table = page.getByRole("table", { name: "Employer list" });
    await expect(table.getByRole("rowheader", { name: /Haas Automation/ })).toBeVisible();
    await expect(table.getByRole("rowheader", { name: /Curri/ })).toHaveCount(0);

    await page.reload();
    await hydrated(page);
    await expect(filters.getByRole("textbox", { name: "Search name, slug or city" })).toHaveValue("oxnard");
    await expect(filters.getByRole("combobox", { name: "Status" })).toHaveValue("basic");
    await expect(page.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", "/admin/employers/export?q=oxnard&status=basic");

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/employers$/);
    await expect(filters.getByRole("textbox", { name: "Search name, slug or city" })).toHaveValue("");

    await open(page, "/admin/employers?outreach=declined");
    await expect(page.getByRole("status").filter({ hasText: "No employers with outreach declined" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Show every employer" })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("the inline editor opens from the table, and a save shows the demo message", async ({ page }) => {
    await open(page, "/admin/employers?q=haas");
    await page.getByRole("link", { name: "Edit Haas Automation" }).click();
    await expect(page).toHaveURL(/\/admin\/employers\?q=haas&edit=haas-automation#edit-panel$/);
    await hydrated(page, "Edit Haas Automation");
    const panel = page.getByRole("region", { name: "Edit Haas Automation" });
    await expect(panel.getByRole("heading", { level: 2, name: "Edit Haas Automation" })).toBeVisible();
    await expect(panel.getByRole("combobox", { name: "Outreach status" })).toHaveValue("not_contacted");
    await expect(panel.getByRole("checkbox", { name: "Published in the directory" })).toBeChecked();
    await expect(panel.getByText(/career types? chosen\./)).toBeVisible();

    await panel.getByRole("combobox", { name: "Outreach status" }).selectOption("contacted");
    await panel.getByLabel("Next follow-up").fill("2026-11-05");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(panel.getByRole("alert")).toHaveText(DEMO, ACTION);
    // Nothing was saved, and the form kept what was typed.
    await expect(panel.getByRole("combobox", { name: "Outreach status" })).toHaveValue("contacted");
    await expectNoAxeViolations(page);

    await panel.getByRole("link", { name: "Close editor" }).click();
    await expect(page).toHaveURL(/\/admin\/employers\?q=haas$/);
    await expect(page.getByRole("region", { name: "Edit Haas Automation" })).toHaveCount(0);
  });

  test("Export CSV downloads the filtered view with the header row, a BOM and a dated name", async ({ page, request }, testInfo) => {
    const response = await request.get("/admin/employers/export?status=member");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("text/csv; charset=utf-8");
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(response.headers()["content-disposition"]).toMatch(/^attachment; filename="vccareer-employers-\d{4}-\d{2}-\d{2}\.csv"$/);
    const body = await response.body();
    expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = body.subarray(3).toString("utf8").split("\r\n");
    expect(lines[0]).toBe(EXPORT_HEADER);
    expect(lines.filter(Boolean)).toHaveLength(2);
    expect(lines[1]).toMatch(/^curri,Curri,/);

    test.skip(testInfo.project.name === "mobile", "the download event is checked on desktop");
    await open(page, "/admin/employers?status=basic");
    const [download] = await Promise.all([page.waitForEvent("download", NAV), page.getByRole("link", { name: "Export CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^vccareer-employers-\d{4}-\d{2}-\d{2}\.csv$/);
    const file = readFileSync((await download.path())!, "utf8");
    expect(file.replace(/^﻿/, "").split("\r\n")[0]).toBe(EXPORT_HEADER);
    expect(file).not.toMatch(/\r\ncurri,/);
  });

  test("the import previews an upload against the seed files, and Apply shows the demo message", async ({ page }) => {
    await open(page, "/admin/employers/import", "Upload a CSV to preview");
    await expectAdminChrome(page, "Admin: import employers");
    const sweep = readFileSync(path.join(process.cwd(), "data", "employers-sweep.csv"), "utf8").trimEnd();
    const newRow = "example-new-co,Example New Co,https://example.com,,manufacturing,private,1-49,Oxnard,Oxnard,A fictional test employer.,Test fixture,https://example.com/source,2,,,,,,,";
    await page.getByLabel("Employers CSV").setInputFiles({ name: "sweep.csv", mimeType: "text/csv", buffer: Buffer.from(`${sweep}\n${newRow}\n`) });
    await page.getByRole("button", { name: "Preview import" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Nothing is saved until you apply it." })).toBeVisible(ACTION);
    const preview = page.getByRole("region", { name: "Preview of sweep.csv" });
    await expect(preview.getByText("1 new employers")).toBeVisible();
    await expect(preview.getByText("0 employers updated")).toBeVisible();
    await expect(preview.getByText(/1 left alone/)).toBeVisible();
    await expect(preview.getByRole("table", { name: "New employers (1)" }).getByRole("rowheader", { name: /Example New Co/ })).toBeVisible();
    await expect(preview.getByRole("table", { name: "Left alone (1)" }).getByRole("rowheader", { name: /Curri/ })).toBeVisible();
    await expectNoAxeViolations(page);

    await hydrated(page, "Apply the import");
    await preview.getByRole("button", { name: "Apply import" }).click();
    await expect(preview.getByRole("alert")).toHaveText(DEMO, ACTION);
  });
});

test.describe("/admin/claims, /admin/memberships and /admin/featured (demo mode)", () => {
  test("claims: the queue is empty in demo mode", async ({ page }) => {
    await open(page, "/admin/claims");
    await expectAdminChrome(page, "Admin: claims");
    await expect(page.getByRole("heading", { level: 1, name: "Claims" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "No claims are waiting." })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test("memberships: the seeded membership, admin-made, and the status filter round-trips", async ({ page }) => {
    await open(page, "/admin/memberships");
    await expectAdminChrome(page, "Admin: memberships");
    const table = page.getByRole("table", { name: "Membership list" });
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Curri" }) });
    await expect(row.getByText("Weekly")).toBeVisible();
    await expect(row.getByText("Active")).toBeVisible();
    await expect(row.getByText("Admin-made, no Stripe customer. Gets no renewal reminders.")).toBeVisible();
    await expect(row.getByRole("link", { name: "Curri" })).toHaveAttribute("href", "/admin/employers?q=curri&edit=curri#edit-panel");
    await expectNoAxeViolations(page);

    await page.getByRole("combobox", { name: "Status" }).selectOption("lapsed");
    await page.getByRole("button", { name: "Apply filter" }).click();
    await expect(page).toHaveURL(/\/admin\/memberships\?status=lapsed$/);
    await expect(page.getByRole("status").filter({ hasText: "No memberships with status lapsed." })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue("lapsed");
  });

  test("featured: the founding partner row is admin-made, and pause, weight and add show the demo message", async ({ page }) => {
    await open(page, "/admin/featured", "Pause Curri's placement");
    await expectAdminChrome(page, "Admin: featured placements");
    const table = page.getByRole("table", { name: "Placement list" });
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Curri" }) });
    await expect(row.getByText("Founding partner")).toBeVisible();
    await expect(row.getByText("Admin-made", { exact: true })).toBeVisible();
    await expect(row.getByText("Active")).toBeVisible();
    await expectNoAxeViolations(page);

    const pause = page.getByRole("form", { name: "Pause Curri's placement" });
    await pause.getByRole("button", { name: "Pause" }).click();
    await expect(pause.getByRole("alert")).toHaveText(DEMO, ACTION);

    const weight = page.getByRole("form", { name: "Change Curri's weight" });
    await weight.getByRole("spinbutton", { name: "Weight" }).fill("3");
    await weight.getByRole("button", { name: "Save weight" }).click();
    await expect(weight.getByRole("alert")).toHaveText(DEMO, ACTION);
    await expect(weight.getByRole("spinbutton", { name: "Weight" })).toHaveValue("3");

    const add = page.getByRole("form", { name: "Add a placement" });
    await add.getByRole("combobox", { name: /Employer/ }).selectOption({ label: "Curri" });
    await add.getByRole("button", { name: "Add placement" }).click();
    await expect(add.getByRole("alert")).toHaveText(DEMO, ACTION);
    await expectNoAxeViolations(page);
  });

  test("featured: finding a member narrows the add form", async ({ page }) => {
    await open(page, "/admin/featured?find=zzz");
    await expect(page.getByText('No member matches "zzz".')).toBeVisible();
    await page.getByRole("textbox", { name: "Find a member" }).fill("cur");
    await page.getByRole("button", { name: "Find", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/featured\?find=cur$/);
    await expect(page.getByRole("combobox", { name: /Employer/ }).getByRole("option", { name: "Curri" })).toHaveCount(1);
  });
});
