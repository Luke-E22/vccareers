import type { MetadataRoute } from "next";
import { deployContext } from "@/lib/deploy";
import { siteUrl } from "@/lib/env";
import { buildRobots } from "@/lib/seo/sitemap";

/**
 * /robots.txt (SPEC 13.1). Production allows everything but the private routes and names the
 * sitemap; Netlify deploy previews and branch deploys (lib/deploy.ts deployContext "preview")
 * disallow everything.
 */
export default function robots(): MetadataRoute.Robots {
  return buildRobots({ deployContext: deployContext(), baseUrl: siteUrl });
}
