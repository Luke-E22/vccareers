import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { CareerCard } from "@/components/ui/CareerCard";
import { EmployerCard } from "@/components/ui/EmployerCard";
import { NewsletterForm } from "@/components/forms/NewsletterForm";
import { PublicJobs } from "@/components/careers/PublicJobs";
import { FeaturedEmployerCard } from "@/components/quiz/results/FeaturedEmployerCard";
import { JumpLinks } from "@/components/quiz/results/JumpLinks";
import { MoreCareers } from "@/components/quiz/results/MoreCareers";
import { RetakeButton } from "@/components/quiz/results/RetakeButton";
import { ShareCallout } from "@/components/quiz/results/ShareCallout";
import {
  FEATURED_DISCLOSURE,
  FEATURED_DISCLOSURE_HREF,
  FEATURED_NOTE,
  FEATURED_NOTE_LINK,
  NO_EMPLOYERS,
  RESULTS_ANCHORS,
  resultsJumpLinks,
} from "@/components/quiz/results/copy";
import { loadResults } from "@/components/quiz/results/load";
import { printSourceLine, RESULTS_ROOT_CLASS, resultsPath } from "@/components/quiz/results/print";
import { absoluteUrl, pageMetadata } from "@/lib/seo/metadata";
import "@/components/quiz/results/results-print.css";

/**
 * Quiz results (SPEC 6, 8.1, 9; brand patterns.md "Quiz" results). Server-rendered per request
 * from the stored session, shareable by its URL, and never indexed. Career type matches come
 * first; employers, with the one labeled featured card, are a separate section after them.
 *
 * Order (audit Q8): the top three cards, employers, public jobs, then "3 more to explore" as a
 * compact list, then Share, Print and Retake, so on a phone the employers and Share are not below
 * six tall cards. Jump links under the results sentence reach each of those sections.
 */
export const dynamic = "force-dynamic";

type Params = { sessionId: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { sessionId } = await params;
  return {
    ...pageMetadata({
      title: "Your quiz results",
      description: "Your top career types from the VC Careers quiz, and the Ventura County employers hiring for them.",
      path: resultsPath(sessionId),
      noindex: true,
    }),
    // Results are personal: never indexed, followed, cached or shown in search, whoever shares the link.
    robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  };
}

/** Band grounds alternate surface and warm, never two warm in a row (brand patterns.md "Band rhythm"). */
function toneAt(index: number): BandTone {
  return index % 2 === 0 ? "surface" : "warm";
}

export default async function QuizResultsPage({ params }: { params: Promise<Params> }) {
  const { sessionId } = await params;
  const loaded = await loadResults(sessionId);
  if (!loaded) notFound();
  const { view, publicJobs } = loaded;
  const hasEmployers = view.featured !== null || view.employers.length > 0;
  const showPublicJobs = publicJobs.length > 0;
  const jumpLinks = resultsJumpLinks({ publicJobs: showPublicJobs });
  let band = 0;

  return (
    <div className={RESULTS_ROOT_CLASS}>
      <Band tone={toneAt(band++)} aria-labelledby="results-heading" className="results-band">
        <div className="results-head mb-8 flex max-w-measure flex-col gap-4 md:mb-10">
          <p className="type-eyebrow text-brand-deep">Your quiz results</p>
          <h1 id="results-heading" className="type-display-lg text-ink">
            Your <span className="vcc-highlight">top career types</span>
          </h1>
          <p className="type-body-lg text-ink-muted">
            {view.sentence} {view.copy.intro}
          </p>
          <JumpLinks links={jumpLinks} />
        </div>
        <ul className="results-grid results-grid--top grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" aria-label="Top career types">
          {view.top.map(({ slug, ...card }) => (
            <li key={slug} className="flex">
              {/* h2: the cards sit directly under the page h1. */}
              <CareerCard {...card} headingLevel={2} className="w-full" />
            </li>
          ))}
        </ul>
        <p className="type-body-sm mt-6 text-ink-muted">Pay figures are Ventura County medians. Each career page lists its sources.</p>
      </Band>

      <Band
        id={RESULTS_ANCHORS.employers}
        tone={toneAt(band++)}
        aria-labelledby="employers-heading"
        className="results-band"
      >
        <SectionHeader
          id="employers-heading"
          eyebrow="Hiring here"
          title="Employers hiring for these here"
          intro={
            hasEmployers ? (
              <>
                {view.copy.employersIntro}
                {view.featured ? (
                  // Audit Q10: which card is paid, and why, before the reader reaches it. The disclosure
                  // still ends the page. Part of the intro, so print drops it with the intro.
                  <span className="results-featured-note type-body-sm mt-3 block">
                    {FEATURED_NOTE}
                    <Link href={FEATURED_DISCLOSURE_HREF} className="vcc-link flex min-h-11 w-fit items-center">
                      {FEATURED_NOTE_LINK}
                    </Link>
                  </span>
                ) : null}
              </>
            ) : (
              NO_EMPLOYERS
            )
          }
          action={
            // The label names a career type, so it may wrap on a phone (vcc-btn never wraps by default).
            <Button href={view.directoryHref} variant="ghost" data-print="hide" className="h-auto py-2 text-left whitespace-normal">
              {view.directoryLabel}
            </Button>
          }
        />
        {hasEmployers ? (
          <ul className="results-grid results-grid--employers grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-3" aria-label="Employers">
            {view.featured ? (
              <li key={view.featured.slug} className="flex">
                <FeaturedEmployerCard slug={view.featured.slug} {...view.featured.card} className="w-full" />
              </li>
            ) : null}
            {view.employers.map(({ slug, card }) => (
              <li key={slug} className="flex">
                <EmployerCard {...card} className="w-full" />
              </li>
            ))}
          </ul>
        ) : null}
      </Band>

      {showPublicJobs ? (
        <Band
          id={RESULTS_ANCHORS.publicJobs}
          tone={toneAt(band++)}
          aria-labelledby="public-jobs-heading"
          className="results-band results-band--public"
        >
          <SectionHeader
            id="public-jobs-heading"
            eyebrow="City and County"
            title="Public jobs that fit"
            intro="City and County job classes that match your top career types."
          />
          <PublicJobs jobs={publicJobs} />
        </Band>
      ) : null}

      {view.more.length > 0 ? (
        <Band tone={toneAt(band++)} aria-labelledby="more-heading" className="results-band results-band--more">
          <SectionHeader
            id="more-heading"
            title={`${view.more.length} more to explore`}
            intro={view.moreIntro}
            eyebrow="Also a fit"
          />
          <MoreCareers items={view.more} />
        </Band>
      ) : null}

      <Band
        id={RESULTS_ANCHORS.share}
        tone={toneAt(band++)}
        aria-label="Share your results"
        className="results-band results-band--share"
      >
        <div className="flex max-w-measure flex-col gap-6">
          <ShareCallout body={view.copy.shareBody} />
          <div>
            <RetakeButton />
          </div>
        </div>
      </Band>

      <Band tone={toneAt(band++)} aria-labelledby="newsletter-heading" className="results-band results-band--last">
        <div data-print="hide" className="mb-12">
          <NewsletterForm
            headingId="newsletter-heading"
            headingLevel={2}
            source="quiz_results"
            defaultAudience={view.copy.defaultAudience}
          />
        </div>
        <p className="type-caption text-ink-muted">
          <Link href={FEATURED_DISCLOSURE_HREF} className="vcc-link inline-flex min-h-11 items-center">
            {FEATURED_DISCLOSURE}
          </Link>
        </p>
        <p className="type-caption text-ink-muted" data-print="only">
          {printSourceLine({ url: absoluteUrl(resultsPath(view.sessionId)), createdAt: view.createdAt })}
        </p>
      </Band>
    </div>
  );
}
