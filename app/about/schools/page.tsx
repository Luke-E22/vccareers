import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ClipboardList } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Pathway, PathwayStep } from "@/components/ui/PathwayStep";
import { SchoolInquiry } from "@/components/about/SchoolInquiry";
import { COUNTY_BODIES } from "@/components/about/bodies";
import { schoolSessionRule } from "@/components/about/featured";
import { COUNTY_PROPOSAL_PATH, hasCountyProposal } from "@/components/about/proposal";
import { env } from "@/lib/env";
import { SCHOOL_COOKIE_MAX_AGE } from "@/lib/quiz/school-code";
import { breadcrumbs } from "@/lib/seo/jsonld";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { pageMetadata } from "@/lib/seo/metadata";
import { site } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "For Ventura County schools",
  description:
    "Make VC Careers the free career quiz on every Ventura County campus: a campus link, totals for your school, no student accounts and no personal information.",
  path: "/about/schools",
});

/*
 * /about/schools (SPEC 6 "static + form", SPEC 12, SPEC 9.5). Static: the County proposal check
 * (public/county-proposal.pdf) and the FEATURED_IN_SCHOOL_SESSIONS rule are read when the page is
 * built. The form posts to a Server Action, which needs no dynamic render.
 *
 * [CONFIRM: attorney review of SPEC 9.5 (SOPIPA, COPPA) before this page goes live (SPEC 9.5, 15 item 3)]
 * [CONFIRM: who to name publicly on this page; only bodies are named today (SPEC 12, 15 item 9)]
 */

const LIST = "flex max-w-measure list-disc flex-col gap-3 pl-6 marker:text-ink-muted";

function cookieDays(): number {
  return Math.round(SCHOOL_COOKIE_MAX_AGE / (60 * 60 * 24));
}

export default function SchoolsPage() {
  const proposal = hasCountyProposal();
  const featuredInSchoolSessions = env.FEATURED_IN_SCHOOL_SESSIONS;

  return (
    <>
      <JsonLdScript
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "About", path: "/about" },
          { name: "For schools", path: "/about/schools" },
        ])}
      />

      <Band tone="surface" aria-labelledby="schools-title">
        <div className="flex flex-col gap-8">
          <SectionHeader
            as="h1"
            id="schools-title"
            eyebrow="For Ventura County schools"
            title={
              <>
                One free career quiz for <span className="vcc-highlight">every campus in the county</span>.
              </>
            }
            intro="We want VC Careers to be the standard career tool in every Ventura County school: one quiz, every campus, free for students and schools. Students get careers that fit them, real local pay and the employers here who hire for them."
            flush
          />
          <SchoolInquiry
            secondary={
              proposal ? (
                <Button href={COUNTY_PROPOSAL_PATH} variant="secondary" external icon={ArrowUpRight} target="_blank">
                  Read the County proposal
                </Button>
              ) : (
                // [CONFIRM: Luke writes the County proposal PDF from the SPEC 12 outline (SPEC 15 item 9)]
                <p className="type-caption text-ink-muted" data-testid="proposal-pending">
                  The County proposal is being written.
                </p>
              )
            }
          />
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="problem-title">
        <SectionHeader
          id="problem-title"
          eyebrow="The problem"
          title="Students choose by accident, then leave"
          intro="Most students pick a career without seeing what is out there. Many leave Ventura County to find work, while employers here look for people to hire. A short, honest quiz that names local jobs, local pay and local programs can change that."
          flush
        />
      </Band>

      <Band tone="surface" aria-labelledby="school-gets-title">
        <SectionHeader id="school-gets-title" eyebrow="For your campus" title="What your school gets" />
        <div className="flex flex-col gap-8">
          <ul className={`${LIST} type-body text-ink`}>
            <li>
              <strong>A campus link.</strong> Students start at {site.domain}/s/your-code, and their quizzes count
              toward your campus.
            </li>
            <li>
              {/* Built: /admin/quiz "Sessions per school code" and "Top career types per campus" (lib/data/admin-ops.ts).
                  [CONFIRM: how and when per-school totals are shared with a school, and a minimum count before they are] */}
              <strong>Totals for your campus.</strong> How many students finished the quiz each month and which career
              types came up most. Never anything about one student.
            </li>
            <li>
              <strong>Zero cost.</strong> Free for students and for schools.
            </li>
            <li>
              <strong>No student accounts and no personal information.</strong> Students never sign up, and the
              quiz never asks for a name or email.
            </li>
          </ul>
          <Callout
            variant="brand"
            icon={ClipboardList}
            title="Planned, not built yet"
            body="A counselor results view and printable packs for each campus are planned. They are not built yet."
          />
        </div>
      </Band>

      <Band tone="warm" aria-labelledby="county-gets-title">
        <SectionHeader
          id="county-gets-title"
          eyebrow="For the County and VCOE"
          title="What the County and VCOE get"
          intro="The same totals across the county, by district and by campus, and a direct line from classrooms to the employers who hire here."
        />
        <div className="flex flex-col gap-8">
          <ul className={`${LIST} type-body text-ink`}>
            {/* Built: /admin/quiz "Top career types per district", from each school code's district. */}
            <li>County-wide interest totals by district: which career types students lean toward, never who.</li>
            <li>A direct pipeline from classrooms to local employers, public and private.</li>
            <li>A standard every campus can adopt in a semester, with no accounts to set up.</li>
          </ul>
          <div className="flex flex-col gap-4">
            <h3 className="type-h4 text-ink">Who we are asking</h3>
            <ul className="grid gap-3 md:grid-cols-3" data-testid="county-bodies">
              {COUNTY_BODIES.map((body) => (
                <li key={body.url} className="flex flex-col gap-2 rounded-lg border-thin border-line bg-surface-raised p-5">
                  <a href={body.url} className="vcc-link type-body inline-flex min-h-11 items-center font-bold">
                    {body.name}
                    {body.short ? ` (${body.short})` : ""}
                  </a>
                  <p className="type-body-sm text-ink-muted">{body.ask}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Band>

      <Band tone="surface" aria-labelledby="ask-title">
        <SectionHeader id="ask-title" eyebrow="What we ask" title="Three steps to a county standard" />
        <Pathway aria-labelledby="ask-title" layout="columns">
          <PathwayStep
            number={1}
            title="A letter of support"
            body="A short letter from the Board of Supervisors and the Workforce Development Board that backs one career quiz for every campus."
          />
          {/* [CONFIRM: how and when per-school totals are shared with a school, and a minimum count before they are] */}
          <PathwayStep number={2} title="A spring pilot with 5 campuses" body="Five schools use their campus links for a semester. We share the totals with each school." />
          <PathwayStep
            number={3}
            title="Adoption as a VCOE-recommended tool"
            body="After the pilot, VCOE recommends VC Careers to every district in the county."
          />
        </Pathway>
      </Band>

      <Band tone="warm" aria-labelledby="privacy-title">
        <SectionHeader
          id="privacy-title"
          eyebrow="Privacy"
          title="Built so a district can sign off"
          intro="Students use VC Careers without telling us who they are."
        />
        <ul className={`${LIST} type-body text-ink`} data-testid="school-privacy">
          <li>
            <strong>No accounts.</strong> Students never sign up or sign in.
          </li>
          <li>
            <strong>No identifiers.</strong> A quiz session keeps the answers, the results and the school code. It has no
            name, no email, no IP address and no browser details.
          </li>
          <li>
            <strong>A school code is a campus, not a person.</strong> The campus link saves only the code in a cookie
            for {cookieDays()} days, so the quiz knows which school it is.
          </li>
          <li>
            {/* SPEC 9.5 says "never sold or shared"; the privacy page names the companies that run the site for us,
                so this says the same. [CONFIRM: attorney review of the privacy posture (SPEC 13.6, 15 item 3)] */}
            <strong>Never sold.</strong> Student data is never sold. Only the companies that run the site for us handle it.
          </li>
          <li>
            <strong>Paid placement is always labeled.</strong> Featured employers carry the label Featured employer and
            appear only when they hire for one of the student&apos;s top career types.{" "}
            {schoolSessionRule(featuredInSchoolSessions)}{" "}
            <Link href="/about/featured" className="vcc-link">
              How featured results work
            </Link>
          </li>
        </ul>
        <p className="type-body-sm mt-6 max-w-measure text-ink-muted">
          Read our <Link href="/privacy" className="vcc-link">privacy policy</Link> for the details.
        </p>
      </Band>
    </>
  );
}
