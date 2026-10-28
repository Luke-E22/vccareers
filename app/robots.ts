import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";
import { buildRobots } from "@/lib/seo/sitemap";

/**
 * /robots.txt (SPEC 13.1). Production allows everything but the private routes and names the
 * sitemap; Vercel previews (VERCEL_ENV set and not "production") disallow everything.
 */
export default function robots(): MetadataRoute.Robots {
  return buildRobots({ vercelEnv: process.env.VERCEL_ENV, baseUrl: siteUrl });
}
