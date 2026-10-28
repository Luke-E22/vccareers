import { CAREER_OG_ALT, CAREER_OG_SIZE, careerOgImage } from "@/components/careers/og-image";
import { getCareerTypes } from "@/lib/data/careers";

/**
 * The same image for X cards. Without this file the root app/twitter-image.png (the default brand
 * image) would win over the career type's opengraph-image for twitter:image.
 */
export const revalidate = 600;
export const alt = CAREER_OG_ALT;
export const size = CAREER_OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await getCareerTypes()).map((ct) => ({ slug: ct.slug }));
}

type Params = { slug: string };

export default async function Image({ params }: { params: Params | Promise<Params> }) {
  const { slug } = await params;
  return careerOgImage(slug);
}
