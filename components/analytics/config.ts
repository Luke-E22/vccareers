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
 * /api/event on the script's origin. Only Plausible's manual build is accepted: script.manual.js
 * on https://plausible.io, or a same-origin path ending in /script.manual.js (the proxy). Any other
 * script (the newer per-site pa-*.js, script.js, another host) would record the raw page address
 * or count page views on its own, past the scrubber, so another value turns analytics off and
 * logs once.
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
  /** The site as registered in Plausible (data-domain), for example venturacountycareers.com. */
  domain: string;
  src: string;
}

/** null: no analytics (the no-op). */
export type AnalyticsConfig = PlausibleConfig | null;

/** One path of plain segments (none starting with a dot, so no "." or ".."), ending in the manual script. */
const MANUAL_SCRIPT_PATH = /^\/(?:[A-Za-z0-9_~-][A-Za-z0-9._~-]*\/)*script\.manual\.js$/;

/**
 * The script URL to load for a NEXT_PUBLIC_PLAUSIBLE_SRC override, or null when it is not
 * Plausible's manual script: https://plausible.io/.../script.manual.js (no port, credentials,
 * query or hash), or a root-relative same-origin path ending in /script.manual.js.
 */
export function acceptedPlausibleSrc(src: string): string | null {
  const value = src.trim();
  if (value.startsWith("/")) return MANUAL_SCRIPT_PATH.test(value) ? value : null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const plain = url.protocol === "https:" && url.hostname === "plausible.io" && !url.port && !url.username && !url.password;
  // Compare against the raw value too, so a query or hash with nothing after it ("?", "#") is refused.
  if (!plain || url.search || url.hash || /[?#]/.test(value) || !MANUAL_SCRIPT_PATH.test(url.pathname)) return null;
  return url.href;
}

/** Pure: the config for these values, or null. `warn` hears why a script override was refused. */
export function resolveAnalyticsConfig({
  plausibleDomain,
  plausibleSrc,
  context,
  warn,
}: {
  plausibleDomain: string | undefined;
  plausibleSrc: string | undefined;
  context: DeployContext;
  warn?: (message: string) => void;
}): AnalyticsConfig {
  const domain = plausibleDomain?.trim().toLowerCase();
  // A host name, or Plausible's comma-separated list of them.
  if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+(,[a-z0-9-]+(\.[a-z0-9-]+)+)*$/.test(domain)) return null;
  if (context !== "production") return null;
  const override = plausibleSrc?.trim();
  if (!override) return { provider: "plausible", domain, src: PLAUSIBLE_DEFAULT_SRC };
  const src = acceptedPlausibleSrc(override);
  if (!src) {
    warn?.(
      "[analytics] NEXT_PUBLIC_PLAUSIBLE_SRC is not Plausible's script.manual.js (on https://plausible.io or a same-origin path), so analytics is off",
    );
    return null;
  }
  return { provider: "plausible", domain, src };
}

let warnedSrc = false;

function warnOnce(message: string): void {
  if (warnedSrc) return;
  warnedSrc = true;
  console.warn(message);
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
    warn: warnOnce,
  });
}

export function analyticsEnabled(): boolean {
  return analyticsConfig() !== null;
}
