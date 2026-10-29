#!/usr/bin/env node
// Preview comparison harness (SPEC section 14, Phase 1: "/styleguide matches /brand/components/*/preview.html").
//
// 1. Loads every brand/components/<Name>/preview.html at a 1100px wide viewport with the site's tokens
//    injected (the light :root block and the non-color token block from app/globals.css, the two font
//    stacks, and brand/components/bundle.css) and saves a full-page shot to .cache/visual/brand/<Name>.png.
// 2. Shoots each /styleguide section by id from a running server into .cache/visual/styleguide/<id>.png,
//    plus <id>.preview.png for the section's live copy of the preview (its [data-preview-frame]). The page is
//    shot at 1150px so each frame is 1100px wide inside, matching the preview width.
// 3. Writes .cache/visual/compare.html with the pairs side by side.
//
// Usage:  npm run visual:compare              both parts (start a server first: npx next dev -p 3401;
//                                             /styleguide is a 404 in a production build, lib/deploy.ts)
//         npm run visual:compare -- brand     brand previews only, no server needed
//         npm run visual:compare -- styleguide
// Env:    BASE_URL (default http://localhost:3401). CI uses Playwright Chromium, locally the installed Chrome.
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const brandDir = join(root, "brand", "components");
const outDir = join(root, ".cache", "visual");
const brandOut = join(outDir, "brand");
const styleguideOut = join(outDir, "styleguide");
const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3401").replace(/\/+$/, "");
/** The brand previews render edge to edge at this width. */
const VIEWPORT = { width: 1100, height: 900 };
/**
 * The styleguide frames sit inside the page gutters, so the page is shot wider: at 1150px each
 * [data-preview-frame] is 1100px wide inside, the same width the preview has, and the pairs wrap alike.
 */
const STYLEGUIDE_VIEWPORT = { width: 1150, height: 900 };

/** Styleguide section ids that are not brand components. */
const EXTRA_SECTIONS = ["layout", "type", "color"];

const args = new Set(process.argv.slice(2));
const runBrand = args.size === 0 || args.has("brand");
const runStyleguide = args.size === 0 || args.has("styleguide");

/** `CareerCard` -> `career-card`, the styleguide section id for a brand component folder. */
function sectionId(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

function brandComponents() {
  return readdirSync(brandDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(brandDir, entry.name, "preview.html")))
    .map((entry) => entry.name)
    .sort();
}

/** The token CSS the previews expect from the brand artifact host, read from app/globals.css. */
function tokenCss() {
  const css = readFileSync(join(root, "app", "globals.css"), "utf8");
  const light = css.match(/:root,\s*\[data-theme="light"\]\s*\{[^}]*\}/);
  const nonColor = css.match(/:root\s*\{[^}]*--space-1:[^}]*\}/);
  // bundle.css also uses the radius tokens, which globals.css declares in its Tailwind @theme block.
  const theme = css.match(/@theme\s*\{[^}]*\}/);
  const radii = theme ? [...theme[0].matchAll(/--radius-(?!\*)[a-z0-9-]+:\s*[^;]+;/g)].map((m) => m[0]) : [];
  if (!light || !nonColor || radii.length === 0) {
    throw new Error("app/globals.css: could not find the light :root block, the non-color tokens or the radii");
  }
  const fonts =
    ':root { --font-display: "Bricolage Grotesque", "Figtree", system-ui, sans-serif; --font-sans: "Figtree", system-ui, sans-serif; }';
  return [light[0], nonColor[0], `:root { ${radii.join(" ")} }`, fonts].join("\n");
}

/**
 * Load both families (display at 700, sans at 400 and 700) and wait for every pending face, so shots are not
 * taken in fallback faces. Returns false when a family could not be loaded (offline, blocked).
 */
async function settleFonts(page, display, sans) {
  return page.evaluate(
    async ([displayFamily, sansFamily]) => {
      void document.body.offsetHeight;
      const specs = [`700 24px ${displayFamily}`, `400 16px ${sansFamily}`, `700 16px ${sansFamily}`];
      await Promise.allSettled(specs.map((spec) => document.fonts.load(spec)));
      await document.fonts.ready;
      return specs.every((spec) => document.fonts.check(spec));
    },
    [display, sans],
  );
}

async function shootBrand(browser, tokens, bundle) {
  mkdirSync(brandOut, { recursive: true });
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  const shots = [];
  for (const name of brandComponents()) {
    const file = join(brandDir, name, "preview.html");
    await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
    await page.addStyleTag({ content: `${tokens}\n${bundle}` });
    // The previews link Google Fonts; the families are named as the injected --font-* stacks name them.
    const loaded = await settleFonts(page, '"Bricolage Grotesque"', '"Figtree"');
    if (!loaded) console.warn(`  ${name}: Google Fonts did not load; the shot uses fallback faces`);
    const path = join(brandOut, `${name}.png`);
    await page.screenshot({ path, fullPage: true });
    shots.push({ name, path });
    console.log(`  brand  ${relative(root, path)}`);
  }
  await page.close();
  return shots;
}

async function shootStyleguide(browser, ids) {
  mkdirSync(styleguideOut, { recursive: true });
  const page = await browser.newPage({ viewport: STYLEGUIDE_VIEWPORT, deviceScaleFactor: 1 });
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  const url = `${BASE_URL}/styleguide`;
  let response;
  try {
    response = await page.goto(url, { waitUntil: "load" });
  } catch (error) {
    throw new Error(`could not load ${url}. Start a server first (npx next start -p 3401). ${error.message}`);
  }
  if (!response || !response.ok()) throw new Error(`${url} answered ${response ? response.status() : "nothing"}`);
  // Not "networkidle" as the goto condition: link prefetches to routes that do not exist yet can stay open.
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  // next/font serves the faces under generated family names, so check by the CSS variables the page uses.
  const families = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return [style.getPropertyValue("--font-bricolage").trim(), style.getPropertyValue("--font-figtree").trim()];
  });
  const loaded = await settleFonts(page, families[0] || "sans-serif", families[1] || "sans-serif");
  if (!loaded) console.warn("  styleguide: the next/font faces did not report loaded");
  const frameWidth = await page.evaluate(() => document.querySelector("[data-preview-frame]")?.clientWidth ?? 0);
  if (frameWidth !== VIEWPORT.width) {
    console.warn(`  styleguide: preview frames are ${frameWidth}px wide inside, the previews ${VIEWPORT.width}px`);
  }

  const shots = [];
  for (const id of ids) {
    const section = page.locator(`section[id="${id}"]`);
    if ((await section.count()) === 0) {
      console.warn(`  styleguide: no section #${id}`);
      continue;
    }
    const path = join(styleguideOut, `${id}.png`);
    await section.screenshot({ path, animations: "disabled" });
    console.log(`  styleguide  ${relative(root, path)}`);
    const frame = section.locator("[data-preview-frame]").first();
    let previewPath = null;
    if ((await frame.count()) > 0) {
      previewPath = join(styleguideOut, `${id}.preview.png`);
      await frame.screenshot({ path: previewPath, animations: "disabled" });
      console.log(`  styleguide  ${relative(root, previewPath)}`);
    }
    shots.push({ id, path, previewPath });
  }
  await page.close();
  return shots;
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

/** A local page with each brand preview beside its styleguide frame. Colors come from the tokens. */
function writeCompare(tokens, names) {
  const rows = names
    .map((name) => {
      const id = sectionId(name);
      const brandImg = `brand/${name}.png`;
      const guideImg = `styleguide/${id}.preview.png`;
      const has = (rel) => existsSync(join(outDir, rel));
      const cell = (rel, label) =>
        has(rel)
          ? `<figure><figcaption>${escapeHtml(label)}</figcaption><img src="${rel}" alt="${escapeHtml(label)}"></figure>`
          : `<figure><figcaption>${escapeHtml(label)}</figcaption><p>Not captured</p></figure>`;
      return `<section><h2>${escapeHtml(name)}</h2><div class="pair">${cell(brandImg, `brand/components/${name}/preview.html`)}${cell(
        guideImg,
        `/styleguide#${id}`,
      )}</div></section>`;
    })
    .join("\n");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Brand preview comparison</title>
<style>
${tokens}
body { margin: 0; padding: 24px; font-family: var(--font-sans); background: var(--surface-warm); color: var(--ink); }
h1 { margin: 0 0 8px; } p.lede { margin: 0 0 24px; color: var(--ink-muted); }
section { margin: 0 0 40px; }
h2 { margin: 0 0 12px; font-size: 20px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
figure { margin: 0; background: var(--surface); border: 1px solid var(--line); padding: 8px; }
figcaption { font-size: 12px; color: var(--ink-muted); margin: 0 0 8px; }
img { display: block; max-width: 100%; height: auto; }
</style></head><body>
<h1>Brand previews beside /styleguide</h1>
<p class="lede">Left: the brand preview with tokens and bundle.css injected. Right: the styleguide's live copy. Both 1100px wide inside.</p>
${rows}
</body></html>`;
  const path = join(outDir, "compare.html");
  writeFileSync(path, html);
  console.log(`  compare  ${relative(root, path)}`);
}

async function main() {
  const tokens = tokenCss();
  const bundle = readFileSync(join(brandDir, "bundle.css"), "utf8");
  const names = brandComponents();
  const sectionIds = [...names.filter((name) => name !== "Cover").map(sectionId), ...EXTRA_SECTIONS];
  mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ channel: process.env.CI ? undefined : "chrome" });
  let failed = false;
  try {
    if (runBrand) {
      console.log(`Brand previews (${names.length})`);
      await shootBrand(browser, tokens, bundle);
    }
    if (runStyleguide) {
      console.log(`Styleguide sections from ${BASE_URL}`);
      try {
        await shootStyleguide(browser, sectionIds);
      } catch (error) {
        failed = true;
        console.error(`  styleguide: ${error.message}`);
      }
    }
  } finally {
    await browser.close();
  }
  writeCompare(tokens, names.filter((name) => name !== "Cover"));
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
