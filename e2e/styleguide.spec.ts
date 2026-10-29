import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * /styleguide renders in development and on Netlify deploy previews and branch deploys, and is a
 * 404 in production (lib/deploy.ts showsDevOnlyPages), which includes a local production build
 * (next start, as CI runs). So the page checks run against next dev (E2E_DEV=1), and a production
 * build checks the 404 instead.
 */
const DEV_SERVER = Boolean(process.env.E2E_DEV);

test("styleguide is a 404 in a production build", async ({ page }) => {
  test.skip(DEV_SERVER, "next dev shows the styleguide");
  const response = await page.goto("/styleguide");
  expect(response?.status()).toBe(404);
});

/** One section per brand component folder, plus the foundations. */
const SECTION_IDS = [
  "button",
  "tag",
  "career-card",
  "quiz-option",
  "likert-scale",
  "search-input",
  "pathway-step",
  "resource-row",
  "callout",
  "employer-card",
  "news-card",
  "pricing-tier",
  "layout",
  "type",
  "color",
] as const;

/** The live (not inert) examples the focus test tabs to. */
const FOCUS_TARGETS = {
  button: "#button [data-preview-frame] button.vcc-btn",
  filterTag: "#tag [data-preview-frame] button.vcc-tag--filter",
  quizOption: '#quiz-option [data-preview-frame] [role="radio"]',
  fieldInput: "#search-input [data-preview-frame] .vcc-field__input",
} as const;

type FocusKind = keyof typeof FOCUS_TARGETS;

type FocusProbe = {
  kind: FocusKind;
  label: string;
  focusVisible: boolean;
  boxShadow: string;
  outline: string;
  /** How the focus ring is drawn: the two-ring box shadow, the equivalent outline, or not at all. */
  ring: "box-shadow" | "outline" | null;
};

test.describe("styleguide page (next dev)", () => {
  test.skip(!DEV_SERVER, "the styleguide is a 404 in a production build; run with E2E_DEV=1");

  test.beforeEach(async ({ page }) => {
    // Transitions off, so computed styles are final the moment focus lands.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/styleguide");
  });

  test("styleguide renders every section and is not indexed", async ({ page }) => {
    await expect(page.getByRole("heading", { level: 1, name: "Styleguide" })).toBeVisible();
    await expect(page.getByText("Sample content from the brand previews.")).toBeVisible();
    for (const id of SECTION_IDS) {
      const section = page.locator(`section[id="${id}"]`);
      await expect(section, `section #${id}`).toHaveCount(1);
      await expect(section.locator(`[id="${id}-title"]`), `heading of #${id}`).toBeVisible();
    }
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("styleguide has no axe violations", async ({ page }) => {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const violations = results.violations.map((violation) => ({
      id: violation.id,
      help: violation.help,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
    expect(violations).toEqual([]);
  });

  test("tabbing shows a visible focus ring on a Button, a filter Tag, a quiz option and a field input", async ({ page }) => {
    const found: Partial<Record<FocusKind, FocusProbe>> = {};
    const wanted = Object.keys(FOCUS_TARGETS).length;

    for (let press = 0; press < 400 && Object.keys(found).length < wanted; press++) {
      await page.keyboard.press("Tab");
      const probe = await page.evaluate((targets): FocusProbe | null => {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement)) return null;
        const match = Object.entries(targets).find(([, selector]) => el.matches(selector));
        if (!match) return null;

        // Resolve --focus to the rgb() string computed styles use.
        const swatch = document.createElement("span");
        swatch.style.color = "var(--focus)";
        document.body.append(swatch);
        const focusColor = getComputedStyle(swatch).color;
        swatch.remove();

        const style = getComputedStyle(el);
        const shadowRing = style.boxShadow.includes(focusColor) && style.boxShadow.includes("0px 0px 0px 4px");
        const outlineRing =
          style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2 && style.outlineColor === focusColor;
        return {
          kind: match[0] as FocusProbe["kind"],
          label: (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").trim().slice(0, 60),
          focusVisible: el.matches(":focus-visible"),
          boxShadow: style.boxShadow,
          outline: `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
          ring: shadowRing ? "box-shadow" : outlineRing ? "outline" : null,
        };
      }, FOCUS_TARGETS);
      if (probe && !found[probe.kind]) found[probe.kind] = probe;
    }

    for (const kind of Object.keys(FOCUS_TARGETS) as FocusKind[]) {
      const probe = found[kind];
      expect(probe, `Tab reaches a ${kind}`).toBeDefined();
      expect(probe?.focusVisible, `${kind} matches :focus-visible`).toBe(true);
      expect(probe?.ring, `${kind} focus ring (${JSON.stringify(probe)})`).not.toBeNull();
    }

    // The two-ring box shadow (0 0 0 2px surface, 0 0 0 4px focus) on the plain controls.
    expect(found.button?.ring).toBe("box-shadow");
    expect(found.filterTag?.ring).toBe("box-shadow");
    expect(found.fieldInput?.ring).toBe("box-shadow");
    // Tab lands on the selected quiz tile (roving tabindex), whose box-shadow is the shadow-pop lift, so its
    // ring is the same-geometry outline from components/ui/QuizOption.tsx (radioFocusRing).
    expect(["box-shadow", "outline"]).toContain(found.quizOption?.ring);
  });
});
