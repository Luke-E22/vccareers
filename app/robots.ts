import type { MetadataRoute } from "next";
import { searchIndexingAllowed } from "@/lib/deploy";
import { siteUrl } from "@/lib/env";
import { buildRobots } from "@/lib/seo/sitemap";

/**
 * /robots.txt (SPEC 13.1), prerendered at build. Production after launch (lib/deploy.ts
 * searchIndexingAllowed: SEARCH_INDEXING=on at build) allows everything but the private routes and
 * names the sitemap; everything else, including production before launch and every Netlify deploy
 * preview and branch deploy, disallows everything. next.config.ts makes the same decision for the
 * X-Robots-Tag header.
 */
export default function robots(): MetadataRoute.Robots {
  return buildRobots({ indexingAllowed: searchIndexingAllowed(), baseUrl: siteUrl });
}
