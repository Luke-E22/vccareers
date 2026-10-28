import { CAREER_OG_ALT, CAREER_OG_SIZE, careerOgImage } from "@/components/careers/og-image";
import { getCareerTypes } from "@/lib/data/careers";

/** Career type OG image (SPEC 13.2), rebuilt with the page (ISR). */
export const revalidate = 600;
export const alt = CAREER_OG_ALT;
export const size = CAREER_OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return (await getCareerTypes()).map((ct) => ({ slug: ct.slug }));
}

/** Next 15 passes params as an object; Next 16 passes a Promise. Awaiting covers both. */
type Params = { slug: string };

export default async function Image({ params }: { params: Params | Promise<Params> }) {
  const { slug } = await params;
  return careerOgImage(slug);
}
