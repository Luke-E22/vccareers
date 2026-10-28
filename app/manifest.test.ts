/**
 * /manifest.webmanifest: the required fields, token colors (no hex in code), and icons that exist in
 * public/ with the sizes their files actually have.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";
import { site } from "@/lib/site";
import { tokenColor } from "@/lib/tokens";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function publicFile(src: string): string {
  return path.join(ROOT, "public", src.replace(/^\//, ""));
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: string): string {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

describe("manifest", () => {
  const m = manifest();

  it("names the app and opens the home page standalone", () => {
    expect(m.name).toBe("VC Careers");
    expect(m.short_name).toBe(site.name);
    expect((m.short_name ?? "").length).toBeLessThanOrEqual(12);
    expect(m.description).toBe(site.description);
    expect(m.start_url).toBe("/");
    expect(m.display).toBe("standalone");
  });

  it("takes its colors from the brand tokens", () => {
    expect(m.theme_color).toBe(tokenColor("brand"));
    expect(m.background_color).toBe(tokenColor("surface"));
    const source = readFileSync(path.join(ROOT, "app", "manifest.ts"), "utf8");
    expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("lists the brand app icons with the sizes of their files", () => {
    const icons = m.icons ?? [];
    expect(icons.map((i) => i.src)).toEqual([
      "/brand/vc-careers-app-icon-512.png",
      "/brand/apple-touch-icon-180.png",
      "/brand/vc-careers-app-icon.svg",
    ]);
    for (const icon of icons) {
      const file = publicFile(icon.src);
      expect(existsSync(file)).toBe(true);
      expect(icon.purpose).toBe("any");
      if (icon.type === "image/png") expect(pngSize(file)).toBe(icon.sizes);
    }
    const svg = icons.find((i) => i.type === "image/svg+xml");
    expect(svg?.sizes).toBe("any");
    expect(readFileSync(publicFile(svg?.src ?? ""), "utf8")).toMatch(/^<svg[^>]*viewBox="0 0 512 512"/);
    // A 512px icon is what install prompts and splash screens need.
    expect(icons.some((i) => i.sizes === "512x512" && i.type === "image/png")).toBe(true);
  });
});
