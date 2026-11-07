import { expect as baseExpect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * /directory (SPEC 14 Phase 4): URL-driven search and filters. Runs on seed data; the assertions
 * compare states with each other rather than naming employers, except for the Haas Automation
 * acceptance criterion, so they keep passing when Track B's sweep replaces the 20-row sample.
 */

// A client navigation renders on the server; under next dev with other work on the machine that can
// take several seconds, so give URL and content checks room.
const expect = baseExpect.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 90_000 });

/**
 * Opens a page and, when scripts run, waits until React has hydrated the directory controls.
 * "load", not "networkidle": link prefetches (for example a nav link to a page not built yet) can
 * keep the network busy without affecting the page, so hydration is the signal that matters.
 */
async function open(page: Page, url: string) {
  try {
    await page.goto(url, { waitUntil: "load" });
  } catch (error) {
    // Under next dev, another workstream's edit can make the previous page's HMR client reload itself
    // just as this goto starts, which aborts it. Retry that once; any other failure is real.
    if (!String(error).includes("net::ERR_ABORTED")) throw error;
    await page.goto(url, { waitUntil: "load" });
  }
  await waitForHydration(page);
}

async function waitForHydration(page: Page) {
  await page.waitForFunction(
    () => {
      const form = document.querySelector("form[role=search]");
      return !!form && Object.keys(form).some((k) => k.startsWith("__reactProps"));
    },
    undefined,
    { timeout: 30_000 },
  );
}

const EMPTY_STATE = "No employers match. Clear a filter or try a city name.";

const list = (page: Page) => page.locator("#directory-results-list");
const countLine = (page: Page) => page.locator("#directory-results-heading [role=status]");
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const filter = (page: Page, groupName: string, name: string) =>
  group(page, groupName).getByRole("button", { name, exact: true });

/** The results once nothing is loading: the employer names, in order. */
async function settledNames(page: Page): Promise<string[]> {
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  if ((await list(page).count()) === 0) return [];
  return list(page).locator("h3").allTextContents();
}

/** Marks the window so a test can tell a client navigation from a full page load. */
async function markWindow(page: Page) {
  await page.evaluate(() => ((window as unknown as { __directoryMark: boolean }).__directoryMark = true));
}
async function expectSameWindow(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __directoryMark?: boolean }).__directoryMark)).toBe(true);
}

async function expectAxeClean(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

/** Presses Tab until `target` has focus (keyboard only, no clicks or element.focus()). */
async function tabTo(page: Page, target: Locator, max = 120) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
}

test.describe("directory index", () => {
  test("filters round-trip through the URL: apply, reload, Back", async ({ page }) => {
    await open(page, "/directory");
    await markWindow(page);
    const all = await settledNames(page);
    expect(all.length).toBeGreaterThan(0);

    await filter(page, "Industry", "Transportation and logistics").click();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics$/);
    const industryOnly = await settledNames(page);

    await filter(page, "City", "Ventura").click();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics&city=ventura$/);
    const industryCity = await settledNames(page);

    await filter(page, "Show only", "Members only").click();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics&city=ventura&members=1$/);
    const applied = await settledNames(page);
    // No full reload happened along the way.
    await expectSameWindow(page);

    const expectApplied = async () => {
      await expect(filter(page, "Industry", "Transportation and logistics")).toHaveAttribute("aria-pressed", "true");
      await expect(filter(page, "Industry", "All")).toHaveAttribute("aria-pressed", "false");
      await expect(filter(page, "City", "Ventura")).toHaveAttribute("aria-pressed", "true");
      await expect(filter(page, "Show only", "Members only")).toHaveAttribute("aria-pressed", "true");
      // Seed mode has no opening posts, so Hiring now is left out (audit D10).
      await expect(filter(page, "Show only", "Hiring now")).toHaveCount(0);
      expect(await settledNames(page)).toEqual(applied);
    };
    await expectApplied();
    // Members only: every card is a member.
    const cards = list(page).locator("li");
    for (let i = 0; i < (await cards.count()); i++) {
      await expect(cards.nth(i).getByText("Member", { exact: true })).toBeVisible();
    }

    await page.reload({ waitUntil: "load" });
    await waitForHydration(page);
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics&city=ventura&members=1$/);
    await expectApplied();

    await page.goBack();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics&city=ventura$/);
    await expect(filter(page, "Show only", "Members only")).toHaveAttribute("aria-pressed", "false");
    await expect(filter(page, "City", "Ventura")).toHaveAttribute("aria-pressed", "true");
    expect(await settledNames(page)).toEqual(industryCity);

    await page.goBack();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics$/);
    await expect(filter(page, "City", "All")).toHaveAttribute("aria-pressed", "true");
    expect(await settledNames(page)).toEqual(industryOnly);

    await page.goForward();
    await expect(page).toHaveURL(/\/directory\?industry=transportation-logistics&city=ventura$/);
    expect(await settledNames(page)).toEqual(industryCity);
  });

  for (const term of ["oxnard", "haas"]) {
    test(`searching "${term}" finds Haas Automation`, async ({ page }) => {
      await open(page, "/directory");
      await markWindow(page);
      await page.getByRole("searchbox", { name: "Search employers" }).fill(term);
      await page.getByRole("searchbox", { name: "Search employers" }).press("Enter");
      await expect(page).toHaveURL(new RegExp(`/directory\\?q=${term}$`));
      await expect(list(page).getByRole("heading", { name: "Haas Automation", level: 3 })).toBeVisible();
      await expectSameWindow(page);
      await expect(page.getByRole("searchbox", { name: "Search employers" })).toHaveValue(term);
    });
  }

  test("the search box teaches and carries the live count", async ({ page }) => {
    await open(page, "/directory");
    const placeholder = await page.getByRole("searchbox", { name: "Search employers" }).getAttribute("placeholder");
    expect(placeholder).toMatch(/^Search \d+ employers? by name, city or role$/);
    const listed = Number(placeholder!.match(/\d+/)![0]);
    // Unfiltered, the count line covers every listed employer.
    await expect(countLine(page)).toHaveText(new RegExp(`^Showing (all ${listed}|\\d+ of ${listed}) employers?$`));
  });

  test("shows the empty state copy, and Clear search brings results back", async ({ page }) => {
    await open(page, "/directory");
    await page.getByRole("searchbox", { name: "Search employers" }).fill("zzqx no such employer");
    await page.getByRole("searchbox", { name: "Search employers" }).press("Enter");
    await expect(page.getByText(EMPTY_STATE, { exact: true })).toBeVisible();
    await expect(countLine(page)).toHaveText("0 employers match");
    await expect(list(page)).toHaveCount(0);

    await page.getByRole("link", { name: "Clear search" }).click();
    await expect(page).toHaveURL(/\/directory$/);
    expect((await settledNames(page)).length).toBeGreaterThan(0);
    await expect(page.locator("#directory-results-heading")).toBeFocused();
    await expect(page.getByRole("searchbox", { name: "Search employers" })).toHaveValue("");
  });

  test("filters work from the keyboard alone", async ({ page }) => {
    await open(page, "/directory");
    const search = page.getByRole("searchbox", { name: "Search employers" });
    await tabTo(page, search);
    await page.keyboard.type("oxnard");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/directory\?q=oxnard$/);

    const manufacturing = filter(page, "Industry", "Manufacturing");
    await tabTo(page, manufacturing);
    await page.keyboard.press("Space");
    await expect(page).toHaveURL(/\/directory\?q=oxnard&industry=manufacturing$/);
    await expect(manufacturing).toHaveAttribute("aria-pressed", "true");
    // Focus stays on the Tag the reader pressed.
    await expect(manufacturing).toBeFocused();
    await expect(list(page).getByRole("heading", { name: "Haas Automation", level: 3 })).toBeVisible();

    const members = filter(page, "Show only", "Members only");
    await tabTo(page, members);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/directory\?q=oxnard&industry=manufacturing&members=1$/);
    await expect(members).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/directory\?q=oxnard&industry=manufacturing$/);
    await expect(members).toHaveAttribute("aria-pressed", "false");

    // Pressing a pressed Tag clears it, and Clear filters keeps the search.
    await tabTo(page, page.getByRole("link", { name: "Clear filters" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/directory\?q=oxnard$/);
    await expect(page.locator("#directory-results-heading")).toBeFocused();
    await expect(filter(page, "Industry", "All")).toHaveAttribute("aria-pressed", "true");
  });

  test("a career type from the quiz shows a removable Hiring for chip", async ({ page }) => {
    await open(page, "/directory?career_type=registered-nurse");
    const chip = page.getByRole("link", { name: "Remove filter: Hiring for Registered nurse" });
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText("Hiring for Registered nurse");
    const filtered = await settledNames(page);
    expect(filtered.length).toBeGreaterThan(0);

    await chip.click();
    await expect(page).toHaveURL(/\/directory$/);
    await expect(chip).toHaveCount(0);
    expect((await settledNames(page)).length).toBeGreaterThanOrEqual(filtered.length);
    await expect(page.locator("#directory-results-heading")).toBeFocused();
  });

  test("members come first, every card links to its profile, and nothing is featured", async ({ page }) => {
    await open(page, "/directory");
    await expect(page.getByText("Featured employer")).toHaveCount(0);
    const cards = list(page).locator("li > a");
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);
    let seenBasic = false;
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      const href = await card.getAttribute("href");
      // Every card, member or basic, opens the employer profile; the claim offer lives on the profile.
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
    await expect(list(page).locator('a[href^="/join"]')).toHaveCount(0);
  });

  test("Load more adds the next 24 by URL, or is absent when everything shows", async ({ page }) => {
    await open(page, "/directory");
    const text = (await countLine(page).textContent()) ?? "";
    const total = Number(text.match(/(\d+) employers?$/)?.[1] ?? text.match(/all (\d+)/)?.[1]);
    const loadMore = page.getByRole("link", { name: "Load more" });
    if (total <= 24) {
      await expect(loadMore).toHaveCount(0);
      await expect(list(page).locator("li")).toHaveCount(total);
      // A page past the end shows everything, still without Load more.
      await open(page, "/directory?page=2");
      await expect(list(page).locator("li")).toHaveCount(total);
      await expect(loadMore).toHaveCount(0);
      return;
    }
    await expect(list(page).locator("li")).toHaveCount(24);
    await loadMore.click();
    await expect(page).toHaveURL(/\/directory\?page=2$/);
    await expect(list(page).locator("li")).toHaveCount(Math.min(48, total));
    await expect(list(page).locator('li[data-directory-index="24"] a')).toBeFocused();
  });

  test("metadata: one canonical URL, filtered views are noindex", async ({ page, request }) => {
    await open(page, "/directory");
    await expect(page).toHaveTitle("Employers in Ventura County | VC Careers");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/directory$/);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description).toBeTruthy();
    // SPEC 13.2: the brand OG and X images, which resolve to the 1200x630 PNGs.
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const url = await page.locator(selector).getAttribute("content");
      expect(url, selector).toMatch(/\/(opengraph|twitter)-image\.png$/);
      const res = await request.get(new URL(url!).pathname);
      expect(res.status(), selector).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/png");
    }
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
    const crumbs = await page.locator('script[type="application/ld+json"]').allTextContents();
    const list = crumbs.map((t) => JSON.parse(t) as { "@type": string; itemListElement?: { name: string }[] });
    expect(list.find((d) => d["@type"] === "BreadcrumbList")?.itemListElement?.map((i) => i.name)).toEqual([
      "Home",
      "Directory",
    ]);

    await open(page, "/directory?industry=healthcare&city=oxnard");
    await expect(page).toHaveTitle("Employers in Ventura County: Healthcare, Oxnard | VC Careers");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/directory$/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("a page past the end redirects to the last page there is", async ({ page }) => {
    await page.goto("/directory?page=999");
    await expect(page).toHaveURL(/\/directory$/);
    await expect(page).toHaveTitle("Employers in Ventura County | VC Careers");
    await page.goto("/directory?industry=healthcare&page=50");
    await expect(page).toHaveURL(/\/directory\?industry=healthcare$/);
    await expect(page).toHaveTitle("Employers in Ventura County: Healthcare | VC Careers");
  });

  test("links to the industries index, and from there to every industry page", async ({ page }) => {
    await open(page, "/directory");
    const browse = page.getByRole("link", { name: "Browse by industry" });
    await expect(browse).toHaveAttribute("href", "/directory/industries");
    await browse.click();
    await expect(page).toHaveURL(/\/directory\/industries$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Employers by industry in Ventura County");
    const industryCount = await page.locator('main a[href^="/directory/industries/"]').count();
    expect(industryCount).toBeGreaterThan(1);
    // Every filter's industry has a card on the index.
    await page.goBack();
    await waitForHydration(page);
    const industryTags = (await group(page, "Industry").getByRole("button").count()) - 1;
    expect(industryCount).toBe(industryTags);
  });

  test("under 640px a hint repeats what the cut-off placeholder teaches", async ({ page }) => {
    await open(page, "/directory");
    const hint = page.getByText("Try a name, a city like Oxnard, or a role like nurse.");
    const width = page.viewportSize()?.width ?? 1280;
    if (width < 640) await expect(hint).toBeVisible();
    else await expect(hint).toBeHidden();
    // The hint's examples find employers.
    await open(page, "/directory?q=nurse");
    expect((await settledNames(page)).length).toBeGreaterThan(0);
  });

  test("Clear filters lines up with the filter Tags", async ({ page }) => {
    await open(page, "/directory?industry=healthcare");
    const clear = page.getByRole("link", { name: "Clear filters" });
    // Show only never scrolls sideways (one or two Tags), so its first Tag marks the column's edge at
    // every width. Seed mode has no opening posts, so that is Members only (Hiring now is left out).
    const firstTag = group(page, "Show only").getByRole("button").first();
    const [clearBox, tagBox] = [await clear.boundingBox(), await firstTag.boundingBox()];
    expect(clearBox && tagBox).toBeTruthy();
    // The ghost Button's text (16px padding, 2px border in) sits within 4px of the Tag column's edge.
    const textLeft = clearBox!.x + 18;
    expect(Math.abs(textLeft - tagBox!.x)).toBeLessThanOrEqual(4);
  });

  test("has no axe violations: default, filtered, career type and empty views", async ({ page }) => {
    for (const url of [
      "/directory",
      "/directory?industry=healthcare&city=oxnard&members=1",
      "/directory?career_type=registered-nurse&size=1000-plus",
      "/directory?q=zzqx",
    ]) {
      await open(page, url);
      await expectAxeClean(page);
    }
  });
});

test.describe("directory index: counts and zeros (audit D7, D10)", () => {
  test("the intro carries the live employer count and names listed employers, not 'every employer'", async ({ page }) => {
    await open(page, "/directory");
    const placeholder = await page.getByRole("searchbox", { name: "Search employers" }).getAttribute("placeholder");
    const listed = Number(placeholder!.match(/\d+/)![0]);
    const intro = page.locator("#directory-heading + p");
    await expect(intro).toHaveText(
      `${listed} Ventura County employers to start, public and private, from Amgen and Haas Automation to the County and the Port of Hueneme. More are on the way.`,
    );
    await expect(page.getByRole("main")).not.toContainText(/every employer/i);
    await expect(page.getByRole("main")).not.toContainText("Members keep");
    // Every employer the intro names is a listing a search finds.
    for (const name of ["Amgen", "Haas Automation", "County of Ventura", "Port of Hueneme"]) {
      await open(page, `/directory?q=${encodeURIComponent(name)}`);
      await expect(list(page).getByRole("heading", { name, level: 3 })).toBeVisible();
    }
  });

  test("every industry chip returns employers, and Hiring now is left out before the first opening post", async ({ page }) => {
    await open(page, "/directory");
    await expect(filter(page, "Show only", "Hiring now")).toHaveCount(0);
    await expect(page.getByText("Hiring now means an opening posted in the last 30 days.")).toHaveCount(0);
    await expect(filter(page, "Show only", "Members only")).toBeVisible();
    // Aerospace and defense has no employer in the seed data.
    await expect(filter(page, "Industry", "Aerospace and defense")).toHaveCount(0);
    const chips = group(page, "Industry").getByRole("button");
    const hrefs = (await chips.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).slice(1);
    expect(hrefs.length).toBeGreaterThan(1);
    for (const href of hrefs) {
      await open(page, href!);
      expect((await settledNames(page)).length, href!).toBeGreaterThan(0);
    }
  });

  test("a URL with a hidden filter still works: its chip shows pressed, with the empty state", async ({ page }) => {
    await open(page, "/directory?industry=aerospace-defense");
    await expect(page).toHaveTitle("Employers in Ventura County: Aerospace and defense | VC Careers");
    await expect(filter(page, "Industry", "Aerospace and defense")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(EMPTY_STATE, { exact: true })).toBeVisible();
    await expect(countLine(page)).toHaveText("0 employers match");

    await open(page, "/directory?hiring=1");
    await expect(filter(page, "Show only", "Hiring now")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(EMPTY_STATE, { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).first().click();
    await expect(page).toHaveURL(/\/directory$/);
    await expect(filter(page, "Show only", "Hiring now")).toHaveCount(0);
    expect((await settledNames(page)).length).toBeGreaterThan(0);
  });
});

test.describe("directory index without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("filters are links and search keeps them, with aria-pressed from the server", async ({ page }) => {
    await page.goto("/directory");
    await filter(page, "Industry", "Healthcare").click();
    await expect(page).toHaveURL(/\/directory\?industry=healthcare$/);
    await expect(filter(page, "Industry", "Healthcare")).toHaveAttribute("aria-pressed", "true");

    await filter(page, "City", "Oxnard").click();
    await expect(page).toHaveURL(/\/directory\?industry=healthcare&city=oxnard$/);
    await expect(filter(page, "City", "Oxnard")).toHaveAttribute("aria-pressed", "true");
    const filtered = await list(page).locator("h3").allTextContents();

    await page.getByRole("searchbox", { name: "Search employers" }).fill("oxnard");
    await page.getByRole("searchbox", { name: "Search employers" }).press("Enter");
    await expect(page).toHaveURL(/[?&]q=oxnard/);
    await expect(page).toHaveURL(/[?&]industry=healthcare/);
    await expect(page).toHaveURL(/[?&]city=oxnard/);
    await expect(filter(page, "Industry", "Healthcare")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("searchbox", { name: "Search employers" })).toHaveValue("oxnard");
    expect(await list(page).locator("h3").allTextContents()).toEqual(filtered);

    // Pressing a pressed Tag again clears that filter.
    await filter(page, "Industry", "Healthcare").click();
    await expect(page).toHaveURL(/\/directory\?q=oxnard&city=oxnard$/);
    await expect(filter(page, "Industry", "All")).toHaveAttribute("aria-pressed", "true");
  });
});
