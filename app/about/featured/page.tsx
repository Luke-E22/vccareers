import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { FEATURED_EMPLOYER_LABEL } from "@/components/ui/EmployerCard";
import { Tag } from "@/components/ui/Tag";
import { FeaturedList } from "@/components/about/FeaturedList";
import { schoolSessionRule, slugFromProfileHref, toFeaturedListItems } from "@/components/about/featured";
import { addOnTierList } from "@/components/join/join-model";
import { getCareerTypes } from "@/lib/data/careers";
import { getActiveFeaturedPlacements } from "@/lib/data/employers";
import { env } from "@/lib/env";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "How featured results work",
  description:
    "Some employers pay to be featured in VC Careers quiz results. How it works, the rules that keep it labeled and fit to you, and who is featured now.",
  path: "/about/featured",
});

/** SPEC 9.2: the disclosure lists current featured employers, so it re-reads them every 10 minutes. */
export const revalidate = 600;

interface Rule {
  title: string;
  body: ReactNode;
}

/**
 * /about/featured (SPEC 9.2 "Disclosure", 9.4, 9.5): how featured results work in plain words, then
 * every active featured employer, read from getActiveFeaturedPlacements (never typed here), each
 * linking to its profile. Every results page links here.
 */
export default async function FeaturedPage() {
  const [placements, careerTypes] = await Promise.all([getActiveFeaturedPlacements(), getCareerTypes()]);
  const titles = new Map(careerTypes.map((ct) => [ct.slug, ct.title]));
  const items = toFeaturedListItems(placements, titles, slugFromProfileHref(site.foundingPartner.href));

  const rules: Rule[] = [
    {
      title: "Who can buy it",
      // [CONFIRM: which tiers can buy the featured add-on (SPEC 10.1, 15 item 1)]
      body: `Employers who are members on the ${addOnTierList()} tiers can add a featured placement. Being a member does not make an employer featured.`,
    },
    {
      title: "Only when it fits you",
      body: "A featured employer shows up only when it hires for one of your top five career types. If it does not fit you, you never see it.",
    },
    {
      title: "Always labeled",
      body: (
        <>
          The card always carries this label, exactly: <Tag variant="highlight">{FEATURED_EMPLOYER_LABEL}</Tag>
        </>
      ),
    },
    {
      title: "One at most",
      body: "A results page shows one featured employer at most. It comes first in the employers section, never in your career matches.",
    },
    {
      title: "Never ranked as a match",
      body: "Your career types come from your answers and public job data, never from who pays. A featured employer is never shown as one of your matches.",
    },
    {
      title: "Taking turns",
      body: "When more than one featured employer fits, they take turns. Each results page shows one of them at most.",
    },
    {
      title: "How the other employers are ordered",
      // SPEC 9.1, lib/quiz/featured.ts orderResultEmployers.
      body: "Below the featured card come members, then basic listings. In each group, employers with a site in your part of the county come first if you told us where you live, then employers that hire for more of your career types.",
    },
    {
      title: "School sessions",
      body: schoolSessionRule(env.FEATURED_IN_SCHOOL_SESSIONS),
    },
    {
      title: "What we count",
      body: "We record which featured employer a results page showed, so we can count appearances and clicks. A quiz session has no name, email or other way to tell who took it.",
    },
  ];

  return (
    <>
      <JsonLdScript
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "About", path: "/about" },
          { name: "How featured results work", path: "/about/featured" },
        ])}
      />

      <Band tone="surface" aria-labelledby="featured-title">
        <SectionHeader
          as="h1"
          id="featured-title"
          eyebrow="About"
          title={
            <>
              How <span className="vcc-highlight">featured results</span> work
            </>
          }
          intro="Some employers pay to be featured in quiz results. Here is exactly how that works, so you can always tell what is paid."
          flush
        />
      </Band>

      <Band tone="warm" aria-labelledby="rules-title">
        <SectionHeader id="rules-title" eyebrow="The rules" title="What featured means on VC Careers" />
        <dl className="grid gap-x-10 gap-y-6 md:grid-cols-2" data-testid="featured-rules">
          {rules.map((rule) => (
            <div key={rule.title} className="flex max-w-measure flex-col gap-1">
              <dt className="type-h4 text-ink">{rule.title}</dt>
              <dd className="type-body text-ink">{rule.body}</dd>
            </div>
          ))}
        </dl>
      </Band>

      <Band tone="surface" aria-labelledby="current-title">
        <SectionHeader
          id="current-title"
          eyebrow="Right now"
          title="Featured employers right now"
          intro="This list comes straight from our records and refreshes on its own every 10 minutes."
        />
        <FeaturedList items={items} />
      </Band>

      <Band tone="warm" aria-labelledby="employers-featured-title">
        <SectionHeader
          id="employers-featured-title"
          eyebrow="For employers"
          title="Want to reach students who fit?"
          intro="Featured placement is an add-on to membership. You only appear for the career types you hire for."
          action={
            <Button href="/join" variant="secondary">
              See membership
            </Button>
          }
          flush
        />
      </Band>
    </>
  );
}
