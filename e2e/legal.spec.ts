import { expect as baseExpect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * /contact and the legal pages (SPEC 14 Phase 6). Runs in seed mode: the contact form validates and
 * answers, but stores and sends nothing.
 */

// next dev compiles each route on first request, so give navigations and content checks room.
const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const NAV = { timeout: 30_000 };

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
}

async function open(page: Page, url: string) {
  try {
    await page.goto(url, { waitUntil: "load", ...NAV });
  } catch (error) {
    // Another workstream's edit can make next dev's HMR client reload the page as this goto starts.
    if (!String(error).includes("net::ERR_ABORTED")) throw error;
    await page.goto(url, { waitUntil: "load", ...NAV });
  }
}

/** Waits until React has hydrated the contact form, so a submit takes the client path. */
async function waitForContactForm(page: Page) {
  await page.waitForFunction(
    () => {
      const form = document.querySelector('form[aria-labelledby="contact-form-title"]');
      return !!form && Object.keys(form).some((k) => k.startsWith("__reactProps"));
    },
    undefined,
    NAV,
  );
}

/** A fresh client address per test, so the form's per-IP rate limit never carries across runs. */
async function freshClient(page: Page) {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
}

async function expectIndexableWithCanonical(page: Page, path: string) {
  const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(canonical).toMatch(new RegExp(`${path.replace(/\//g, "\\/")}$`));
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
}

test.describe("/contact", () => {
  test("has its heading, unique metadata and no axe violations", async ({ page }) => {
    await open(page, "/contact");
    await expect(page).toHaveTitle("Contact us | VC Careers");
    await expect(page.getByRole("heading", { level: 1, name: "Contact us. We reply by email." })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Send us a message" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Other ways to reach us" })).toBeVisible();
    await expectIndexableWithCanonical(page, "/contact");
    await waitForContactForm(page);
    await expectNoAxeViolations(page);
  });

  test("validates: the summary takes focus, links to each field, and the fields show their errors", async ({ page }) => {
    await freshClient(page);
    await open(page, "/contact");
    await waitForContactForm(page);
    await page.getByLabel(/Email/).fill("pat@");
    await page.getByRole("button", { name: "Send message" }).click();

    const summary = page.getByRole("alert").filter({ hasText: "send again" });
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Fix 4 things and send again:");
    await expect(summary).toBeFocused();
    await expect(summary.getByRole("link")).toHaveText([
      "Enter your name.",
      "Enter an email address like name@example.com.",
      "Choose what your message is about.",
      "Write your message.",
    ]);

    const name = page.getByLabel(/Your name/);
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription(/Enter your name\./);
    // What was typed stays.
    await expect(page.getByLabel(/Email/)).toHaveValue("pat@");

    await summary.getByRole("link", { name: "Write your message." }).click();
    await expect(page.getByLabel(/Message/)).toBeFocused();
    await expectNoAxeViolations(page);
  });

  test("succeeds: the success Callout replaces the form", async ({ page }) => {
    await freshClient(page);
    await open(page, "/contact");
    await waitForContactForm(page);
    await page.getByLabel(/Your name/).fill("Pat Lee");
    await page.getByLabel(/Email/).fill("pat@example.com");
    await page.getByLabel(/What is this about/).selectOption("listing");
    await expect(page.getByText(/Name the employer or the page/)).toBeVisible();
    await page.getByLabel(/School, company or agency/).fill("Port of Hueneme");
    await page.getByLabel(/Message/).fill("Our careers link changed.");
    await page.getByRole("button", { name: "Send message" }).click();

    const success = page.getByRole("status").filter({ has: page.getByRole("heading", { name: "Message checked" }) });
    await expect(success).toBeVisible();
    await expect(success).toContainText("This preview does not store messages, so nothing was sent.");
    await expect(success).toBeFocused();
    await expect(page.getByRole("button", { name: "Send message" })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test("?topic=privacy preselects a privacy request and asks what to do", async ({ page }) => {
    await freshClient(page);
    await open(page, "/contact?topic=privacy");
    await waitForContactForm(page);
    await expect(page.getByLabel(/What is this about/)).toHaveValue("privacy");
    const group = page.getByRole("group", { name: /What do you want us to do/ });
    await expect(group.getByRole("radio")).toHaveCount(4);

    await page.getByLabel(/Your name/).fill("Pat Lee");
    await page.getByLabel(/Email/).fill("pat@example.com");
    await page.getByLabel(/Message/).fill("Please delete my saved results.");
    await page.getByRole("button", { name: "Send message" }).click();
    const summary = page.getByRole("alert").filter({ hasText: "send again" });
    await expect(summary).toContainText("Choose what you want us to do with your information.");
    await expect(group).toHaveAttribute("aria-invalid", "true");

    await group.getByRole("radio", { name: "Delete what you have about me" }).check();
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("heading", { name: "Message checked" })).toBeVisible();
  });
});

test.describe("/contact without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("posts through the Server Action and shows the result", async ({ page }) => {
    await freshClient(page);
    await open(page, "/contact");
    await page.getByLabel(/Your name/).fill("Pat Lee");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "send again" })).toContainText("Fix 3 things");
    await expect(page.getByLabel(/Your name/)).toHaveValue("Pat Lee");

    await page.getByLabel(/Email/).fill("pat@example.com");
    await page.getByLabel(/What is this about/).selectOption("general");
    await page.getByLabel(/Message/).fill("Hello from a phone with scripts off.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("heading", { name: "Message checked" })).toBeVisible();
  });
});

const LEGAL_PAGES = [
  { path: "/privacy", title: "Privacy policy | VC Careers", h1: "Privacy, in plain words", first: "The short version" },
  { path: "/terms", title: "Terms of use | VC Careers", h1: "Terms of use, in plain words", first: "About these terms" },
  { path: "/employer-terms", title: "Employer terms | VC Careers", h1: "Employer terms, in plain words", first: "Who these terms cover" },
];

for (const legal of LEGAL_PAGES) {
  test.describe(legal.path, () => {
    test("renders its h1, Last updated, a table of contents with working anchors, and no axe violations", async ({ page }) => {
      await open(page, legal.path);
      await expect(page).toHaveTitle(legal.title);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(legal.h1);
      await expect(page.getByText(/^Last updated /)).toBeVisible();
      await expectIndexableWithCanonical(page, legal.path);

      const toc = page.getByRole("navigation", { name: "On this page" });
      const links = toc.getByRole("link");
      const count = await links.count();
      expect(count).toBeGreaterThanOrEqual(10);
      await expect(links.first()).toContainText(legal.first);

      // Every anchor names a section on the page, headed by the same words.
      const hrefs = await links.evaluateAll((els) => els.map((a) => a.getAttribute("href") ?? ""));
      for (const [i, href] of hrefs.entries()) {
        expect(href).toMatch(/^#[a-z0-9-]+$/);
        const section = page.locator(`section${href}`);
        await expect(section).toHaveCount(1);
        const label = (await links.nth(i).locator("span").last().textContent())?.trim() ?? "";
        await expect(section.getByRole("heading", { level: 2 })).toHaveText(label);
      }

      // Following an anchor scrolls its section into view and updates the URL.
      const last = hrefs[hrefs.length - 1]!;
      await links.last().click();
      await expect(page).toHaveURL(new RegExp(`${legal.path}${last}$`));
      await expect(page.locator(`section${last} h2`)).toBeInViewport();
      const middle = hrefs[Math.floor(hrefs.length / 2)]!;
      await toc.locator(`a[href="${middle}"]`).click();
      await expect(page.locator(`section${middle} h2`)).toBeInViewport();

      await expectNoAxeViolations(page);
    });
  });
}
