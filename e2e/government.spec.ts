import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/*
 * City and County careers (docs/public-careers/README.md "Pages"), on the seed catalog in data/public.
 * The named classes are real rows from the agencies' own schedules:
 * - County of Ventura 00403 to 00405: Accounting Assistant I, II and Senior (County payroll listing, effective 2026-09-13).
 * - Santa Paula 268: Accountant, from the FY 26/27 schedule marked "Proposed"; 280 Administrative Analyst II, whose ladder
 *   steps are from the same proposed schedule.
 * - County 00090 Assessor (elected) and 01427 Public Defender (one flat rate): single_incumbent, so the amount is withheld.
 * - County 01845 Superior Court Judge: a court_position, not presented as a County job.
 * - Port Hueneme police-officer: monthly pay; its 2,184 hours a year are implied, not printed. accounting-manager: its only
 *   rate starts January 2, 2027. The schedule prints a date per section.
 * - Moorpark prints only the adoption date (July 1, 2026). Fillmore posts no job descriptions online.
 */

const LANDING = "/directory/government";
const COUNTY_CLASS = "/directory/government/county-of-ventura/00404";
const PROPOSED_CLASS = "/directory/government/city-of-santa-paula/268";
const PROPOSED_LADDER = "/directory/government/city-of-santa-paula/280";
const WITHHELD_CLASS = "/directory/government/county-of-ventura/00090";
const PUBLIC_DEFENDER = "/directory/government/county-of-ventura/01427";
const COURT_CLASS = "/directory/government/county-of-ventura/01845";
const PH_POLICE = "/directory/government/city-of-port-hueneme/police-officer";
const PH_FUTURE = "/directory/government/city-of-port-hueneme/accounting-manager";
const FILLMORE_CLASS = "/directory/government/city-of-fillmore/firefighter";
const AGENCY = "/directory/government/city-of-ojai";
const PORT_HUENEME = "/directory/government/city-of-port-hueneme";
const MOORPARK = "/directory/government/city-of-moorpark";
const SEARCH = "/directory/government/search?q=accounting";
const COUNTY = "/directory/government/county-of-ventura";
const COUNTY_FAMILY = "/directory/government/search?agency=county-of-ventura&family=accounting-assistant";

async function expectAxeClean(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("City and County careers", () => {
  test("the landing lists the agencies and the starter series", async ({ page }) => {
    await page.goto(LANDING);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("City and County careers");
    await expect(page.locator("h1 .vcc-highlight")).toHaveCount(1);
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);

    const agencies = page.getByTestId("agency-list");
    await expect(agencies.getByRole("link", { name: /County of Ventura/ })).toBeVisible();
    await expect(agencies.getByRole("link", { name: /City of Santa Paula/ })).toContainText("Proposed pay schedule");
    await expect(agencies.getByRole("link", { name: /County of Ventura/ })).toContainText("County payroll salary listing");
    await expect(agencies.getByRole("link", { name: /City of Port Hueneme/ })).toContainText("Pay dates vary by section");
    await expect(agencies.getByRole("link", { name: /City of Moorpark/ })).toContainText("Adopted July 1, 2026");

    const waiting = page.getByTestId("agency-waiting");
    await expect(waiting.getByText("City of Simi Valley")).toBeVisible();
    await expect(waiting.locator("li", { hasText: "City of Simi Valley" })).toContainText("public records request");
    await expect(waiting.locator("li", { hasText: "City of Oxnard" })).toContainText("added by hand");
    await expect(waiting).not.toContainText(/soon/i);

    const starters = page.getByTestId("starter-series").locator(":scope > li");
    await expect(starters).toHaveCount(15);
    await expect(page.getByTestId("starter-series").getByRole("heading", { name: "Accounting assistant" })).toBeVisible();
    await expect(page.getByTestId("starter-pay-caption")).toContainText("leaves out proposed schedules and rates below the state minimum wage");
    await expect(page.getByRole("heading", { name: "How to read these pages" })).toBeVisible();
  });

  test("the landing offers the quiz under the search and after Good first jobs, in brand, not accent", async ({ page }) => {
    await page.goto(LANDING);
    await expect(page.getByTestId("gov-quiz-link")).toHaveText("Not sure what you'd like to do? Take the 6-minute quiz first");
    const link = page.getByRole("link", { name: "Take the 6-minute quiz first", exact: true });
    await expect(link).toHaveAttribute("href", "/quiz");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const starterBand = page.getByRole("region", { name: "Good first jobs in government" });
    const callout = starterBand.getByTestId("gov-quiz-callout");
    await expect(callout).toHaveClass(/\bvcc-callout--brand\b/);
    await expect(callout.getByRole("heading", { name: "Not sure which of these fits you?" })).toBeVisible();
    await expect(callout).toContainText(
      "Take the free career quiz: 40 quick questions, about 6 minutes, no account. Then search here for jobs on your top career types.",
    );
    const button = callout.getByRole("link", { name: "Take the quiz", exact: true });
    await expect(button).toHaveAttribute("href", "/quiz");
    await expect(button).toHaveClass(/\bvcc-btn--primary\b/);

    // One accent Button on the page: the header's. Bands still alternate.
    await expect(page.locator("main .vcc-btn--accent")).toHaveCount(0);
    await expect(page.getByRole("banner").locator(".vcc-btn--accent")).toHaveCount(1);
    const tones = await page.locator("main > section").evaluateAll((els) => els.map((el) => el.getAttribute("data-tone")));
    expect(tones).toEqual(["surface", "warm", "surface"]);
  });

  test("starter cards leave out below-minimum-wage and proposed starting pay", async ({ page }) => {
    await page.goto(LANDING);
    // Santa Paula's $16.50 Recreation Leader I, Mechanic Helper and City Intern and Port Hueneme's $16.64 Intern ($34k a year)
    // are below the state minimum wage; Santa Paula's Police Recruit is from the proposed schedule.
    for (const name of ["Recreation leader", "Student worker or intern", "Mechanic", "Police officer or deputy sheriff"]) {
      const card = page.getByTestId("starter-series").locator(":scope > li", { has: page.getByRole("heading", { name, exact: true }) });
      await expect(card, name).toBeVisible();
      await expect(card, name).not.toContainText("$34k");
    }
    const police = page.getByTestId("starter-series").locator(":scope > li", { has: page.getByRole("heading", { name: "Police officer or deputy sheriff" }) });
    await expect(police).not.toContainText("$55k");
  });

  test("searching accounting shows County Accounting Assistant classes with pay, status, date and a count", async ({ page }) => {
    await page.goto(LANDING);
    await page.getByRole("searchbox", { name: "Search City and County jobs" }).fill("accounting");
    await page.getByRole("search", { name: "Search City and County jobs" }).getByRole("button", { name: "Search" }).click();
    // The search route may compile on first use under next dev.
    await expect(page).toHaveURL(/\/directory\/government\/search\?q=accounting$/, { timeout: 20_000 });

    const status = page.getByRole("status");
    await expect(status).toHaveText(/^\d[\d,]* jobs match “accounting”\. Showing 1 to \d+\.$/);

    const results = page.locator("#gov-results");
    const row = results.getByRole("link", { name: /^Accounting Assistant I County of Ventura/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/\$[\d,]+ to \$[\d,]+ a year · County payroll listing as of Sep 2026/);
    await expect(results.getByRole("link", { name: /^Accounting Assistant II County of Ventura/ })).toBeVisible();

    // Port Hueneme's part-time rates are from the July 1, 2024 section of its schedule: the row says so.
    await page.goto("/directory/government/search?q=accountant&agency=city-of-port-hueneme");
    await expect(page.locator("#gov-results").getByRole("link", { name: /^Accountant P\/T/ })).toContainText(
      /an hour \(.*full-time equivalent\) · City HR salary table as of Jul 2024/,
    );
  });

  test("a URL query on the landing forwards to the search results, with hourly rates first", async ({ page }) => {
    await page.goto(`${LANDING}?q=lifeguard`);
    await expect(page).toHaveURL(/\/directory\/government\/search\?q=lifeguard$/, { timeout: 20_000 });
    const results = page.locator("#gov-results");
    await expect(results).toContainText("full-time equivalent");
    await expect(results.getByRole("link", { name: /^Lifeguard Ojai/ })).toContainText(
      /\$[\d.]+( to \$[\d.]+)? an hour \(\$[\d,]+( to \$[\d,]+)? a year full-time equivalent\)/,
    );
  });

  test("a County class shows its pay with the source, the date and an inferred ladder", async ({ page }) => {
    await page.goto(COUNTY_CLASS);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accounting Assistant II");
    await expect(page).toHaveTitle("Accounting Assistant II pay and career path at County of Ventura | VC Careers");

    const pay = page.getByTestId("pay-block");
    await expect(pay.getByTestId("pay-amount")).toHaveText(/^\$[\d,]+ to \$[\d,]+$/);
    await expect(pay).toContainText(/Published as \$[\d.,]+ to \$[\d.,]+ an hour/);
    await expect(pay.getByTestId("pay-effective")).toHaveText("September 13, 2026");
    await expect(pay.getByTestId("pay-status")).toContainText("payroll salary listing");
    await expect(pay.getByTestId("pay-source")).toHaveAttribute("href", /venturacounty\.gov\/CEO\/HR\/docs\/classsalary\.pdf$/);

    const below = page.getByTestId("ladder-below");
    await expect(below.getByRole("link", { name: "Accounting Assistant I", exact: true })).toBeVisible();
    await expect(below).toContainText("Typical progression, inferred from job titles and pay");
    await expect(below).not.toContainText(/official/i);
    await expect(page.getByTestId("check-spec")).toContainText("Check the official job description for the real requirements.");
    await expect(page.getByTestId("ladder-above")).toContainText("Senior Accounting Assistant");
    await expect(page.getByTestId("ladder-above")).toContainText("Typical progression, inferred from job titles and pay");
    await expect(page.getByTestId("check-spec-above")).toContainText("Check the official job description for the real requirements.");
    await expect(page.getByTestId("check-spec-above").getByRole("link")).toHaveText(/^Search the official job descriptions for Accounting Assistant II/);

    const links = page.getByTestId("official-links");
    await expect(links.getByRole("link", { name: /Find the official job description/ })).toHaveAttribute(
      "href",
      /governmentjobs\.com\/careers\/ventura\/classspecs/,
    );
    await expect(links.getByRole("link", { name: /Current openings/ })).toBeVisible();
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);

    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.some((t) => t.includes('"BreadcrumbList"') && t.includes("Accounting Assistant II"))).toBe(true);
  });

  test("a proposed Santa Paula class shows the Proposed Tag, also on its ladder steps", async ({ page }) => {
    await page.goto(PROPOSED_CLASS);
    const pay = page.getByTestId("pay-block");
    await expect(pay.getByText("Proposed", { exact: true })).toBeVisible();
    await expect(pay.getByTestId("pay-status")).toContainText("not adopted yet");
    await expect(pay.getByTestId("pay-source")).toHaveAttribute("href", /spcity\.org\/DocumentCenter\/View\/6174/);

    await page.goto(PROPOSED_LADDER);
    for (const id of ["ladder-below", "ladder-above"]) {
      const ladder = page.getByTestId(id);
      await expect(ladder.getByText("Proposed", { exact: true }).first(), id).toBeVisible();
      await expect(ladder, id).toContainText("Proposed schedule, no date printed");
    }
  });

  test("single-incumbent offices hide the amount and read as offices, not openings", async ({ page }) => {
    for (const path of [WITHHELD_CLASS, PUBLIC_DEFENDER]) {
      await page.goto(path);
      const pay = page.getByTestId("pay-block");
      await expect(pay.getByTestId("pay-withheld"), path).toHaveText("Pay for this office is set separately; see the official schedule.");
      await expect(pay.getByTestId("pay-amount")).toHaveCount(0);
      await expect(pay, path).not.toContainText("$");
      await expect(pay.getByTestId("pay-source")).toBeVisible();
      await expect(page.getByTestId("class-intro"), path).toContainText("is an elected office or the top job at the County of Ventura");
      await expect(page.getByRole("link", { name: /Current openings/ })).toHaveCount(0);
    }
    // The Public Defender's one flat rate ($13,475.51 every two weeks) appears nowhere on the page.
    const html = await page.content();
    expect(html).not.toContain("13,475");
    expect(html).not.toContain("350,363");
  });

  test("a Superior Court position is not presented as a County job", async ({ page }) => {
    await page.goto(COURT_CLASS);
    await expect(page.getByTestId("class-intro")).toHaveText(
      "Superior Court Judge is a Superior Court (state) position. The County's salary listing includes it, but the court is part of the state.",
    );
    await expect(page.getByTestId("pay-withheld")).toBeVisible();
    await expect(page.getByTestId("pay-block")).not.toContainText("$");
    await expect(page.getByRole("link", { name: /Current openings/ })).toHaveCount(0);
    await expect(page.getByTestId("official-links")).toHaveCount(0);
    await expect(page.getByTestId("ladder-below")).toHaveCount(0);
    await expect(page.getByTestId("ladder-below-empty")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("is a job at");
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);
  });

  test("Port Hueneme pages give each rate its own date and never invent printed hours", async ({ page }) => {
    await page.goto(PH_POLICE);
    const pay = page.getByTestId("pay-block");
    await expect(pay.getByTestId("pay-amount")).toBeVisible();
    await expect(pay).not.toContainText("hours a year");
    await expect(pay).toContainText(/a month/);

    await page.goto(PH_FUTURE);
    await expect(page.getByTestId("pay-none")).toHaveText("No rate in effect yet. The schedule's rate for this job starts January 2, 2027.");
    await expect(page.getByTestId("pay-effective")).toHaveText("January 2, 2027, for the rate on file below");
    await expect(page.getByTestId("class-intro")).not.toContainText("what it pays");
    await expect(page.getByTestId("pay-variants")).toContainText("from January 2, 2027");

    await page.goto(PORT_HUENEME);
    await expect(page.getByTestId("agency-pay-date")).toHaveText(
      "Pay dates vary by section of the schedule, from July 1, 2024 to October 12, 2026. Each job page shows its date.",
    );
    await expect(page.getByTestId("agency-facts")).not.toContainText("does not print an effective date");
    await expect(page.locator("main")).toContainText(/· as of (Jul 2024|Jul 2026|Oct 2026)/);
    await expect(page.locator("main")).toContainText("Rate starts January 2, 2027");
  });

  test("Moorpark's adoption date is labeled as one", async ({ page }) => {
    await page.goto(MOORPARK);
    await expect(page.getByTestId("agency-pay-date")).toHaveText(/^Adopted July 1, 2026\./);
    await expect(page.getByTestId("agency-facts")).not.toContainText("Pay as of");
  });

  test("a Fillmore class says the city posts no job descriptions online", async ({ page }) => {
    await page.goto(FILLMORE_CLASS);
    await expect(page.getByTestId("check-spec")).toContainText("The City of Fillmore does not post its job descriptions online");
    await expect(page.getByTestId("official-links")).toContainText("does not post its job descriptions online");
    await expect(page.getByTestId("pay-block")).toContainText("Based on 2,912 hours a year, as the schedule prints it.");
  });

  test("an agency page shows its pay schedule, job families in pay order and every other job", async ({ page }) => {
    await page.goto(AGENCY);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Every job at the City of Ojai");
    await expect(page.getByTestId("agency-facts")).toContainText("Pay as of July 6, 2026.");
    await expect(page.getByTestId("agency-facts").getByRole("link", { name: /Salary Schedule/ })).toHaveAttribute(
      "href",
      /ojai\.ca\.gov\/DocumentCenter\/View\/3042/,
    );
    const recreation = page.getByTestId("agency-series").locator(":scope > li", { hasText: "Recreation Leader" });
    await expect(recreation.getByRole("link")).toHaveText(["Recreation Leader I", "Recreation Leader II", "Recreation Leader III"]);
    await expect(recreation).toContainText("full-time equivalent");
    await expect(recreation.locator("li").first()).toContainText(/an hour \(/);
    await expect(page.getByTestId("agency-other").locator("li").first()).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.some((t) => t.includes('"BreadcrumbList"') && t.includes("City of Ojai"))).toBe(true);
  });

  test("the County page links each job family to its jobs, lowest pay first, and stays axe clean", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(COUNTY);
    const series = page.getByTestId("agency-series");
    await expect(series).toHaveAttribute("data-layout", "links");
    const family = series.locator(":scope > li", { has: page.getByRole("heading", { name: "Accounting Assistant", exact: true }) });
    await expect(family.getByRole("link", { name: "Accounting Assistant I", exact: true })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);

    await family.getByRole("link", { name: /^See the 3 jobs/ }).click();
    await expect(page).toHaveURL(/\/directory\/government\/search\?agency=county-of-ventura&family=accounting-assistant$/, { timeout: 20_000 });
    await expect(page.getByRole("status")).toHaveText("3 jobs at the County of Ventura in the Accounting Assistant family. Showing 1 to 3.");
    await expect(page.locator("#gov-results").getByRole("heading")).toHaveText([
      "Accounting Assistant I",
      "Accounting Assistant II",
      "Senior Accounting Assistant",
    ]);
  });

  test("the pages work at 390px without sideways scrolling", async ({ page }) => {
    // Six pages in one test; under next dev each can take several seconds on first compile.
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of [LANDING, AGENCY, COUNTY_CLASS, COURT_CLASS, PH_FUTURE, COUNTY_FAMILY]) {
      await page.goto(path);
      await expectNoHorizontalScroll(page);
    }
  });

  test("no axe violations on the landing, agency, class and search pages", async ({ page }) => {
    test.setTimeout(180_000);
    for (const path of [LANDING, AGENCY, PORT_HUENEME, COUNTY_CLASS, WITHHELD_CLASS, COURT_CLASS, PROPOSED_CLASS, PROPOSED_LADDER, PH_FUTURE, SEARCH, COUNTY_FAMILY]) {
      await page.goto(path);
      await expectAxeClean(page);
    }
  });
});
