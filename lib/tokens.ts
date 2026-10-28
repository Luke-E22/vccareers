import tokens from "@/brand/tokens.json";

/**
 * Token values for places CSS variables cannot reach (next/og images, the web manifest, the
 * theme-color meta). Read from brand/tokens.json so no hex is typed outside app/globals.css.
 */
type Theme = "light" | "dark";

const byName = new Map(tokens.color.tokens.map((t) => [t.name, t.value]));

export type ColorToken = (typeof tokens.color.tokens)[number]["name"];

export function tokenColor(name: ColorToken, theme: Theme = "light"): string {
  const value = byName.get(name);
  if (!value) throw new Error(`Unknown color token: ${name}`);
  return value[theme];
}
