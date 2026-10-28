import { employerOgImage } from "@/components/directory/ProfileOgImage";
import { employerProfileParams } from "@/components/directory/ProfileStaticParams";

// The same image as opengraph-image.tsx, so X cards show the employer and not the site default
// (app/twitter-image.png would otherwise apply to every profile).
export const alt = "An employer hiring in Ventura County, on VC Careers";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 600;

export async function generateStaticParams() {
  return employerProfileParams();
}

type Params = { slug: string };

export default async function Image({ params }: { params: Params | Promise<Params> }) {
  const { slug } = await params;
  return employerOgImage(slug);
}
