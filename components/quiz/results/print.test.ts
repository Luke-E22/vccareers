import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RESULTS_ROOT_CLASS, displayUrl, printSourceLine, resultsPath } from "./print";

describe("resultsPath", () => {
  it("builds the results path and encodes the id", () => {
    expect(resultsPath("l1-1234")).toBe("/quiz/results/l1-1234");
    expect(resultsPath("a b/c")).toBe("/quiz/results/a%20b%2Fc");
  });
});

describe("displayUrl", () => {
  it("drops the scheme, www and a trailing slash", () => {
    expect(displayUrl("https://www.venturacountycareers.com/quiz/results/x/")).toBe("venturacountycareers.com/quiz/results/x");
    expect(displayUrl("http://localhost:3400/quiz/results/x")).toBe("localhost:3400/quiz/results/x");
  });
});

describe("printSourceLine", () => {
  it("prints the link, and the date only for a stored session", () => {
    const url = "https://venturacountycareers.com/quiz/results/3f2a9c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b";
    expect(printSourceLine({ url, createdAt: null })).toBe(
      "Your results: venturacountycareers.com/quiz/results/3f2a9c1e-8b7d-4e6f-9a0b-1c2d3e4f5a6b",
    );
    // 2026-10-28T06:30Z is still Oct 27 in Ventura County.
    expect(printSourceLine({ url, createdAt: "2026-10-28T06:30:00Z" })).toMatch(/5a6b · Taken Oct 27, 2026$/);
    expect(printSourceLine({ url, createdAt: "not a date" })).not.toMatch(/Taken/);
  });
});

describe("results-print.css", () => {
  const css = readFileSync(path.join(__dirname, "results-print.css"), "utf8");
  const printBlock = css.slice(css.indexOf("@media print"));

  it("scopes every rule to the results root", () => {
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((chunk) => chunk.split("{")[0]?.trim() ?? "")
      .filter((s) => s && !s.startsWith("@") && !/^(size|margin):/.test(s));
    for (const group of selectors) {
      for (const selector of group.split(",").map((s) => s.trim().replace(/^@media print\s*\{?\s*/, ""))) {
        if (selector === "" || selector.startsWith("@page")) continue;
        expect(selector, selector).toContain(`.${RESULTS_ROOT_CLASS}`);
      }
    }
  });

  it("prints on US Letter and hides the header, footer, Buttons, share band, public jobs band and newsletter", () => {
    expect(printBlock).toMatch(/@page\s*\{[^}]*size:\s*letter/);
    for (const hidden of ["> header", "> footer", ".vcc-btn", ".results-band--share", ".results-band--public", '[data-print="hide"]']) {
      expect(printBlock).toContain(hidden);
    }
  });

  it("uses tokens, never raw colors", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });
});
