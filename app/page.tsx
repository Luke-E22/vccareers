import type { Metadata } from "next";
import { bandTone, homeBands } from "@/components/home/bands";
import { HomeClosingCta } from "@/components/home/HomeClosingCta";
import { HomeEmployers } from "@/components/home/HomeEmployers";
import { HomeGovernment } from "@/components/home/HomeGovernment";
import { HomeHero } from "@/components/home/HomeHero";
import { HomeNews } from "@/components/home/HomeNews";
import { HomeSchools } from "@/components/home/HomeSchools";
import { HowItWorks } from "@/components/home/HowItWorks";
import { loadHomeData } from "@/components/home/home-data";
import { countsAsOf, homeStatTiles } from "@/components/home/stat-tiles";
import { siteOrganization } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";

/** ISR: the counts, employers and news change through the day; ten minutes is fresh enough. */
export const revalidate = 600;

const HOME_TITLE = "Careers in Ventura County: quiz and local employers";

export const metadata: Metadata = {
  ...pageMetadata({
    title: HOME_TITLE,
    description:
      "Find careers in Ventura County. Take a free career quiz, see what each job takes, and meet the local employers and public agencies that hire for it.",
    path: "/",
  }),
  // The layout's "%s | VC Careers" template applies to child segments only, not to "/" itself.
  title: { absolute: `${HOME_TITLE} | ${site.name}` },
};

/**
 * Home (SPEC 6 and 14 Phase 6; brand patterns.md "Home"): hero with live stat tiles, how it works,
 * employers, City and County careers, latest news (only once there is a post, audit Q14/G9), the
 * schools pitch and the closing CTA strip for employers. The footer comes from the root layout.
 */
export default async function HomePage() {
  const data = await loadHomeData();
  const tiles = homeStatTiles(data.counts);
  const hasNews = data.news.length > 0;
  const bands = homeBands({ news: hasNews });

  return (
    <>
      <JsonLdScript data={siteOrganization()} />
      <HomeHero tiles={tiles} asOf={countsAsOf()} />
      <HowItWorks tone={bandTone("how-it-works", bands)} />
      <HomeEmployers tone={bandTone("employers", bands)} employers={data.employers} />
      <HomeGovernment tone={bandTone("city-and-county", bands)} agencies={data.agencies} starters={data.starters} />
      {hasNews ? <HomeNews tone={bandTone("latest-news", bands)} posts={data.news} /> : null}
      <HomeSchools tone={bandTone("schools", bands)} />
      <HomeClosingCta />
    </>
  );
}
