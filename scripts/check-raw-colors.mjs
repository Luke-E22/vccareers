#!/usr/bin/env node
// SPEC section 5: a no-raw-colors grep in `npm run check`. Hex, rgb() and hsl() colors may only
// appear in app/globals.css (and brand/, which is read-only reference). Everything else uses tokens.
// SVG files are scanned too; app/icon.svg is brand/assets/Logos/favicon.svg copied unchanged, a logo asset
// whose fills are the brand colors by definition, so it is allowlisted by name.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const scanDirs = ["app", "components", "lib", "styles", "scripts", "e2e"];
const allow = new Set(["app/globals.css", "scripts/check-raw-colors.mjs", "app/icon.svg"]);
const exts = new Set([".ts", ".tsx", ".css", ".mjs", ".js", ".jsx", ".svg"]);
const patterns = [
  { name: "hex color", re: /(?<![\w&/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { name: "rgb()/hsl() color", re: /\b(?:rgba?|hsla?)\(\s*\d/g },
];

function* walk(dir) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (exts.has(extname(full))) yield full;
  }
}

const problems = [];
for (const dir of scanDirs) {
  for (const file of walk(join(root, dir))) {
    const rel = relative(root, file);
    if (allow.has(rel)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      for (const { name, re } of patterns) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) problems.push(`${rel}:${i + 1}  ${name} "${m[0]}"`);
      }
    });
  }
}

if (problems.length) {
  console.error(`no-raw-colors: ${problems.length} raw color value(s) outside app/globals.css. Use a token.\n`);
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("no-raw-colors: clean");
