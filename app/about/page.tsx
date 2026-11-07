import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Database, School } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Pathway, PathwayStep } from "@/components/ui/PathwayStep";
import { ResourceRow } from "@/components/ui/ResourceRow";
import { employerListingLine } from "@/components/about/employer-listing";
import { getSiteCounts } from "@/lib/data/counts";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "Why we built a free career quiz and employer directory for Ventura County, how it works for students and employers, and who is behind it.",
  path: "/about",
});

/**
 * Startup Ventura's own site. "A nonprofit startup accelerator in the county" follows its own
 * description there (meta description, read 2026-10-28: "a 501(c)(3) nonprofit startup accelerator
 * in Ventura County").
 */
const STARTUP_VENTURA_URL = "https://startupventura.com/";

/** The employer count can change with each import; re-read it every 10 minutes like the directory pages. */
export const revalidate = 600;

/** The live employer count, or null when the read fails (the page still renders). */
async function listedEmployers(): Promise<number | null> {
  try {
    return (await getSiteCounts()).employersListed;
  } catch (err) {
    console.error(`[about] getSiteCounts: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

/**
 * /about (SPEC 6 static; SPEC 12; brand patterns.md "About"): the mission band with the founding
 * partner line, how it works for students and for employers (two columns of PathwaySteps), the
 * schools pitch in short, the disclosure and data pages, and who is behind this. No biography; the
 * one number is the live employer count: everything here is how the site works today.
 */
export default async function AboutPage() {
  const listed = await listedEmployers();
  return (
    <>
      <JsonLdScript
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "About", path: "/about" },
        ])}
      />

      <Band tone="surface" aria-labelledby="about-title">
        <div className="flex flex-col gap-6">
          <SectionHeader
            as="h1"
            id="about-title"
            eyebrow="About"
            title={
              <>
                Choose a career on purpose, and <span className="vcc-highlight">build it here</span>.
              </>
            }
            // SPEC section 1, in plain words. [CONFIRM: Luke's own voice for the mission (SPEC 12)]
            intro="Too many students in Ventura County pick a career by accident, then leave the county to find work. Employers here have a hard time finding them. We built VC Careers to connect the two: a free quiz that shows you which kinds of work fit you, and a directory of the local employers who hire for them."
            flush
          />
          <p className="type-caption text-ink-muted">
            {/* [CONFIRM: Curri founding partner wording, logo files and approval (SPEC 4, 15 item 2)] Named in text until the logo is approved. */}
            {/* "Founding partner" links to what it means (audit A3); the name links to Curri's profile. */}
            <Link href={site.foundingPartner.aboutHref} className="vcc-link inline-flex min-h-11 items-center">
              Founding partner
            </Link>
            :{" "}
            <Link href={site.foundingPartner.href} className="vcc-link inline-flex min-h-11 items-center">
              {site.foundingPartner.name}
            </Link>
          </p>
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="how-it-works-title">
        <SectionHeader
          id="how-it-works-title"
          eyebrow="How it works"
          title="One site for students and for the employers who want to meet them"
        />
        <div className="grid gap-12 md:grid-cols-2 md:gap-10">
          <section aria-labelledby="students-title" className="flex flex-col gap-6">
            <h3 id="students-title" className="type-h3 text-ink">
              How it works for students
            </h3>
            <Pathway aria-labelledby="students-title">
              <PathwayStep
                number={1}
                titleAs="h4"
                title="Take the quiz"
                body="40 quick questions about what you like and how you like to work. No account and no email."
                meta={["About 6 minutes", "Free"]}
              />
              <PathwayStep
                number={2}
                titleAs="h4"
                title="See the career types that fit you"
                body="You get your top career types, with the pay in Ventura County where it is published and how long the training takes."
              />
              <PathwayStep
                number={3}
                titleAs="h4"
                title="Meet the local employers hiring for them"
                body="See employers in the county that hire for your career types, with links to their careers pages."
              />
            </Pathway>
            <div>
              <Button href="/quiz" variant="secondary">
                Take the quiz
              </Button>
            </div>
          </section>

          <section aria-labelledby="employers-title" className="flex flex-col gap-6">
            <h3 id="employers-title" className="type-h3 text-ink">
              How it works for employers
            </h3>
            <Pathway aria-labelledby="employers-title">
              <PathwayStep
                number={1}
                titleAs="h4"
                title="Find your listing"
                body={`${employerListingLine(listed)} If yours is here, claim it. If not, join and we add you.`}
              />
              <PathwayStep
                number={2}
                titleAs="h4"
                title="Become a member"
                body="Members get a full profile and show up ahead of basic listings in quiz results when they hire for a taker's top career types."
              />
              <PathwayStep
                number={3}
                titleAs="h4"
                title="Post news and see your stats"
                body="Share openings, updates and events. Your dashboard shows profile views, quiz result appearances and clicks."
              />
            </Pathway>
            <div>
              <Button href="/join" variant="secondary">
                See membership
              </Button>
            </div>
          </section>
        </div>
      </Band>

      <Band tone="surface" aria-labelledby="schools-title">
        <SectionHeader
          id="schools-title"
          eyebrow="For Ventura County schools"
          title="One quiz, every campus, free for students and schools"
          intro="We want VC Careers to be the career tool every school in the county uses. Students need no account, and we keep nothing that points to a student."
        />
        <Callout
          variant="brand"
          icon={School}
          title="What a school gets"
          // Campus totals: lib/data/admin-ops.ts getQuizStats (schoolMonths, schoolCareerTypes).
          // [CONFIRM: how and when per-school totals are shared with a school, and a minimum count before they are]
          body="A campus link, no cost, and totals for your campus: how many students finished the quiz each month and which career types came up most. A counselor view and print packs are planned, not built yet."
          actions={
            <Button href="/about/schools" variant="primary">
              Bring VC Careers to your school
            </Button>
          }
        />
      </Band>

      <Band tone="warm" aria-labelledby="trust-title">
        <SectionHeader
          id="trust-title"
          eyebrow="How we keep it honest"
          title="What is paid, and where the numbers come from"
        />
        <ul className="grid gap-3 lg:grid-cols-2">
          <li>
            <ResourceRow
              href="/about/featured"
              icon={BadgeCheck}
              variant="highlight"
              title="How featured results work"
              meta="What employers pay for, and the rules that keep it labeled"
              action="Read"
              titleAs="h3"
            />
          </li>
          <li>
            <ResourceRow
              href="/about/data"
              icon={Database}
              title="Data and sources"
              meta="Pay, openings and interest profiles, with dates"
              action="Read"
              titleAs="h3"
            />
          </li>
        </ul>
      </Band>

      <Band tone="surface" aria-labelledby="behind-title">
        <SectionHeader id="behind-title" eyebrow="Who is behind this" title="Built in Ventura County" />
        <div className="flex max-w-measure flex-col gap-4">
          {/* [CONFIRM: exact wording of the Startup Ventura connection, the legal name and whether to name people (SPEC 12, 15 item 4)] */}
          <p className="type-body-lg text-ink">
            {site.formalName} ({site.domain}) is built in Ventura County with{" "}
            <a href={STARTUP_VENTURA_URL} className="vcc-link">
              Startup Ventura
            </a>
            , a nonprofit startup accelerator in the county.
          </p>
          <p className="type-body text-ink-muted">
            Questions, ideas or a correction? Write to us.
          </p>
          <div>
            <Button href="/contact" variant="primary">
              Contact us
            </Button>
          </div>
        </div>
      </Band>
    </>
  );
}
