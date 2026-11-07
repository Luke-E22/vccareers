import { readFileSync } from "node:fs";
import path from "node:path";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * The About pages (SPEC 6, 9.2, 12; Phase 6). Runs in seed mode: no Supabase, so the school
 * inquiry validates and says that this preview stored and sent nothing, and /about/featured
 * lists the seeded active placement (Curri, data/featured.json).
 */

const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

const PAGES = [
  { path: "/about", title: "About | VC Careers", h1: "Choose a career on purpose, and build it here." },
  { path: "/about/schools", title: "For Ventura County schools | VC Careers", h1: "One free career quiz for every campus in the county." },
  { path: "/about/featured", title: "How featured results work | VC Careers", h1: "How featured results work" },
  { path: "/about/data", title: "Data and sources | VC Careers", h1: "Where our numbers come from" },
] as const;

async function open(page: Page, url: string) {
  try {
    await page.goto(url, { waitUntil: "load" });
  } catch (error) {
    // Under next dev another workstream's edit can make the HMR client reload and abort a goto; retry once.
    if (!String(error).includes("net::ERR_ABORTED")) throw error;
    await page.goto(url, { waitUntil: "load" });
  }
}

/** Waits until React has hydrated the school inquiry toggle, so a click runs its handler. */
async function waitForInquiryHydration(page: Page) {
  await page.waitForFunction(
    () => {
      const button = document.querySelector("button[aria-controls]");
      return !!button && Object.keys(button).some((k) => k.startsWith("__reactProps"));
    },
    undefined,
    { timeout: 30_000 },
  );
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

const sourcesDir = path.join(process.cwd(), "data", "sources");
const extract = (file: string) => JSON.parse(readFileSync(path.join(sourcesDir, file), "utf8")) as { release: string };

test.describe("About pages", () => {
  for (const p of PAGES) {
    test(`${p.path} renders its h1, a unique title and description, and no axe violations`, async ({ page }) => {
      await open(page, p.path);
      await expect(page).toHaveTitle(p.title);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
      await expect(page.locator(".vcc-highlight")).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${p.path}$`));
      const description = await page.locator('meta[name="description"]').getAttribute("content");
      expect(description?.length ?? 0).toBeGreaterThan(50);
      await expectNoAxeViolations(page);
    });
  }

  test("every About page has its own title and description", async ({ page }) => {
    const seen = { titles: new Set<string>(), descriptions: new Set<string>() };
    for (const p of PAGES) {
      await open(page, p.path);
      seen.titles.add(await page.title());
      seen.descriptions.add((await page.locator('meta[name="description"]').getAttribute("content")) ?? "");
    }
    expect(seen.titles.size).toBe(PAGES.length);
    expect(seen.descriptions.size).toBe(PAGES.length);
  });
});

test.describe("/about", () => {
  test("has the founding partner line, both how-it-works columns and the contact link", async ({ page }) => {
    await open(page, "/about");
    await expect(page.getByRole("main").getByRole("link", { name: "Curri", exact: true })).toHaveAttribute("href", "/directory/curri");
    // "Founding partner" explains itself (audit A3), in the hero and in the footer.
    await expect(page.getByRole("main").getByRole("link", { name: "Founding partner", exact: true })).toHaveAttribute(
      "href",
      "/about/featured#founding-partner",
    );
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Founding partner", exact: true })).toHaveAttribute(
      "href",
      "/about/featured#founding-partner",
    );
    await expect(page.getByRole("list", { name: "How it works for students" }).getByRole("listitem")).toHaveCount(3);
    await expect(page.getByRole("list", { name: "How it works for employers" }).getByRole("listitem")).toHaveCount(3);
    await expect(page.getByRole("main").getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/contact");
    await expect(page.getByRole("main").getByRole("link", { name: /How featured results work/ })).toHaveAttribute("href", "/about/featured");
    await expect(page.getByRole("main").getByRole("link", { name: /Data and sources/ })).toHaveAttribute("href", "/about/data");
  });
});

test.describe("/about: employer listing copy (audit A12)", () => {
  test("says how many employers are listed so far, from the live count, not 'every employer'", async ({ page }) => {
    await open(page, "/directory");
    const placeholder = await page.getByRole("searchbox", { name: "Search employers" }).getAttribute("placeholder");
    const listed = Number(placeholder!.match(/\d+/)![0]);
    expect(listed).toBeGreaterThan(0);
    await open(page, "/about");
    const employers = page.getByRole("list", { name: "How it works for employers" });
    await expect(employers).toContainText(
      `We are listing employers across the county from public sources, ${listed} so far, and adding more.`,
    );
    await expect(page.getByRole("main")).not.toContainText(/every employer/i);
  });
});

test.describe("/about/featured", () => {
  test("lists Curri, the seeded active placement, with the exact Featured employer label", async ({ page }) => {
    await open(page, "/about/featured");
    const list = page.getByRole("list", { name: "Featured employers right now" });
    const curri = list.getByRole("listitem").filter({ hasText: "Curri" });
    await expect(curri).toHaveCount(1);
    await expect(curri.getByText("Featured employer", { exact: true })).toBeVisible();
    await expect(curri.getByRole("link", { name: "Curri", exact: true })).toHaveAttribute("href", "/directory/curri");
    await expect(curri).toContainText("Founding partner");
    await expect(curri).toContainText("Can appear for these career types:");
    // The rules explain the fit gate in plain words.
    await expect(page.getByTestId("featured-rules")).toContainText("top five career types");
  });

  test("explains the founding partner at #founding-partner, and Who can buy it points there (audit A3)", async ({ page }) => {
    await open(page, "/about/featured#founding-partner");
    const section = page.locator("#founding-partner");
    await expect(section.getByRole("heading", { level: 2, name: "Our founding partner" })).toBeVisible();
    await expect(section).toContainText(
      "Curri is our founding partner and the first featured employer. Its featured card follows the same rules as every featured employer: it is labeled Featured employer, it appears only when Curri hires for one of your top five career types, and a results page never shows more than one featured employer.",
    );
    await expect(section.getByRole("link", { name: "Curri", exact: true })).toHaveAttribute("href", "/directory/curri");
    // Nothing about payment or support until Luke confirms it.
    await expect(section).not.toContainText(/\b(pay|pays|paid|billed|sponsor)/i);
    const buy = page.getByTestId("featured-rules").locator("dd").first();
    await expect(buy).toContainText("Curri's placement as our founding partner is explained below, under Our founding partner.");
    await expect(buy.getByRole("link", { name: "Our founding partner" })).toHaveAttribute("href", "#founding-partner");
  });
});

test.describe("/about/schools", () => {
  test("names the County bodies with links to their own sites, and says the proposal is being written", async ({ page }) => {
    await open(page, "/about/schools");
    const bodies = page.getByTestId("county-bodies");
    await expect(bodies.getByRole("link", { name: "County of Ventura Board of Supervisors" })).toHaveAttribute(
      "href",
      "https://venturacounty.gov/board-of-supervisors/",
    );
    await expect(bodies.getByRole("link", { name: "Ventura County Office of Education (VCOE)" })).toHaveAttribute("href", "https://www.vcoe.org/");
    await expect(bodies.getByRole("link", { name: "Workforce Development Board of Ventura County (WDBVC)" })).toHaveAttribute(
      "href",
      "https://workforce.venturacounty.gov/",
    );
    // public/county-proposal.pdf does not exist yet.
    await expect(page.getByText("The County proposal is being written.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Read the County proposal/ })).toHaveCount(0);
    await expect(page.getByText(/planned, not built yet/i).first()).toBeVisible();
  });

  test("the inquiry form opens, shows field errors, then success", async ({ page }) => {
    await open(page, "/about/schools");
    await waitForInquiryHydration(page);
    const toggle = page.getByRole("button", { name: "Bring VC Careers to your school" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const form = page.getByRole("form", { name: "Tell us about your school" });
    await expect(form).toBeVisible();
    await expect(page.getByLabel(/Your name/)).toBeFocused();
    await expectNoAxeViolations(page);

    // Nothing filled in: every required field says what to do.
    await form.getByRole("button", { name: "Send message" }).click();
    const email = page.getByLabel(/Email/);
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await expect(page.getByLabel(/Your name/)).toBeFocused();
    await expectNoAxeViolations(page);

    await page.getByLabel(/Your name/).fill("Pat Lee");
    await page.getByLabel(/School or organization/).fill("Oxnard High School");
    await page.getByLabel(/Your role/).fill("Counselor");
    await email.fill("pat@example.org");
    await page.getByLabel(/Message/).fill("We would like to try VC Careers with our juniors this spring.");
    await form.getByRole("button", { name: "Send message" }).click();

    const success = page.getByRole("status").filter({ hasText: "Message checked" });
    await expect(success).toBeVisible();
    await expect(success).toContainText("This preview does not store messages, so nothing was sent.");
    await expect(success).toBeFocused();
    await expect(page.getByRole("form", { name: "Tell us about your school" })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

test.describe("/about/schools without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows the inquiry form instead of the toggle, and the form posts", async ({ page }) => {
    await page.goto("/about/schools");
    await expect(page.getByRole("button", { name: "Bring VC Careers to your school" })).toBeHidden();
    const form = page.getByRole("form", { name: "Tell us about your school" });
    await expect(form).toBeVisible();
    await page.getByLabel(/Your name/).fill("Pat Lee");
    await page.getByLabel(/School or organization/).fill("Oxnard High School");
    await page.getByLabel(/Email/).fill("pat@example.org");
    await page.getByLabel(/Message/).fill("We would like to try VC Careers with our juniors this spring.");
    await form.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Message checked" })).toBeVisible();
  });
});

test.describe("/about/data", () => {
  test("shows each dataset's release from data/sources, the O*NET credit and every agency", async ({ page }) => {
    await open(page, "/about/data");
    await expect(page.getByTestId("source-oews")).toContainText(extract("edd-oews.json").release);
    await expect(page.getByTestId("source-projections")).toContainText(extract("edd-projections.json").release);
    await expect(page.getByTestId("source-onet")).toContainText(extract("onet.json").release);
    await expect(page.getByTestId("onet-attribution")).toContainText("Used under the CC BY 4.0 license.");
    await expect(page.getByTestId("projection-rules")).toContainText("at least 50 openings a year");
    await expect(page.getByTestId("education-mapping").getByRole("row")).toHaveCount(9);
    const agencies = page.getByTestId("agency-pay-sources").getByRole("listitem");
    await expect(agencies.filter({ hasText: "County of Ventura" }).first()).toBeVisible();
    expect(await agencies.count()).toBeGreaterThanOrEqual(6);
    await expect(page.getByRole("link", { name: "Ask for a correction" })).toHaveAttribute("href", "/contact?topic=listing");
  });
});
