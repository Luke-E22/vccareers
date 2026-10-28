import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import tokens from "@/brand/tokens.json";
import { tokenColor } from "./tokens";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]),
  );
}

describe("design tokens", () => {
  const light = block(':root,\n[data-theme="light"]');
  const dark = block('[data-theme="dark"] {');

  it.each(tokens.color.tokens.map((t) => [t.name, t.value] as const))(
    "globals.css matches brand/tokens.json for %s",
    (name, value) => {
      expect(light[name]?.toLowerCase()).toBe(value.light.toLowerCase());
      expect(dark[name]?.toLowerCase()).toBe(value.dark.toLowerCase());
    },
  );

  it.each(tokens.shadow.tokens.map((t) => [t.name, t.value] as const))("shadow %s matches", (name, value) => {
    expect(light[name]).toBe(value.light);
    expect(dark[name]).toBe(value.dark);
  });

  it("tokenColor reads tokens.json", () => {
    expect(tokenColor("brand")).toBe(light.brand);
    expect(tokenColor("surface-ink", "dark")).toBe(dark["surface-ink"]);
  });
});
