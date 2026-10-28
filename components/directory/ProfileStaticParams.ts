import { getPublishedEmployerSlugs } from "@/lib/data/employers";

/**
 * Static segments under /directory that win over /directory/[slug]: an employer with one of these
 * slugs could never be reached, so the profile route skips them (and a build never tries to
 * prerender a path another route owns). `government` is the City and County build's section.
 */
export const RESERVED_DIRECTORY_SLUGS: ReadonlySet<string> = new Set(["industries", "government"]);

/** generateStaticParams for the profile page and its social images: every public employer. */
export async function employerProfileParams(): Promise<{ slug: string }[]> {
  const slugs = await getPublishedEmployerSlugs();
  return slugs.filter((slug) => !RESERVED_DIRECTORY_SLUGS.has(slug)).map((slug) => ({ slug }));
}
