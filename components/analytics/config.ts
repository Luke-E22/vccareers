import { deployContext, type DeployContext } from "@/lib/deploy";

/**
 * Which analytics provider runs, if any (SPEC 13.4). Plausible: cookieless, no persistent
 * identifiers, custom events with properties, works on any host. It runs only when
 * NEXT_PUBLIC_PLAUSIBLE_DOMAIN is set and this is production (lib/deploy.ts), so local dev, e2e,
 * Netlify deploy previews and branch deploys load no analytics script and send nothing. Without
 * the variable every track() call is a no-op.
 *
 * NEXT_PUBLIC_PLAUSIBLE_SRC overrides the script URL, for example to serve it through a Netlify
 * proxy rule on our own domain (plausible.io/docs/proxy/guides/netlify); the script then posts to
 * /api/event on the script's origin. It must be an https URL or a root-relative path.
 *
 * Both values are NEXT_PUBLIC_, so Next writes them into the bundles at build time: set them in
 * the Netlify UI for the Production context with the Builds scope, then redeploy.
 *
 * [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify (custom properties
 * need its Business plan); Netlify Analytics has no custom events and sees full URLs]
 */

/** The manual-pageview build of Plausible's script: we send each page view with the scrubbed URL. */
export const PLAUSIBLE_DEFAULT_SRC = "https://plausible.io/js/script.manual.js";

export interface PlausibleConfig {
  provider: "plausible";
  /** The site as registered in Plausible (data-domain), for example vccareer.com. */
  domain: string;
  src: string;
}

/** null: no analytics (the no-op). */
export type AnalyticsConfig = PlausibleConfig | null;

/** Pure: the config for these values, or null. */
export function resolveAnalyticsConfig({
  plausibleDomain,
  plausibleSrc,
  context,
}: {
  plausibleDomain: string | undefined;
  plausibleSrc: string | undefined;
  context: DeployContext;
}): AnalyticsConfig {
  const domain = plausibleDomain?.trim().toLowerCase();
  // A host name, or Plausible's comma-separated list of them.
  if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+(,[a-z0-9-]+(\.[a-z0-9-]+)+)*$/.test(domain)) return null;
  if (context !== "production") return null;
  const src = plausibleSrc?.trim();
  const usable = src && (/^https:\/\/[^\s"'<>]+$/.test(src) || /^\/[^/\s"'<>][^\s"'<>]*$/.test(src));
  return { provider: "plausible", domain, src: usable ? src : PLAUSIBLE_DEFAULT_SRC };
}

/**
 * The config for this build. Literal process.env reads, so Next writes the values in at build time
 * and the server layout and client components agree.
 */
export function analyticsConfig(): AnalyticsConfig {
  return resolveAnalyticsConfig({
    plausibleDomain: process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN,
    plausibleSrc: process.env.NEXT_PUBLIC_PLAUSIBLE_SRC,
    context: deployContext(),
  });
}

export function analyticsEnabled(): boolean {
  return analyticsConfig() !== null;
}
