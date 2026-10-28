import type { Metadata } from "next";
import { DEFAULT_OG_IMAGE, DEFAULT_TWITTER_IMAGE, pageMetadata, type PageMeta } from "@/lib/seo/metadata";

/** The brand social images; pageMetadata now adds them itself (lib/seo/metadata.ts). */
export const DIRECTORY_DEFAULT_OG_IMAGE = DEFAULT_OG_IMAGE;
export const DIRECTORY_DEFAULT_TWITTER_IMAGE = DEFAULT_TWITTER_IMAGE;

/**
 * pageMetadata plus the brand OG and X images (SPEC 13.2 "Default elsewhere: the brand OG image").
 * A page's own openGraph object replaces the root layout's, which drops the file-based
 * app/opengraph-image.png, so the directory index and industry pages name it here. Employer profiles
 * do not use this: their route-level opengraph-image.tsx and twitter-image.tsx win.
 * Once lib/seo/metadata.ts pageMetadata adds these defaults itself, callers can use it directly.
 */
export function directoryPageMetadata(meta: PageMeta): Metadata {
  const base = pageMetadata(meta);
  return {
    ...base,
    openGraph: { ...base.openGraph, images: base.openGraph?.images ?? [DIRECTORY_DEFAULT_OG_IMAGE] },
    twitter: { ...base.twitter, images: base.twitter?.images ?? [DIRECTORY_DEFAULT_TWITTER_IMAGE] },
  };
}
