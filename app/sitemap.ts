import type { MetadataRoute } from "next";
import { getCareerTypes } from "@/lib/data/careers";
import { getPublishedEmployerSlugs } from "@/lib/data/employers";
import { getGovAgencies, getGovClasses } from "@/lib/data/gov";
import { getIndustries } from "@/lib/data/industries";
import { getNewsPosts } from "@/lib/data/news";
import { MAX_PER_PAGE } from "@/lib/data/shared";
import { siteUrl } from "@/lib/env";
import { SITEMAP_URL_LIMIT, buildSitemap, latestDate, type SitemapData, type SitemapNewsPost } from "@/lib/seo/sitemap";

/**
 * /sitemap.xml (SPEC 13.1): every static page, career type, public employer profile (basic listings
 * included), industry, news post the feed shows, and the City and County agency and class pages.
 * Rebuilt hourly so new listings and posts appear without a deploy.
 *
 * About 1,700 URLs today (400 employers expected at launch). If the count ever passes
 * SITEMAP_URL_LIMIT, split it with generateSitemaps and update the Sitemap line in app/robots.ts.
 */
export const revalidate = 3600;

/** "Load more" style guard: never page the feed forever if a backend misreports its total. */
const NEWS_MAX_PAGES = 200;

async function allNewsPosts(): Promise<SitemapNewsPost[]> {
  const out: SitemapNewsPost[] = [];
  for (let page = 1; page <= NEWS_MAX_PAGES; page++) {
    const { items, total } = await getNewsPosts({ page, perPage: MAX_PER_PAGE });
    out.push(...items.map((p) => ({ slug: p.slug, publishedAt: p.published_at || null })));
    if (items.length === 0 || out.length >= total) break;
  }
  return out;
}

/** The sitemap's data from lib/data (seed JSON without Supabase, the public views with it). */
async function loadSitemapData(): Promise<SitemapData> {
  const [careerTypes, employerSlugs, industries, newsPosts, agencies] = await Promise.all([
    getCareerTypes(),
    getPublishedEmployerSlugs(),
    getIndustries(),
    allNewsPosts(),
    getGovAgencies(),
  ]);
  const available = agencies.filter((a) => a.available);
  const govAgencies = await Promise.all(
    available.map(async (agency) => ({
      href: agency.href,
      lastModified: latestDate(agency.sourceDocuments.map((d) => d.retrievedAt)) ?? null,
      classHrefs: (await getGovClasses(agency.slug)).map((c) => c.href),
    })),
  );
  return {
    careerTypeSlugs: careerTypes.map((ct) => ct.slug),
    employerSlugs,
    industrySlugs: industries.map((i) => i.slug),
    newsPosts,
    govAgencies,
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = buildSitemap(await loadSitemapData(), siteUrl);
  if (entries.length > SITEMAP_URL_LIMIT) {
    console.error(`sitemap.xml has ${entries.length} URLs, over ${SITEMAP_URL_LIMIT}: split it with generateSitemaps.`);
  }
  return entries;
}
