import { isFieldTitle, titleInSentence } from "@/components/careers/format";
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

/**
 * Under the employers intro when a featured card is shown (audit Q10): says which card is paid and
 * why it is there, before the reader reaches it. The SPEC 9.2 disclosure still ends the page.
 */
export const FEATURED_NOTE =
  "The first card is a featured employer. Featured employers pay to appear here, and only when they hire for your career types.";

/** The link after FEATURED_NOTE, to FEATURED_DISCLOSURE_HREF. */
export const FEATURED_NOTE_LINK = "How featured results work";

/** Near Share (audit Q20): the results page is the student's to keep. */
export const RESULTS_LINK_NOTE = "Your results have their own link. Bookmark this page or tap Share to keep it.";

/** In-page anchors for the jump links under the results sentence (audit Q8). */
export const RESULTS_ANCHORS = {
  employers: "employers",
  publicJobs: "public-jobs",
  share: "share",
} as const;

export interface JumpLink {
  href: string;
  label: string;
}

/**
 * The jump links under the results sentence, for the sections that render: the employers band (it
 * always renders, with its empty state when nobody is listed), public jobs only when there are rows,
 * and the share band.
 */
export function resultsJumpLinks({ publicJobs }: { publicJobs: boolean }): JumpLink[] {
  return [
    { href: `#${RESULTS_ANCHORS.employers}`, label: "Employers hiring" },
    ...(publicJobs ? [{ href: `#${RESULTS_ANCHORS.publicJobs}`, label: "Public jobs" }] : []),
    { href: `#${RESULTS_ANCHORS.share}`, label: "Share or print" },
  ];
}

/** "software developer" -> "software developers", "truck driver (CDL)" -> "truck drivers (CDL)". */
export function pluralCareer(title: string): string {
  const match = /^(.*?)(\s*\([^)]*\))?$/.exec(titleInSentence(title.trim()));
  const head = match?.[1] ?? title;
  const tail = match?.[2] ?? "";
  const plural = /(s|x|z|ch|sh)$/i.test(head)
    ? `${head}es`
    : /[^aeiou]y$/i.test(head)
      ? `${head.slice(0, -1)}ies`
      : `${head}s`;
  return `${plural}${tail}`;
}

/**
 * The directory link in the employers band (audit Q21). /directory filters on one career_type, so
 * the label names that one career type instead of promising "all": "See every employer hiring
 * software developers", or "... hiring in warehouse operations" for a field of work.
 */
export function directoryLinkLabel(title: string | null | undefined): string {
  if (!title) return "See all in the directory";
  if (isFieldTitle(title)) return `See every employer hiring in ${titleInSentence(title)}`;
  return `See every employer hiring ${pluralCareer(title)}`;
}
