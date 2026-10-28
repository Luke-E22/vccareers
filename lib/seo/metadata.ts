import type { Metadata } from "next";
import { site } from "@/lib/site";
import { siteUrl } from "@/lib/env";

/**
 * Unique titles, descriptions and canonical URLs for every page (SPEC 13.1). The root layout sets
 * the "%s | VC Careers" title template and the default OG image (app/opengraph-image.png).
 */
export interface PageMeta {
  title: string;
  description: string;
  /** Path beginning with "/", used for the canonical URL and og:url. */
  path: string;
  noindex?: boolean;
  /**
   * Absolute or root-relative image URL. Omit for the brand image. Pass false when the route has its
   * own opengraph-image and twitter-image files: config images would override them.
   */
  image?: string | false;
  type?: "website" | "article" | "profile";
}

/** The brand share image (app/opengraph-image.png). A page that sets openGraph replaces the inherited one. */
export const DEFAULT_OG_IMAGE = { url: "/opengraph-image.png", width: 1200, height: 630, alt: `${site.name}: ${site.tagline}` };

/** The brand X card image (app/twitter-image.png). */
export const DEFAULT_TWITTER_IMAGE = "/twitter-image.png";

export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl).toString();
}

export function pageMetadata({ title, description, path, noindex, image, type = "website" }: PageMeta): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${title} | ${site.name}`,
      description,
      url: path,
      siteName: site.name,
      type,
      // Routes with their own opengraph-image file override this (file metadata wins).
      ...(image === false ? {} : { images: image ? [{ url: image }] : [DEFAULT_OG_IMAGE] }),
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | ${site.name}`,
      description,
      ...(image === false ? {} : { images: [image || DEFAULT_TWITTER_IMAGE] }),
    },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}
