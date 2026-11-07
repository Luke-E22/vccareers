/**
 * Where this build runs, asked one way everywhere: the Stripe live-key guard, demo mode,
 * robots.txt and the pre-launch noindex switch, the /styleguide gate, the site URL, the client IP
 * header and analytics. Hosting is Netlify (Luke,
 * 2026-10-28; SPEC 5 said Vercel). Vercel's variables still work as a fallback, so the app stays
 * host-agnostic. Pure and free of server-only imports: middleware (a Netlify Edge Function), route
 * handlers, Server Components and client components all use it.
 *
 * Netlify sets CONTEXT, URL and DEPLOY_PRIME_URL during the build only; its functions and edge
 * functions do not see CONTEXT or DEPLOY_PRIME_URL at runtime. next.config.ts copies the three
 * into VCC_NETLIFY_CONTEXT, VCC_NETLIFY_URL and VCC_NETLIFY_DEPLOY_PRIME_URL through `env`, which
 * Next writes into every bundle (server, edge and client) at build time. Each Netlify deploy is a
 * build of its own, so the copied values are right for that deploy. Off Netlify they are "".
 * readDeployEnv() therefore reads each variable as a literal `process.env.NAME`, the only form
 * Next replaces.
 *
 * SEARCH_INDEXING is our own build-time switch (searchIndexingAllowed); next.config.ts copies the
 * build's value into the bundles as VCC_SEARCH_INDEXING the same way.
 *
 * [CONFIRM: on the first Netlify deploy preview, /robots.txt is "Disallow: /", pages send
 * X-Robots-Tag: noindex, nofollow and /styleguide renders; on production before launch the same
 * noindex rules and a /styleguide 404; on production after launch (SEARCH_INDEXING=on, redeployed)
 * robots.txt names the sitemap and no page sends X-Robots-Tag]
 */

/** production: the live site. preview: Netlify deploy previews and branch deploys. development: next dev and the like. */
export type DeployContext = "production" | "preview" | "development";

export type DeployHost = "netlify" | "vercel";

export interface DeployTarget {
  context: DeployContext;
  /** The host that named the context, or null when it came from NODE_ENV (next dev, next start, CI). */
  host: DeployHost | null;
}

/** The variables the helpers read. Netlify's names, as at build time. */
export interface DeployEnv {
  /** Netlify: production, deploy-preview, branch-deploy, preview-server or dev. */
  CONTEXT?: string;
  /** Netlify: the site's main address (the primary custom domain once one is set), on every deploy. */
  URL?: string;
  /** Netlify: this deploy's own address (deploy-preview-12--site.netlify.app, branch--site.netlify.app). */
  DEPLOY_PRIME_URL?: string;
  /** Vercel fallback: production, preview or development. */
  VERCEL_ENV?: string;
  /** Vercel fallback: this deployment's host name, without a scheme. */
  VERCEL_URL?: string;
  NODE_ENV?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  /** Our pre-launch switch: "on" lets search engines index production (searchIndexingAllowed). Build time. */
  SEARCH_INDEXING?: string;
}

/** The canonical origin, used by a production build that has no other URL. */
export const CANONICAL_SITE_URL = "https://venturacountycareers.com";

/** The dev server (package.json `dev`), used outside production when nothing else is set. */
export const DEV_SITE_URL = "http://localhost:3400";

const NETLIFY_CONTEXTS: Readonly<Record<string, DeployContext>> = {
  production: "production",
  "deploy-preview": "preview",
  "branch-deploy": "preview",
  "preview-server": "preview",
  dev: "development",
};

const VERCEL_ENVS: Readonly<Record<string, DeployContext>> = {
  production: "production",
  preview: "preview",
  development: "development",
};

function clean(value: string | undefined | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * This process's deploy variables. The VCC_NETLIFY_* copies come first (written in at build time,
 * so they also hold at runtime); Netlify's own names are read directly only while NETLIFY is
 * "true" (during the Netlify build itself), so a stray CONTEXT or URL in a local shell changes
 * nothing. SEARCH_INDEXING likewise prefers the VCC_SEARCH_INDEXING copy ("on" or "off").
 */
export function readDeployEnv(): DeployEnv {
  const netlifyBuild = process.env.NETLIFY === "true";
  return {
    CONTEXT: clean(process.env.VCC_NETLIFY_CONTEXT) ?? (netlifyBuild ? clean(process.env.CONTEXT) : undefined),
    URL: clean(process.env.VCC_NETLIFY_URL) ?? (netlifyBuild ? clean(process.env.URL) : undefined),
    DEPLOY_PRIME_URL: clean(process.env.VCC_NETLIFY_DEPLOY_PRIME_URL) ?? (netlifyBuild ? clean(process.env.DEPLOY_PRIME_URL) : undefined),
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    // The build's value, written in by next.config.ts; the variable itself only in next.config.ts and tests.
    SEARCH_INDEXING: clean(process.env.VCC_SEARCH_INDEXING) ?? clean(process.env.SEARCH_INDEXING),
  };
}

/**
 * The deploy context and the host that named it. Netlify's CONTEXT first (an unknown value counts
 * as a preview, so it never gets production's privileges), then VERCEL_ENV, then NODE_ENV: a
 * production build with no host context (next start, CI) is "production", anything else
 * "development".
 */
export function deployTarget(env: DeployEnv = readDeployEnv()): DeployTarget {
  const netlify = clean(env.CONTEXT);
  if (netlify) return { context: NETLIFY_CONTEXTS[netlify] ?? "preview", host: "netlify" };
  const vercel = clean(env.VERCEL_ENV);
  if (vercel) return { context: VERCEL_ENVS[vercel] ?? "preview", host: "vercel" };
  return { context: clean(env.NODE_ENV) === "production" ? "production" : "development", host: null };
}

/** "production", "preview" or "development" (see deployTarget). */
export function deployContext(env: DeployEnv = readDeployEnv()): DeployContext {
  return deployTarget(env).context;
}

/**
 * True only on a host's production deployment (Netlify CONTEXT=production, or VERCEL_ENV=production).
 * A production build run locally or in CI (next start) is not one. Live Stripe keys need this, and
 * demo mode never runs where it holds.
 */
export function isProductionDeployment(env: DeployEnv = readDeployEnv()): boolean {
  const target = deployTarget(env);
  return target.context === "production" && target.host !== null;
}

/**
 * The pre-launch switch: may search engines index this build? Only when the deploy context is
 * production AND SEARCH_INDEXING is "on" (exactly; "true", "1" or "ON" do not count). Otherwise
 * (deploy previews, branch deploys, next dev, and production until launch) next.config.ts sends
 * X-Robots-Tag: noindex, nofollow on every path and app/robots.ts serves Disallow: / with no
 * sitemap line.
 *
 * A production build with no host (next start, CI) follows the same flag: it is never public, so
 * there the flag only picks which rules the e2e run checks (CI sets it).
 *
 * robots.txt is prerendered and next.config.ts headers are fixed when the build runs, so
 * SEARCH_INDEXING is a build-time variable: on Netlify set it for the Production context only, with
 * the Builds scope, at launch, then redeploy. Removing it (and redeploying) turns noindex back on.
 */
export function searchIndexingAllowed(env: DeployEnv = readDeployEnv()): boolean {
  return deployContext(env) === "production" && clean(env.SEARCH_INDEXING) === "on";
}

/** Dev-only pages (/styleguide): shown in development and on previews, a 404 in production. */
export function showsDevOnlyPages(context: DeployContext = deployContext()): boolean {
  return context === "development" || context === "preview";
}

/** The origin of an absolute http(s) URL, or undefined. */
function httpOrigin(value: string | undefined): string | undefined {
  const raw = clean(value);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

/** Loopback and local-only host names, which a public site URL must never name. */
function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    host === "[::]" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)
  );
}

/** True for an https origin on a public host name (not localhost or a loopback address). */
function isPublicHttpsOrigin(origin: string): boolean {
  const url = new URL(origin);
  return url.protocol === "https:" && !isLocalHostname(url.hostname);
}

/** True for Netlify's default *.netlify.app address. */
function isNetlifyAppOrigin(origin: string): boolean {
  return new URL(origin).hostname.toLowerCase().endsWith(".netlify.app");
}

/** https://<host> for a bare host name (VERCEL_URL), or undefined. */
function hostOrigin(host: string | undefined): string | undefined {
  const raw = clean(host);
  return raw && /^[a-z0-9.-]+$/i.test(raw) ? `https://${raw}` : undefined;
}

/**
 * The address the host gives this deploy: Netlify's URL in production and DEPLOY_PRIME_URL on a
 * preview (never URL there, which is production's address), or https://VERCEL_URL on a Vercel
 * preview. Undefined otherwise (development, Vercel production, no host).
 */
export function deployUrlFromEnv(env: DeployEnv = readDeployEnv()): string | undefined {
  const target = deployTarget(env);
  if (target.host === "netlify") {
    if (target.context === "production") return httpOrigin(env.URL);
    if (target.context === "preview") return httpOrigin(env.DEPLOY_PRIME_URL);
    return undefined;
  }
  if (target.host === "vercel" && target.context !== "production") return hostOrigin(env.VERCEL_URL);
  return undefined;
}

/**
 * The site's origin for canonicals, the sitemap, robots.txt, OG and JSON-LD URLs and email links.
 *
 * - A host's preview (Netlify deploy preview or branch deploy, Vercel preview): the deploy's own
 *   address first (deployUrlFromEnv), then NEXT_PUBLIC_SITE_URL, then the dev server. Netlify gives
 *   a new variable the same value in every context by default, so a NEXT_PUBLIC_SITE_URL meant for
 *   production must not send a preview's magic links and emails to production.
 * - A host's production deployment: NEXT_PUBLIC_SITE_URL only when it is https on a public host
 *   (an http or localhost value, such as the .env.example one, is ignored), else Netlify's URL
 *   when it is a custom domain, else https://venturacountycareers.com (CANONICAL_SITE_URL), never the
 *   *.netlify.app address (Netlify's URL is that until the custom domain is primary and a redeploy
 *   picks it up).
 * - Anywhere else (next dev, netlify dev, next start, CI): NEXT_PUBLIC_SITE_URL when it is an
 *   http(s) URL, else https://venturacountycareers.com in a production build and the dev server otherwise.
 *
 * Always an origin (scheme, host and port, no path or trailing slash).
 */
export function siteUrlFromEnv(env: DeployEnv = readDeployEnv()): string {
  const target = deployTarget(env);
  const explicit = httpOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (target.host !== null && target.context === "preview") return deployUrlFromEnv(env) ?? explicit ?? DEV_SITE_URL;
  if (target.host !== null && target.context === "production") {
    if (explicit && isPublicHttpsOrigin(explicit)) return explicit;
    const own = deployUrlFromEnv(env);
    if (own && isPublicHttpsOrigin(own) && !isNetlifyAppOrigin(own)) return own;
    return CANONICAL_SITE_URL;
  }
  return explicit ?? (target.context === "production" ? CANONICAL_SITE_URL : DEV_SITE_URL);
}

/**
 * The origin that auth emails (magic links) and Stripe return URLs must use whatever Host header
 * the request carries, or undefined to let lib/auth/config.ts resolveOrigin use the request's own
 * host. On a host's production deployment it is siteUrlFromEnv() (the checked NEXT_PUBLIC_SITE_URL,
 * else the canonical domain). Everywhere else (deploy previews, branch deploys, next dev, next
 * start, CI) the request's own host comes first, because the sign-in PKCE cookie lives on the host
 * the visitor is using. The sign-in action and /join/checkout both use it (lib/env pinnedSiteUrl).
 */
export function pinnedSiteUrlFromEnv(env: DeployEnv = readDeployEnv()): string | undefined {
  return isProductionDeployment(env) ? siteUrlFromEnv(env) : undefined;
}
