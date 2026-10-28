import type { MetadataRoute } from "next";
import { site } from "@/lib/site";
import { tokenColor } from "@/lib/tokens";

/**
 * /manifest.webmanifest (SPEC 6). Colors come from brand/tokens.json through tokenColor (theme
 * color matches the theme-color meta in app/layout.tsx). Icons are the brand app icon files in
 * public/brand; sizes are the files' own (checked in app/manifest.test.ts).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: site.name,
    short_name: site.name,
    description: site.description,
    lang: "en-US",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: tokenColor("brand"),
    background_color: tokenColor("surface"),
    icons: [
      { src: "/brand/vc-careers-app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/apple-touch-icon-180.png", sizes: "180x180", type: "image/png", purpose: "any" },
      { src: "/brand/vc-careers-app-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
