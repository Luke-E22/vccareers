import { expect, test, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { encodeLocalSessionId } from "@/lib/quiz/session-id";
import type { Answers } from "@/lib/quiz/scoring";

/**
 * Quiz results (SPEC 14 Phase 3): a results URL opens in a fresh browser and is noindex; the
 * featured card shows only when the fit gate passes, with the exact label; print fits one Letter page.
 *
 * Seed mode (no Supabase), so sessions are local ids ("l1-" plus the 40 answers) that the page
 * re-scores. The two answer sets below were found by running scoreQuiz and topFive over the real
 * seed data in data/ (20 career types; Curri, the one active featured placement, hires for 14 of
 * them: everything except biotech-lab-technician, cnc-machinist, electrician, elementary-teacher,
 * medical-assistant and registered-nurse). Re-run that check if data/ changes:
 *   scoreQuiz(answers, seedCareerTypes(store)) -> topFive(result) vs data/employer-career-types.csv.
 */

/**
 * GATE PASSES. Block A: problem-solving (Q5 to Q8) at 5 and organized (Q21 to Q24) at 4, every
 * other interest at 1. Block B all 3. Block C: in college (Q33 B), a four-year degree (Q34 D), a
 * clear ladder (Q35 B), a desk (Q36 C), anywhere in the county (Q37 D), not sure when (Q38 D), a
 * clean quiet place (Q39 D), a different problem every day (Q40 B).
 * Top five on 2026-10-28: software-developer, data-analyst, accountant, digital-marketing-specialist,
 * product-designer. Curri hires for all five, so the gate passes and Curri is the featured card.
 */
const GATE_PASSES: Answers = {
  1: 1, 2: 1, 3: 1, 4: 1, 5: 5, 6: 5, 7: 5, 8: 5, 9: 1, 10: 1, 11: 1, 12: 1, 13: 1, 14: 1, 15: 1, 16: 1,
  17: 1, 18: 1, 19: 1, 20: 1, 21: 4, 22: 4, 23: 4, 24: 4, 25: 3, 26: 3, 27: 3, 28: 3, 29: 3, 30: 3, 31: 3, 32: 3,
  33: "B", 34: "D", 35: "B", 36: "C", 37: "D", 38: "D", 39: "D", 40: "B",
};
const GATE_PASSES_ID = "l1-11115555111111111111444433333333BDBCDDDB";

/**
 * GATE FAILS. Found by a hill-climbing search over answer sets (scratch script, not kept) for a top
 * five with none of Curri's career types, then pushed for margin: Curri's best type
 * (software-developer, fit 0.717) sits 0.10 below the fifth (electrician, 0.816).
 * Mixed hands-on, helping and creative interests; in college (Q33 B), a four-year degree (Q34 D),
 * paid while training (Q35 A), a shop or studio (Q36 E), East County (Q37 B), within a year (Q38 B),
 * blood fine but indoors (Q39 C), a different problem every day (Q40 B).
 * Top five on 2026-10-28: medical-assistant, cnc-machinist, registered-nurse, elementary-teacher,
 * electrician. 11 basic listings match; the page shows nine. Haas Automation, the only CNC machinist
 * employer, has no East County site and sorts last; the top-3 coverage rule (audit Q9) keeps it in.
 */
const GATE_FAILS: Answers = {
  1: 3, 2: 5, 3: 5, 4: 4, 5: 4, 6: 3, 7: 4, 8: 1, 9: 1, 10: 1, 11: 4, 12: 3, 13: 3, 14: 2, 15: 4, 16: 5,
  17: 2, 18: 1, 19: 1, 20: 3, 21: 1, 22: 1, 23: 3, 24: 4, 25: 5, 26: 1, 27: 5, 28: 2, 29: 5, 30: 4, 31: 5, 32: 3,
  33: "B", 34: "D", 35: "A", 36: "E", 37: "B", 38: "B", 39: "C", 40: "B",
};
const GATE_FAILS_ID = "l1-35544341114332452113113451525453BDAEBBCB";

const DISCLOSURE = "Featured employers pay for placement and appear only when they hire for your top career types.";

async function freshPage(browser: Browser): Promise<Page> {
  // A new context has no cookies, storage or history: the same as opening the link in a private window.
  const context = await browser.newContext();
  return context.newPage();
}

/** Waits until React has hydrated the results page, so clicks run their handlers instead of native defaults. */
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const button = document.querySelector(".vcc-results button");
    return button !== null && Object.keys(button).some((key) => key.startsWith("__reactFiber"));
  });
}

async function pdfPageCount(pdf: Buffer): Promise<number> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const pages = (await task.promise).numPages;
  await task.destroy();
  return pages;
}

test.describe("quiz results", () => {
  test("the answer sets encode to the documented local ids", () => {
    expect(encodeLocalSessionId(GATE_PASSES)).toBe(GATE_PASSES_ID);
    expect(encodeLocalSessionId(GATE_FAILS)).toBe(GATE_FAILS_ID);
  });

  test("a results URL renders in a fresh browser and is noindex", async ({ browser }) => {
    const page = await freshPage(browser);
    const response = await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    expect(response?.status()).toBe(200);

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /nofollow/);
    await expect(page).toHaveTitle(/Your quiz results/);

    await expect(page.getByRole("heading", { level: 1, name: "Your top career types" })).toBeVisible();
    await expect(page.locator("h1 .vcc-highlight")).toHaveCount(1);
    await expect(page.locator(".vcc-highlight")).toHaveCount(1);
    await expect(page.getByText(/^Your answers lean toward problem-solving and organized work\./)).toBeVisible();

    // Direct children only: each card has its own "Why this fits" list.
    const top = page.getByRole("list", { name: "Top career types" }).locator(":scope > li");
    await expect(top).toHaveCount(3);
    await expect(top.nth(0)).toContainText("Software developer");
    await expect(top.nth(0)).toContainText("Top match");
    await expect(top.nth(0)).toContainText("Why this fits");
    await expect(top.nth(0).getByRole("link")).toHaveAttribute("href", "/quiz/careers/software-developer");
    // Audit Q3: the card says it opens, and Top match sits above the title.
    await expect(top.nth(0)).toContainText("See how to get there");
    const order = await top.nth(0).evaluate((li) => {
      const y = (sel: string) => li.querySelector(sel)!.getBoundingClientRect().top;
      return { tags: y(".vcc-card__tags"), title: y(".vcc-card__title") };
    });
    expect(order.tags).toBeLessThan(order.title);
    // Audit Q2: each reason leads with the taker's own answers; no pay line, no repeated "start at".
    const reasons = top.nth(0).getByRole("listitem");
    await expect(reasons.first()).toHaveText("You like figuring things out, and this job is about solving problems.");
    await expect(page.getByRole("list", { name: "Top career types" })).not.toContainText("Median pay in Ventura County");
    await expect(page.getByRole("list", { name: "Top career types" })).not.toContainText("You can start this path at");
    await expect(page.getByText("Top match", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 2, name: "3 more to explore" })).toBeVisible();
    await expect(page.getByRole("list", { name: "More career types" }).locator(":scope > li")).toHaveCount(3);

    // Audit Q21: /directory filters on one career type, so the link names it.
    await expect(page.getByRole("link", { name: "See every employer hiring software developers" })).toHaveAttribute(
      "href",
      "/directory?career_type=software-developer",
    );
    await expect(page.getByRole("heading", { level: 2, name: "Share with a counselor or parent" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retake" })).toBeVisible();
    await expect(page.getByText("Your results have their own link. Bookmark this page or tap Share to keep it.")).toBeVisible();
    await expect(page.getByRole("group", { name: "I am in" }).getByRole("button")).toHaveCount(5);

    const disclosure = page.getByRole("link", { name: DISCLOSURE, exact: true });
    await expect(disclosure).toHaveAttribute("href", "/about/featured");
    await page.context().close();
  });

  test("employers and Share come before the 3 more to explore, with jump links to them (audit Q8)", async ({ page }) => {
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    const jump = page.getByRole("navigation", { name: "On this page" });
    const links = jump.getByRole("link");
    const labels = await links.allTextContents();
    const hasPublicJobs = (await page.getByRole("heading", { name: "Public jobs that fit" }).count()) > 0;
    expect(labels).toEqual(["Employers hiring", ...(hasPublicJobs ? ["Public jobs"] : []), "Share or print"]);
    for (const link of await links.all()) {
      const href = (await link.getAttribute("href"))!;
      expect(href).toMatch(/^#/);
      await expect(page.locator(href)).toHaveCount(1);
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const top = async (name: string | RegExp) => (await page.getByRole("heading", { level: 2, name }).boundingBox())!.y;
    const employersY = await top("Employers hiring for these here");
    const moreY = await top("3 more to explore");
    const shareY = await top("Share with a counselor or parent");
    expect(employersY).toBeLessThan(moreY);
    expect(moreY).toBeLessThan(shareY);
    // The three more are compact rows: name, pay and training, each a link to its career page.
    const more = page.getByRole("list", { name: "More career types" }).locator(":scope > li");
    await expect(more).toHaveCount(3);
    await expect(more.first()).toContainText("Median pay");
    await expect(more.first()).toContainText("Training");
    await expect(more.first().getByRole("link")).toHaveAttribute("href", /^\/quiz\/careers\//);
    await page.getByRole("link", { name: "Share or print" }).click();
    await expect(page).toHaveURL(/#share$/);
  });

  test("an unknown session id is a 404", async ({ page }) => {
    // page.request, not page.goto: under next dev a navigation can resolve to null mid-recompile.
    const status = async (path: string) => (await page.request.get(path)).status();
    expect(await status("/quiz/results/not-a-session")).toBe(404);
    expect(await status("/quiz/results/l1-1111")).toBe(404);
    // Right length, but question 33 has only four options.
    expect(await status(`/quiz/results/${GATE_PASSES_ID.slice(0, -8)}EDBCDDDB`)).toBe(404);
  });

  test("the featured card shows first, labeled, when one of the top five fits", async ({ page }) => {
    // Every employer event the browser sends (the profile page sends its own after the click).
    const events: unknown[] = [];
    await page.context().route("**/api/events", async (route) => {
      events.push(JSON.parse(route.request().postData() ?? "{}"));
      await route.fulfill({ status: 204 });
    });
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    await hydrated(page);

    const list = page.getByRole("list", { name: "Employers" });
    const employers = list.locator(":scope > li");
    const first = employers.first();
    await expect(first.getByText("Featured employer", { exact: true })).toBeVisible();
    await expect(first.getByRole("heading", { name: "Curri" })).toBeVisible();
    await expect(first.getByRole("link")).toHaveAttribute("href", "/directory/curri?from=featured");
    await expect(first).toContainText("View profile");
    await expect(first).not.toContainText("See open roles");
    // Audit Q10: under the employers intro, which card is paid and why, with a link to how it works.
    const note = page.getByText(/^The first card is a featured employer\. Featured employers pay to appear here, and only when they hire for your career types\./);
    await expect(note).toBeVisible();
    await expect(note.getByRole("link", { name: "How featured results work" })).toHaveAttribute("href", "/about/featured");
    // Audit Q9: every card, basic listings too, says which of the taker's career types it hires for.
    for (const card of await employers.all()) await expect(card).toContainText("Hiring for");
    // One featured card per result set, never among the career type matches.
    await expect(page.getByText("Featured employer", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("list", { name: "Top career types" })).not.toContainText("Featured employer");
    await expect(page.getByRole("list", { name: "More career types" })).not.toContainText("Featured employer");
    await expect(page.getByRole("list", { name: "Top career types" })).not.toContainText("Curri");
    // Up to nine employers; every card, basic listings too, links to the employer profile, never to Join.
    expect(await employers.count()).toBeLessThanOrEqual(9);
    const moorpark = list.getByRole("link", { name: /Moorpark College/ });
    await expect(moorpark).toHaveAttribute("href", "/directory/moorpark-college");
    await expect(moorpark).toContainText("View profile");
    await expect(list.locator('a[href^="/join"]')).toHaveCount(0);
    await expect(list).not.toContainText("Claim this listing");

    // A click sends the featured_click beacon for the employer's stats.
    await first.getByRole("link").click();
    await expect.poll(() => events).toContainEqual({ employer: "curri", kind: "featured_click" });
  });

  test("no featured card when none of the top five is a type Curri hires for", async ({ page }) => {
    await page.goto(`/quiz/results/${GATE_FAILS_ID}`);
    const top = page.getByRole("list", { name: "Top career types" }).locator(":scope > li");
    await expect(top.nth(0)).toContainText("Medical assistant");
    const employers = page.getByRole("list", { name: "Employers" }).locator(":scope > li");
    await expect(employers).toHaveCount(9);
    await expect(page.getByText("Featured employer", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Curri" })).toHaveCount(0);
    await expect(page.getByText(/^The first card is a featured employer/)).toHaveCount(0);
    // Audit Q9: the #2 match's only employer makes the nine, and says what it hires for.
    const haas = page.getByRole("list", { name: "Employers" }).getByRole("link", { name: /Haas Automation/ });
    await expect(haas).toBeVisible();
    await expect(haas).toContainText("CNC machinist");
    // Audit Q2: the top match leads with the taker's own answers, never the median pay.
    const reasons = top.nth(0).getByRole("listitem");
    await expect(reasons.first()).toHaveText("You like helping people, and this job has you working with people.");
    await expect(top.nth(0)).not.toContainText("Median pay in Ventura County");
    // All three top types start at the same place, so no card repeats it.
    await expect(page.getByRole("list", { name: "Top career types" })).not.toContainText("You can start this path at");
    // The disclosure still ends the page.
    await expect(page.getByRole("link", { name: DISCLOSURE, exact: true })).toBeVisible();
  });

  test("has no axe violations", async ({ page }) => {
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
  });

  test("Share copies the link when the Web Share API is missing", async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "clipboard permissions are set for the desktop project");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    });
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    await hydrated(page);
    await page.getByRole("button", { name: "Share" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Link copied." })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.endsWith(`/quiz/results/${GATE_PASSES_ID}`)).toBe(true);
  });

  test("Retake clears saved progress and opens the quiz", async ({ page }) => {
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    await hydrated(page);
    await page.evaluate(() => sessionStorage.setItem("vcc-quiz-v1", JSON.stringify({ index: 12 })));
    await page.getByRole("button", { name: "Retake" }).click();
    await expect(page).toHaveURL(/\/quiz$/);
    expect(await page.evaluate(() => sessionStorage.getItem("vcc-quiz-v1"))).toBeNull();
  });

  test("the newsletter form validates, then replaces itself with a success Callout (seed mode stores nothing)", async ({ page }) => {
    await page.goto(`/quiz/results/${GATE_PASSES_ID}`);
    await hydrated(page);
    // The taker said "in college", so College starts pressed.
    await expect(page.getByRole("button", { name: "College", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Parent or counselor" }).click();
    await expect(page.getByRole("button", { name: "Parent or counselor" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "College", exact: true })).toHaveAttribute("aria-pressed", "false");
    const email = page.getByLabel(/^Email/);
    await email.fill("not-an-email");
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveValue("not-an-email");

    await email.fill("e2e-results@example.com");
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await expect(page.getByText("This preview does not store sign-ups, so no email was sent.")).toBeVisible();
    await expect(page.getByLabel(/^Email/)).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("e2e-results@example.com");
  });

  test("opening a newsletter confirmation link never confirms by itself (seed mode explains why)", async ({ page }) => {
    // A GET only checks the token; confirming takes the Confirm button (a POST). Seed mode has no
    // database or secret, so the link lands on the "try again later" explanation.
    await page.goto("/newsletter/confirm?token=v1.abc.def");
    await expect(page).toHaveURL(/\/newsletter\/confirmed\?status=unavailable$/);
    await expect(page.getByRole("heading", { level: 1, name: "We couldn't confirm this right now" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  for (const [name, id] of [
    ["with a featured card", GATE_PASSES_ID],
    ["with nine basic listings", GATE_FAILS_ID],
  ] as const) {
    test(`prints on one Letter page (${name})`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "page.pdf runs once, at desktop");
      await page.goto(`/quiz/results/${id}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.emulateMedia({ media: "print" });

      // Hidden in print: site header and footer, Buttons, share, newsletter. Kept: the label and the disclosure.
      await expect(page.getByRole("banner")).toBeHidden();
      await expect(page.getByRole("contentinfo")).toBeHidden();
      await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
      await expect(page.getByRole("heading", { name: "Get local career news" })).toBeHidden();
      // Public jobs (shown on screen when lib/data/gov has rows) are a list of links: not printed.
      await expect(page.getByRole("heading", { name: "Public jobs that fit" })).toBeHidden();
      await expect(page.getByRole("link", { name: DISCLOSURE, exact: true })).toBeVisible();
      await expect(page.getByText(/^Your results: .*\/quiz\/results\//)).toBeVisible();
      if (id === GATE_PASSES_ID) await expect(page.getByText("Featured employer", { exact: true })).toBeVisible();

      // Playwright's default (no margins, so the stylesheet's @page margin applies) and a browser's usual 0.5in.
      expect(await pdfPageCount(await page.pdf({ format: "Letter" }))).toBe(1);
      const margin = "0.5in";
      expect(
        await pdfPageCount(await page.pdf({ format: "Letter", margin: { top: margin, bottom: margin, left: margin, right: margin } })),
      ).toBe(1);
    });
  }
});
