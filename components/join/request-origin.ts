import "server-only";

import { headers } from "next/headers";
import { siteUrl } from "@/lib/env";

/**
 * The origin of the current request (https://venturacountycareers.com, a Netlify deploy preview, localhost), so
 * the checkout links point at the server that rendered the page. Falls back to lib/env siteUrl.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0]?.trim();
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return new URL(siteUrl).origin;
  const forwarded = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host) || host.endsWith(".localhost");
  const proto = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${proto}://${host}`;
}
