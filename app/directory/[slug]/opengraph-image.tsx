import { employerOgImage } from "@/components/directory/ProfileOgImage";
import { employerProfileParams } from "@/components/directory/ProfileStaticParams";

// Next reads these exports statically, so they are literals here (EMPLOYER_OG_SIZE matches).
export const alt = "An employer hiring in Ventura County, on VC Careers";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 600;

export async function generateStaticParams() {
  return employerProfileParams();
}

type Params = { slug: string };

/** The employer profile's Open Graph image (SPEC 13.2). */
export default async function Image({ params }: { params: Params | Promise<Params> }) {
  const { slug } = await params;
  return employerOgImage(slug);
}
