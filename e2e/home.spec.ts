import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * Home and the 404 page (SPEC 14 Phase 6; brand patterns.md "Home"), in seed mode. The expected
 * counts are read here from the same files lib/data reads (data/career-types, data/public), and the
 * employer count from the directory's own count line, so the home tiles are checked against the data,
 * not against numbers typed into this file.
 */

const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

const DATA = path.join(process.cwd(), "data");

/**
 * Seed mode has no news posts, so Latest news is left out (audit Q14/G9) and the tones re-count:
 * Schools is surface. components/home/home.test.tsx covers the order with news.
 */
const BANDS = [
  { id: "home-hero", tone: "surface" },
  { id: "how-it-works", tone: "warm" },
  { id: "employers", tone: "surface" },
  { id: "city-and-county", tone: "warm" },
  { id: "schools", tone: "surface" },
  { id: "join-cta", tone: "ink" },
];

/** Published career types in the seed files (lib/data getSiteCounts().careerTypes). */
function seedCareerTypeCount(): number {
  const dir = path.join(DATA, "career-types");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { published?: boolean })
    .filter((ct) => ct.published === true).length;
}

/** City and County classes with a current pay rate: counts.with_pay over every agency in data/public. */
function seedGovWithPay(): { total: number; agencies: number } {
  const dir = path.join(DATA, "public");
  let total = 0;
  let agencies = 0;
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name, "classes.json");
    if (!existsSync(file)) continue;
    const classes = JSON.parse(readFileSync(file, "utf8")) as { counts: { with_pay: number } };
    total += classes.counts.with_pay;
    agencies += 1;
  }
  return { total, agencies };
}

/**
 * Opens a page and waits until React has hydrated the header. "load", not "networkidle": prefetches
 * of pages other builds are still writing can keep the network busy without affecting this page.
 */
async function open(page: Page, url: string) {
  let response;
  try {
    response = await page.goto(url, { waitUntil: "load" });
  } catch (error) {
    // Under next dev, another workstream's edit can make the previous page's HMR client reload itself
    // just as this goto starts, which aborts it. Retry that once; any other failure is real.
    if (!String(error).includes("net::ERR_ABORTED")) throw error;
    response = await page.goto(url, { waitUntil: "load" });
  }
  await page.waitForFunction(
    () => {
      const link = document.querySelector("header a");
      return !!link && Object.keys(link).some((k) => k.startsWith("__reactFiber"));
    },
    undefined,
    { timeout: 30_000 },
  );
  return response;
}

async function expectAxeClean(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("home", () => {
  test("renders every band in order, alternating surface and surface-warm, with one ink band last", async ({ page }) => {
    await open(page, "/");
    const bands = await page.locator("main > section").evaluateAll((els) =>
      els.map((el) => ({ id: el.id, tone: el.getAttribute("data-tone") })),
    );
    expect(bands).toEqual(BANDS);

    await expect(page.locator("#home-hero h1")).toHaveText("Find the job you want. Right here.");
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);
    await expect(page.locator("#home-hero h1 .vcc-highlight")).toHaveText("Right here.");
    // No employer is named in the hero (Luke, 2026-11-07).
    await expect(page.locator("#home-hero")).not.toContainText(/founding partner|curri/i);

    await expect(page.locator("#home-hero")).toContainText(
      "A free 6-minute career quiz for Ventura County students. See which jobs fit you, what they pay here and who hires for them, from Oxnard to Simi Valley. No account, no email.",
    );

    await expect(page.locator("#how-it-works .vcc-step")).toHaveCount(3);
    await expect(page.locator("#how-it-works .vcc-step--current")).toHaveCount(0);
    // A second way into the quiz after the hero (audit Q5): primary, so the hero keeps the one accent.
    const howQuiz = page.locator("#how-it-works").getByRole("link", { name: "Take the quiz", exact: true });
    await expect(howQuiz).toHaveAttribute("href", "/quiz");
    await expect(howQuiz).toHaveClass(/\bvcc-btn--primary\b/);

    const employers = page.getByTestId("home-employers").locator(":scope > li");
    await expect(employers).toHaveCount(6);
    await expect(page.locator("#employers")).not.toContainText("Featured employer");
    await expect(page.locator("#employers").getByRole("link", { name: "See the whole directory" })).toHaveAttribute("href", "/directory");

    await expect(page.getByTestId("starter-series").locator(":scope > li")).toHaveCount(6);
    await expect(page.getByTestId("starter-pay-caption")).toBeVisible();
    await expect(page.locator("#city-and-county").getByRole("link", { name: "See City and County careers" })).toHaveAttribute(
      "href",
      "/directory/government",
    );

    // Seed mode has no news posts, so there is no empty news band.
    await expect(page.locator("#latest-news")).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("No news yet");

    await expect(page.locator("#schools .vcc-callout--brand")).toBeVisible();
    await expect(page.locator("#schools").getByRole("link", { name: "Read the plan for schools" })).toHaveAttribute(
      "href",
      "/about/schools",
    );

    const cta = page.locator("#join-cta");
    await expect(cta.getByRole("heading", { level: 2, name: "Hire local. Get listed." })).toBeVisible();
    await expect(cta.getByRole("link", { name: "Join", exact: true })).toHaveAttribute("href", "/join");
    await expect(cta.getByRole("link", { name: "See membership" })).toHaveAttribute("href", /^\/join/);
    await expectNoHorizontalScroll(page);
  });

  test("members come first, and every employer card links to its profile", async ({ page }) => {
    await open(page, "/");
    const cards = page.getByTestId("home-employers").locator(":scope > li > a");
    const n = await cards.count();
    let seenBasic = false;
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      const href = (await card.getAttribute("href")) ?? "";
      expect(href).toMatch(/^\/directory\/[a-z0-9-]+$/);
      await expect(card).toContainText("View profile");
      await expect(card).not.toContainText("Claim this listing");
      const isMember = (await card.getByText("Member", { exact: true }).count()) > 0;
      if (isMember) {
        expect(seenBasic, "a member after a basic listing").toBe(false);
      } else {
        seenBasic = true;
        await expect(card.getByText("Basic listing", { exact: true })).toBeVisible();
        await expect(card).not.toContainText("Basic listing.");
      }
    }
    expect(seenBasic, "the home band shows basic listings too").toBe(true);
    await expect(page.getByTestId("home-employers").locator('a[href^="/join"]')).toHaveCount(0);
  });

  test("stat tiles show the live counts from the data", async ({ page }) => {
    await open(page, "/directory");
    const placeholder = await page.getByRole("searchbox", { name: "Search employers" }).getAttribute("placeholder");
    const listed = Number(placeholder?.match(/\d[\d,]*/)?.[0].replace(/,/g, ""));
    expect(listed).toBeGreaterThan(0);
    const careerTypes = seedCareerTypeCount();
    const gov = seedGovWithPay();
    expect(gov.total).toBeGreaterThan(0);

    await open(page, "/");
    const stats = page.getByTestId("home-stats");
    const tiles = stats.locator("[data-stat]");
    await expect(tiles).toHaveCount(3);
    const read = async (id: string) => {
      const tile = stats.locator(`[data-stat="${id}"]`);
      const text = (await tile.locator("dd").first().textContent()) ?? "";
      return { count: Number(await tile.getAttribute("data-count")), shown: Number(text.replace(/,/g, "")), tile };
    };

    const employers = await read("employers");
    expect(employers.count).toBe(listed);
    expect(employers.shown).toBe(listed);
    await expect(employers.tile).toContainText("Employers listed");

    const types = await read("career-types");
    expect(types.shown).toBe(careerTypes);
    await expect(types.tile).toContainText("Career types in the quiz");

    const jobs = await read("gov-jobs");
    expect(jobs.shown).toBe(gov.total);
    await expect(jobs.tile).toContainText("City and County jobs with pay");
    await expect(jobs.tile).toContainText(`From the pay schedules of ${gov.agencies} agencies`);
    await expect(jobs.tile.locator("dd").first()).toHaveText(gov.total.toLocaleString("en-US"));

    // The quiz count is null in seed mode, so its tile is left out rather than shown as 0; no tile
    // ever reads 0 (audit Q4/G7).
    await expect(stats.locator('[data-stat="quizzes"]')).toHaveCount(0);
    await expect(stats).not.toContainText("Quizzes taken");
    await expect(stats.locator('[data-count="0"]')).toHaveCount(0);
    await expect(stats).toContainText(/Live counts as of [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
  });

  test("has exactly one accent Button outside the closing CTA strip, and the header hides its own", async ({ page }) => {
    await open(page, "/");
    const accents = await page.locator("main .vcc-btn--accent").evaluateAll((els) =>
      els.map((el) => ({ text: el.textContent?.trim(), inCta: el.closest("#join-cta") !== null })),
    );
    const outside = accents.filter((a) => !a.inCta);
    expect(outside).toEqual([{ text: "Take the quiz", inCta: false }]);
    expect(accents.filter((a) => a.inCta).map((a) => a.text)).toEqual(["Join"]);
    await expect(page.getByRole("banner").locator(".vcc-btn--accent")).toHaveCount(0);
  });

  test("has unique metadata and the site's Organization JSON-LD", async ({ page }) => {
    await open(page, "/");
    await expect(page).toHaveTitle("Careers in Ventura County: quiz and local employers | VC Careers");
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description).toContain("careers in Ventura County");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/?$/);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    const org = jsonLd.map((t) => JSON.parse(t) as Record<string, unknown>).find((d) => d["@type"] === "Organization");
    expect(org).toMatchObject({ "@context": "https://schema.org", name: "VC Careers", slogan: "Start Local. Stay Local." });
  });

  test("has no axe violations", async ({ page }) => {
    await open(page, "/");
    await expectAxeClean(page);
  });
});

test.describe("404", () => {
  test("an unknown URL returns 404 with the not-found page", async ({ page }) => {
    const response = await open(page, "/no-such-page-here");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page is not here. Start again below.");
    // The highlight is on the promise, not on "not here" (audit Q23).
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);
    await expect(page.locator("h1 .vcc-highlight")).toHaveText("Start again below.");
    const nav = page.getByRole("navigation", { name: "Try one of these" });
    await expect(nav.getByRole("link", { name: "Take the quiz" })).toHaveAttribute("href", "/quiz");
    await expect(nav.getByRole("link", { name: "Browse the directory" })).toHaveAttribute("href", "/directory");
    await expect(nav.getByRole("link", { name: "See City and County careers" })).toHaveAttribute("href", "/directory/government");
    await expect(nav.locator('a[href="/news"]')).toHaveCount(0);
    await expect(page).toHaveTitle("Page not found | VC Careers");
    const robots = await page.locator('meta[name="robots"]').evaluateAll((els) => els.map((el) => el.getAttribute("content")));
    expect(robots.length).toBeGreaterThan(0);
    expect(robots.every((r) => r?.includes("noindex"))).toBe(true);
    // The page body has no accent Button; the header keeps its own accent "Take the quiz".
    await expect(page.locator("main .vcc-btn--accent")).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  });

  test("a nested unknown URL is a 404 too", async ({ request }) => {
    expect((await request.get("/no-such-section/deeper/page")).status()).toBe(404);
  });

  test("has no axe violations", async ({ page }) => {
    await open(page, "/no-such-page-here");
    await expectAxeClean(page);
  });
});
