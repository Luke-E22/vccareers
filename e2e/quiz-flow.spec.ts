import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { BLOCKS, LIKERT_LABELS, QUESTIONS, type Question } from "../lib/quiz/questions";

/**
 * The quiz flow (SPEC 8.1, Phase 3): keyboard-only completion, refresh, Back, interstitials and
 * school attribution. Runs on the mobile and desktop projects.
 */
const STORAGE_KEY = "vcc-quiz-v1";
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

function headingName(q: Question): string {
  return q.kind === "likert" ? q.statement : q.prompt;
}

function questionHeading(page: Page, index: number) {
  return page.getByRole("heading", { level: 2, name: headingName(QUESTIONS[index]!), exact: true });
}

function interstitialHeading(page: Page, blockIndex: number) {
  return page.getByRole("heading", { level: 2, name: BLOCKS[blockIndex]!.interstitial!, exact: true });
}

/**
 * A question ignores answers for its first 300ms (QuestionScreen ANSWER_GUARD_MS, audit Q18), then
 * marks its screen with data-answers-ready. Wait for that before answering by key or arrow.
 */
async function answersReady(page: Page, index: number) {
  await expect(page.locator("[data-answers-ready]").filter({ has: questionHeading(page, index) })).toHaveCount(1);
}

function likertRadio(page: Page, value: number) {
  const label = LIKERT_LABELS[value - 1]!;
  return page.getByRole("radio", { name: `${value}, ${label}`, exact: true });
}

/**
 * Navigates and waits for a good response. Under next dev, a route can answer 404 for a moment
 * while it recompiles (other work edits files in this checkout), so a failed load is retried.
 */
async function open(page: Page, path: string) {
  await expect(async () => {
    const response = await page.goto(path);
    expect(response?.status() ?? 0).toBeLessThan(400);
  }).toPass({ timeout: 90_000 });
}

async function reload(page: Page) {
  await expect(async () => {
    const response = await page.reload();
    expect(response?.status() ?? 0).toBeLessThan(400);
  }).toPass({ timeout: 90_000 });
}

/**
 * The flow sets data-quiz-ready once it has hydrated and resumed any saved progress. Under next dev,
 * a page loaded while the server recompiles can stay unhydrated, so reload (saved progress
 * survives a reload) and wait again.
 */
async function waitForQuiz(page: Page) {
  const ready = page.locator("[data-quiz-ready]");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await ready.waitFor({ state: "attached", timeout: 25_000 });
      return;
    } catch {
      await reload(page);
    }
  }
  await ready.waitFor({ state: "attached", timeout: 25_000 });
}

/** Opens /quiz and presses Enter on Start. */
async function startQuiz(page: Page) {
  await open(page, "/quiz");
  await waitForQuiz(page);
  const start = page.getByRole("button", { name: "Start", exact: true });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(questionHeading(page, 0)).toBeFocused();
}

/** Saves progress the way the flow does, then reloads so the flow resumes there. */
async function resumeAt(page: Page, answers: Record<number, number | string>, screen: number) {
  await open(page, "/quiz");
  await page.evaluate(([key, value]) => window.sessionStorage.setItem(key!, value!), [STORAGE_KEY, JSON.stringify({ answers, screen })]);
  await reload(page);
  await waitForQuiz(page);
}

function neutralAnswers(upTo: number): Record<number, number | string> {
  const answers: Record<number, number | string> = {};
  for (const q of QUESTIONS.filter((x) => x.id <= upTo)) answers[q.id] = q.kind === "likert" ? 3 : q.options[0]!.key;
  return answers;
}

// next dev compiles routes on first use; give each test room.
test.describe.configure({ timeout: 150_000 });

test.describe("quiz flow", () => {
  test("keyboard only: all 40 questions end on a results URL", async ({ page }) => {
    test.setTimeout(240_000);
    await startQuiz(page);
    const expected: string[] = [];

    for (let i = 0; i < QUESTIONS.length; i++) {
      const q = QUESTIONS[i]!;
      await expect(questionHeading(page, i)).toBeFocused();
      await expect(page.getByText(`Question ${i + 1} of 40`, { exact: true })).toBeVisible();
      await answersReady(page, i);

      // Likert: digits 1 to 5. Choice: letters on even questions, digits (1 = A) on odd ones.
      let key: string;
      if (q.kind === "likert") {
        key = String((i % 5) + 1);
        expected.push(key);
      } else {
        const option = q.options[i % q.options.length]!;
        key = i % 2 === 0 ? option.key.toLowerCase() : String(q.options.indexOf(option) + 1);
        expected.push(option.key);
      }
      await page.keyboard.press(key);

      const next = QUESTIONS[i + 1];
      if (next && next.block !== q.block) {
        const blockIndex = BLOCKS.findIndex((b) => b.id === next.block);
        await expect(interstitialHeading(page, blockIndex)).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Keep going", exact: true })).toBeFocused();
        await page.keyboard.press("Enter");
      }
    }

    await page.waitForURL(/\/quiz\/results\/[^/?#]+$/, { timeout: 60_000 });
    const id = new URL(page.url()).pathname.split("/").pop()!;
    expect(id).toMatch(/^(l1-[1-5]{32}[A-E]{8}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
    // In seed mode the local id carries the answers: every key landed on its own question.
    if (id.startsWith("l1-")) expect(id).toBe(`l1-${expected.join("")}`);
    expect(await page.evaluate((key) => window.sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });

  test("refresh mid-quiz keeps the question and the answers", async ({ page }) => {
    await startQuiz(page);
    const picks = [4, 2, 5, 1, 3];
    for (let i = 0; i < picks.length; i++) {
      await expect(questionHeading(page, i)).toBeFocused();
      await answersReady(page, i);
      await page.keyboard.press(String(picks[i]));
    }
    await expect(questionHeading(page, 5)).toBeVisible();

    await reload(page);
    await waitForQuiz(page);
    await expect(questionHeading(page, 5)).toBeVisible();
    await expect(page.getByText("Question 6 of 40", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "6");

    for (let i = picks.length - 1; i >= 0; i--) {
      await page.getByRole("button", { name: "Back", exact: true }).click();
      await expect(questionHeading(page, i)).toBeFocused();
      await expect(likertRadio(page, picks[i]!)).toHaveAttribute("aria-checked", "true");
    }
  });

  test("Back returns to the previous answer", async ({ page }) => {
    await startQuiz(page);
    await answersReady(page, 0);
    await page.keyboard.press("2");
    await expect(questionHeading(page, 1)).toBeFocused();
    await answersReady(page, 1);
    await page.keyboard.press("4");
    await expect(questionHeading(page, 2)).toBeFocused();

    // Keyboard to Back: heading, then the scale's one tab stop, then Back.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Back", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(questionHeading(page, 1)).toBeFocused();
    await expect(likertRadio(page, 4)).toHaveAttribute("aria-checked", "true");

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(questionHeading(page, 0)).toBeFocused();
    await expect(likertRadio(page, 2)).toHaveAttribute("aria-checked", "true");

    // Changing an answer moves on and keeps the later answer.
    await answersReady(page, 0);
    await page.keyboard.press("5");
    await expect(questionHeading(page, 1)).toBeFocused();
    await expect(likertRadio(page, 4)).toHaveAttribute("aria-checked", "true");

    // Back from question 1 is the intro.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Find careers that fit you" })).toBeFocused();
  });

  test("arrow keys move the selection without moving on; Enter confirms", async ({ page }) => {
    await startQuiz(page);
    await answersReady(page, 0);
    await page.keyboard.press("Tab");
    await expect(likertRadio(page, 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(likertRadio(page, 3)).toHaveAttribute("aria-checked", "true");
    await page.waitForTimeout(600);
    await expect(questionHeading(page, 0)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(questionHeading(page, 1)).toBeFocused();
  });

  test("interstitials appear between blocks", async ({ page }) => {
    // Screens: questions 1 to 24 are 0 to 23, the first interstitial is 24, questions 25 to 32 are 25 to 32.
    await resumeAt(page, neutralAnswers(23), 23);
    await expect(questionHeading(page, 23)).toBeVisible();
    await answersReady(page, 23);
    await page.keyboard.press("3");
    await expect(interstitialHeading(page, 1)).toBeFocused();
    await expect(page.getByText("Part 2 of 3", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(questionHeading(page, 23)).toBeFocused();
    await answersReady(page, 23);
    await page.keyboard.press("3");
    await expect(interstitialHeading(page, 1)).toBeFocused();
    await page.getByRole("button", { name: "Keep going", exact: true }).click();
    await expect(questionHeading(page, 24)).toBeFocused();
    await expect(page.getByText("Work style", { exact: true })).toBeVisible();
    // Back from the first question of a block skips the interstitial.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(questionHeading(page, 23)).toBeFocused();

    await resumeAt(page, neutralAnswers(31), 32);
    await expect(questionHeading(page, 31)).toBeVisible();
    await answersReady(page, 31);
    await page.keyboard.press("4");
    await expect(interstitialHeading(page, 2)).toBeFocused();
    await page.getByRole("button", { name: "Keep going", exact: true }).click();
    await expect(questionHeading(page, 32)).toBeFocused();
    await expect(page.getByRole("radiogroup", { name: headingName(QUESTIONS[32]!) })).toBeVisible();
    await expect(page.getByText("Practical", { exact: true })).toBeVisible();
  });

  test("the intro says what you get and links privacy; a double tap on Start answers nothing", async ({ page }) => {
    await open(page, "/quiz");
    await waitForQuiz(page);
    await expect(
      page.getByText("You'll see your top 3 career types, what they pay in Ventura County, and local employers who hire for them.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByTestId("quiz-privacy-caption")).toHaveText(
      "We never ask your name. Your results get their own link you can share with a counselor.",
    );
    await expect(page.getByRole("link", { name: "We never ask your name", exact: true })).toHaveAttribute("href", "/privacy");

    // A double tap: Start, then option 3 of question 1 one frame later, as soon as it has rendered.
    const secondTapLanded = await page.evaluate(async () => {
      const start = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Start");
      start?.click();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const option = document.querySelector<HTMLButtonElement>('[role="radio"][aria-label="3, Maybe"]');
      option?.click();
      return option !== null;
    });
    expect(secondTapLanded).toBe(true);
    await expect(questionHeading(page, 0)).toBeVisible();
    await expect(page.getByText("How does this sound?", { exact: true })).toBeVisible();
    await page.waitForTimeout(700);
    await expect(questionHeading(page, 0)).toBeVisible();
    await expect(page.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);

    // After the guard, the same tap answers and moves on. Work style statements have no stem.
    await answersReady(page, 0);
    await likertRadio(page, 3).click();
    await expect(questionHeading(page, 1)).toBeFocused();
    await expect(page.getByText("How does this sound?", { exact: true })).toBeVisible();
    await resumeAt(page, neutralAnswers(24), 25);
    await expect(questionHeading(page, 24)).toBeVisible();
    await expect(page.getByText("How does this sound?", { exact: true })).toHaveCount(0);
  });

  test("quiz screens have no axe violations", async ({ page }) => {
    await open(page, "/quiz");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations).toEqual([]);

    await startQuiz(page);
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations).toEqual([]);

    await resumeAt(page, neutralAnswers(23), 23);
    await expect(questionHeading(page, 23)).toBeVisible();
    await answersReady(page, 23);
    await page.keyboard.press("3");
    await expect(interstitialHeading(page, 1)).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations).toEqual([]);

    await resumeAt(page, neutralAnswers(32), 34);
    await expect(questionHeading(page, 32)).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations).toEqual([]);
  });
});

test.describe("school attribution", () => {
  test("/s/unknown-code redirects to /quiz without a school caption", async ({ page, context }) => {
    await open(page, "/s/unknown-code");
    const url = new URL(page.url());
    expect(url.pathname).toBe("/quiz");
    expect(url.search).toBe("");
    await expect(page.getByRole("heading", { level: 1, name: "Find careers that fit you" })).toBeVisible();
    await expect(page.getByText(/Taking this for/)).toHaveCount(0);
    expect((await context.cookies()).some((c) => c.name === "vcc_school")).toBe(false);
  });

  test("an unknown ?school= or cookie shows no caption", async ({ page, context, baseURL }) => {
    await open(page, "/quiz?school=unknown-code");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    await expect(page.getByText(/Taking this for/)).toHaveCount(0);

    await context.addCookies([{ name: "vcc_school", value: "unknown-code", url: baseURL! }]);
    await open(page, "/quiz");
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
    await expect(page.getByText(/Taking this for/)).toHaveCount(0);
  });
});
