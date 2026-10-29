import type { MetadataRoute } from "next";
import type { DeployContext } from "@/lib/deploy";

/**
 * sitemap.xml and robots.txt rules (SPEC 13.1). Pure: app/sitemap.ts loads the data through lib/data
 * and app/robots.ts reads the deployment environment, so both are unit-tested without a server.
 */

/** Google reads at most 50,000 URLs per sitemap file; past this, split with generateSitemaps. */
export const SITEMAP_URL_LIMIT = 45_000;

/** Every static, indexable page (SPEC 6). Dynamic pages are added from the data. */
export const STATIC_SITEMAP_PATHS = [
  "/",
  "/quiz",
  "/quiz/careers",
  "/directory",
  "/directory/industries",
  "/directory/government",
  "/news",
  "/join",
  "/about",
  "/about/schools",
  "/about/featured",
  "/about/data",
  "/contact",
  "/privacy",
  "/terms",
  "/employer-terms",
] as const;

/**
 * Never in the sitemap: private, per-person, noindex or redirect-only routes. Each entry covers the
 * path itself and everything under it.
 */
export const SITEMAP_EXCLUDED_PATHS = [
  "/quiz/results",
  "/dashboard",
  "/admin",
  "/styleguide",
  "/sign-in",
  "/auth",
  "/join/checkout",
  "/join/welcome",
  "/newsletter",
  "/directory/government/search",
  "/s",
  "/api",
] as const;

/** robots.txt Disallow lines on production (SPEC 13.1 plus the private and per-person routes). */
export const ROBOTS_DISALLOW = [
  "/quiz/results/",
  "/dashboard",
  "/admin",
  "/styleguide",
  "/api/",
  "/auth/",
  "/sign-in",
  "/join/checkout",
  "/join/welcome",
  "/newsletter/",
  "/directory/government/search",
] as const;

/** True when a path (no origin, no query) is one the sitemap must leave out. */
export function isExcludedFromSitemap(path: string): boolean {
  const clean = path.split(/[?#]/)[0] || "/";
  return SITEMAP_EXCLUDED_PATHS.some((p) => clean === p || clean.startsWith(`${p}/`));
}

export interface SitemapGovAgency {
  /** The agency page, e.g. /directory/government/county-of-ventura. */
  href: string;
  /** When we last downloaded the agency's pay schedule documents (ISO instant), or null. */
  lastModified: string | null;
  /** Every class page at the agency. */
  classHrefs: readonly string[];
}

export interface SitemapNewsPost {
  slug: string;
  publishedAt: string | null;
}

/** What the sitemap lists, as lib/data returns it (published and public only). */
export interface SitemapData {
  careerTypeSlugs: readonly string[];
  /** Published, non-hidden employer profiles, basic listings included. */
  employerSlugs: readonly string[];
  industrySlugs: readonly string[];
  /** Posts the public feed shows. */
  newsPosts: readonly SitemapNewsPost[];
  /** Agencies whose catalog is available, with their class pages. */
  govAgencies: readonly SitemapGovAgency[];
}

export interface SitemapPath {
  path: string;
  /** ISO instant. */
  lastModified?: string;
}

/** An ISO instant for a valid date string; undefined for null, blank or unparseable input. */
export function toLastModified(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

/** The newest of several dates, or undefined when none is valid. */
export function latestDate(values: readonly (string | null | undefined)[]): string | undefined {
  let best: number | null = null;
  for (const v of values) {
    const iso = toLastModified(v);
    if (!iso) continue;
    const t = new Date(iso).getTime();
    if (best === null || t > best) best = t;
  }
  return best === null ? undefined : new Date(best).toISOString();
}

/** One path segment, safe in a URL and in XML (Next writes <loc> without escaping). */
function segment(slug: string): string {
  return encodeURIComponent(slug).replace(/'/g, "%27");
}

/**
 * Every path in the sitemap, in a stable order: static pages, career types, employer profiles,
 * industries, news posts, then the City and County agency and class pages. Excluded routes are
 * dropped and each path appears once (the first occurrence wins).
 */
export function sitemapPaths(data: SitemapData): SitemapPath[] {
  const newsLatest = latestDate(data.newsPosts.map((p) => p.publishedAt));
  const govLatest = latestDate(data.govAgencies.map((a) => a.lastModified));
  const out: SitemapPath[] = [];

  for (const path of STATIC_SITEMAP_PATHS) {
    if (path === "/news" && newsLatest) out.push({ path, lastModified: newsLatest });
    else if (path === "/directory/government" && govLatest) out.push({ path, lastModified: govLatest });
    else out.push({ path });
  }
  for (const slug of data.careerTypeSlugs) out.push({ path: `/quiz/careers/${segment(slug)}` });
  for (const slug of data.employerSlugs) out.push({ path: `/directory/${segment(slug)}` });
  for (const slug of data.industrySlugs) out.push({ path: `/directory/industries/${segment(slug)}` });
  for (const post of data.newsPosts) {
    const lastModified = toLastModified(post.publishedAt);
    out.push({ path: `/news/${segment(post.slug)}`, ...(lastModified ? { lastModified } : {}) });
  }
  for (const agency of data.govAgencies) {
    const lastModified = toLastModified(agency.lastModified);
    const extra = lastModified ? { lastModified } : {};
    out.push({ path: agency.href, ...extra });
    for (const href of agency.classHrefs) out.push({ path: href, ...extra });
  }

  const seen = new Set<string>();
  return out.filter((entry) => {
    if (!entry.path.startsWith("/") || isExcludedFromSitemap(entry.path) || seen.has(entry.path)) return false;
    seen.add(entry.path);
    return true;
  });
}

/** An absolute URL on the site for a root-relative path. */
export function absoluteSitemapUrl(path: string, baseUrl: string): string {
  return new URL(path, baseUrl).toString();
}

/** The sitemap Next serializes: absolute URLs, lastModified only where the data has a date. */
export function buildSitemap(data: SitemapData, baseUrl: string): MetadataRoute.Sitemap {
  return sitemapPaths(data).map(({ path, lastModified }) => ({
    url: absoluteSitemapUrl(path, baseUrl),
    ...(lastModified ? { lastModified } : {}),
  }));
}

export interface RobotsOptions {
  /** lib/deploy.ts deployContext(): "production", "preview" or "development". */
  deployContext: DeployContext;
  baseUrl: string;
}

/** True on a Netlify deploy preview or branch deploy (or a Vercel preview), where nothing should be indexed. */
export function disallowsAllRobots(deployContext: DeployContext): boolean {
  return deployContext === "preview";
}

/**
 * robots.txt: allow everything but the private routes, and point at the sitemap. Deploy previews
 * and branch deploys disallow everything so they are never indexed (Netlify also sends
 * X-Robots-Tag: noindex on deploy previews, but not on the latest deploy of a branch). Development
 * (next dev) serves the production rules, as a local next start does.
 */
export function buildRobots({ deployContext, baseUrl }: RobotsOptions): MetadataRoute.Robots {
  if (disallowsAllRobots(deployContext)) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...ROBOTS_DISALLOW] },
    sitemap: absoluteSitemapUrl("/sitemap.xml", baseUrl),
  };
}
