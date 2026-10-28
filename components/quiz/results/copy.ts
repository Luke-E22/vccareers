import type { CurrentStatus } from "@/lib/quiz/questions";
import type { NewsletterAudience } from "@/lib/newsletter-shared";

/**
 * Results copy that follows the taker's answer to "Right now you are" (Q33, SPEC 8.2: drives results
 * copy). Every line is about what the page and the career pages show; none states a fact about a
 * job, a school or an employer.
 */
export interface ResultsCopy {
  /** Second line under the results sentence. */
  intro: string;
  /** Intro under "Employers hiring for these here". */
  employersIntro: string;
  /** Body of the "Share with a counselor or parent" Callout. */
  shareBody: string;
  /** The newsletter audience Tag pressed at first, or none. */
  defaultAudience: NewsletterAudience | null;
}

const COPY: Record<CurrentStatus | "unknown", ResultsCopy> = {
  high_school: {
    intro: "Open a card to see each step from high school to the job, here in Ventura County.",
    employersIntro: "These employers hire for your career types in Ventura County.",
    shareBody: "A counselor or a parent can help you pick the classes and programs that lead to these jobs.",
    defaultAudience: "high_school",
  },
  college: {
    intro: "Open a card to see the programs and steps that lead to each job, here in Ventura County.",
    employersIntro: "These employers hire for your career types in Ventura County. Look them up while you're still in school.",
    shareBody: "An advisor, a mentor or a parent can help you plan your next step.",
    defaultAudience: "college",
  },
  working: {
    intro: "Open a card to see the training each job takes and where you can get it here.",
    employersIntro: "These employers hire for your career types in Ventura County.",
    shareBody: "A mentor, a coach or someone you trust can help you plan your next step.",
    defaultAudience: "early_career",
  },
  between: {
    intro: "Open a card to see the first step for each job and where you can take it here.",
    employersIntro: "These employers hire for your career types in Ventura County.",
    shareBody: "A counselor, a mentor or someone you trust can help you pick a first step.",
    defaultAudience: null,
  },
  unknown: {
    intro: "Open a card to see each step to the job, here in Ventura County.",
    employersIntro: "These employers hire for your career types in Ventura County.",
    shareBody: "Show these results to someone who can help you plan, like a counselor or a parent.",
    defaultAudience: null,
  },
};

export function resultsCopy(status: CurrentStatus | null | undefined): ResultsCopy {
  return COPY[status ?? "unknown"] ?? COPY.unknown;
}

/** Intro for "3 more to explore": says "other fields" only when none shares a field with the top three. */
export function moreIntro(topIndustries: readonly string[], moreIndustries: readonly string[]): string {
  const overlap = moreIndustries.some((industry) => topIndustries.includes(industry));
  return overlap || moreIndustries.length === 0
    ? "More career types that fit your answers."
    : "More career types that fit your answers, from other fields.";
}

/** The empty state when no listed employer hires for the taker's career types yet. */
export const NO_EMPLOYERS =
  "We don't have an employer listed for these career types yet. Browse the directory to see who hires here.";

/** The disclosure that ends every results page (SPEC 9.2), word for word. */
export const FEATURED_DISCLOSURE =
  "Featured employers pay for placement and appear only when they hire for your top career types.";

/** Where the disclosure links: the plain-language page on how featured results work. */
export const FEATURED_DISCLOSURE_HREF = "/about/featured";
