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
  /** Absolute or root-relative image URL; omit to use the route's opengraph-image or the default. */
  image?: string;
  type?: "website" | "article" | "profile";
}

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
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: { card: "summary_large_image", title: `${title} | ${site.name}`, description },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}
