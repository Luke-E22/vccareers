import type { CareerCardProps } from "@/components/ui/CareerCard";
import type { ClaimedEmployerCardProps, EmployerCardProps } from "@/components/ui/EmployerCard";
import { careerCardProps } from "@/components/careers/career-card";
import type { CareerType, EmployerMatch } from "@/lib/data/types";
import { whyThisFits, resultsSentence } from "@/lib/quiz/explain";
import { passesFitGate, RESULT_EMPLOYER_LIMIT } from "@/lib/quiz/featured";
import { RESULT_MEMBER_LIMIT } from "@/lib/quiz/result-employers";
import type { CurrentStatus } from "@/lib/quiz/questions";
import { EDUCATION_RANK, topFive, type QuizResult } from "@/lib/quiz/scoring";
import { moreIntro, resultsCopy, type ResultsCopy } from "./copy";

/**
 * The results page as data (SPEC 8.1, 9; brand patterns.md "Quiz" results). Pure: the loader
 * fetches, this decides what shows. Career type matches and employers stay separate, and the
 * featured employer is never one of the career type cards and never ranked as a match.
 */

/** The parts of a stored quiz session (lib/data/quiz-sessions StoredQuizSession) the page uses. */
export interface ResultsSessionInput {
  id: string;
  /** Top 3 then 3 more, as stored when the quiz was scored. */
  resultSlugs: readonly string[];
  featuredEmployerSlug: string | null;
  /** Every employer shown, featured first. */
  employerSlugsShown: readonly string[];
  currentStatus: CurrentStatus | null;
  createdAt: string | null;
}

export interface BuildResultsInput {
  session: ResultsSessionInput;
  /** The quiz re-scored from the session's answers (explanations and the results sentence). */
  result: QuizResult;
  /** Published career types by slug. */
  careerTypes: ReadonlyMap<string, CareerType>;
  /** Industry names by slug. */
  industryNames: ReadonlyMap<string, string>;
  /** Name of the institution in each career type's first pathway step, by slug. */
  firstStepInstitutions: ReadonlyMap<string, string | null>;
  /** Employers hiring for the taker's career types (lib/data getEmployersForCareerTypes), by slug. */
  employers: ReadonlyMap<string, EmployerMatch>;
}

export interface ResultsEmployer {
  slug: string;
  card: EmployerCardProps;
}

export interface ResultsFeatured {
  slug: string;
  card: ClaimedEmployerCardProps & { status: "featured" };
}

export interface ResultsView {
  sessionId: string;
  createdAt: string | null;
  /** body-lg sentence from the top two interest areas. */
  sentence: string;
  copy: ResultsCopy;
  /** The top three; the first carries Top match. */
  top: (CareerCardProps & { slug: string })[];
  /** "3 more to explore". */
  more: (CareerCardProps & { slug: string })[];
  moreIntro: string;
  /** The one featured card, or null. Shown first in the employers section, never with the matches. */
  featured: ResultsFeatured | null;
  /** Members, then basic listings. With the featured card, nine at most. */
  employers: ResultsEmployer[];
  /** The directory filtered to the top career type. */
  directoryHref: string;
  /** The taker's top five career types (the employer match and fit gate input). */
  topFive: string[];
}

export function directoryHrefFor(careerTypeSlug: string | undefined): string {
  return careerTypeSlug ? `/directory?career_type=${encodeURIComponent(careerTypeSlug)}` : "/directory";
}

function cardBase(e: EmployerMatch) {
  return {
    href: e.href,
    name: e.name,
    city: e.city ?? "Ventura County",
    industry: e.industry ?? "Employer",
    summary: e.summary ?? "",
    logoUrl: e.logoUrl,
    hiringFor: e.hiringFor,
  };
}

/**
 * EmployerCard props for a match. Every card links to the employer's profile; the claim offer is on
 * the basic profile only. Basic listings show no hiring tags yet (EmployerCard shows them when passed).
 */
export function employerCard(e: EmployerMatch): EmployerCardProps {
  if (e.status === "member") return { ...cardBase(e), status: "member" };
  const { hiringFor: _hiringFor, ...base } = cardBase(e);
  return { ...base, status: "basic" };
}

/**
 * The paid card: EmployerCard `featured`, which carries the exact "Featured employer" label. The
 * profile link says `from=featured`, so the profile reports employer_view with that source (SPEC 13.4).
 */
export function featuredCard(e: EmployerMatch): ClaimedEmployerCardProps & { status: "featured" } {
  return { ...cardBase(e), href: `${e.href}?from=featured`, status: "featured" };
}

/** Career type is above the education the taker said they're up for (Q34): tag "With more school". */
export function needsMoreSchool(ct: Pick<CareerType, "education_level">, result: QuizResult): boolean {
  return EDUCATION_RANK[ct.education_level] > result.scores.signals.eduMax;
}

/**
 * The featured card, when the session chose one and it still fits: the employer hires for at least
 * one of the taker's top five career types (SPEC 9.2 fit gate). Otherwise null; a paid card is
 * never shown without a fit.
 */
export function pickFeatured(
  featuredSlug: string | null,
  employers: ReadonlyMap<string, EmployerMatch>,
  five: readonly string[],
): EmployerMatch | null {
  if (!featuredSlug) return null;
  const e = employers.get(featuredSlug);
  if (!e) return null;
  return passesFitGate({ employerSlug: e.slug, weight: 1, careerTypeSlugs: e.matchedCareerTypes }, five) ? e : null;
}

export interface OrderShownOptions {
  /**
   * The session's featured employer. Always left out of the regular cards, even when the page
   * drops the featured card because it no longer fits: a paying employer is never shown as an
   * unlabeled card at the head of its group.
   */
  exclude: string | null;
  /** The featured card is on the page, so it takes one of the nine places. */
  featuredShown: boolean;
  limit?: number;
  memberLimit?: number;
}

/**
 * Employers in the order shown when the quiz was scored, members before basic listings (SPEC 9.1),
 * without the featured employer, at most six members (patterns.md), and capped so the section
 * never passes nine cards.
 */
export function orderShownEmployers(
  shown: readonly string[],
  employers: ReadonlyMap<string, EmployerMatch>,
  { exclude, featuredShown, limit = RESULT_EMPLOYER_LIMIT, memberLimit = RESULT_MEMBER_LIMIT }: OrderShownOptions,
): EmployerMatch[] {
  const seen = new Set<string>();
  const list: EmployerMatch[] = [];
  for (const slug of shown) {
    if (slug === exclude || seen.has(slug)) continue;
    const e = employers.get(slug);
    if (!e) continue; // unpublished, hidden or no longer hiring for these types
    seen.add(slug);
    list.push(e);
  }
  const members = list.filter((e) => e.status === "member").slice(0, Math.max(0, memberLimit));
  const basic = list.filter((e) => e.status !== "member");
  return [...members, ...basic].slice(0, Math.max(0, limit - (featuredShown ? 1 : 0)));
}

export function buildResultsView(input: BuildResultsInput): ResultsView {
  const { session, result, careerTypes, industryNames, firstStepInstitutions, employers } = input;
  const copy = resultsCopy(session.currentStatus);

  const known = session.resultSlugs
    .map((slug) => careerTypes.get(slug))
    .filter((ct): ct is CareerType => ct !== undefined);
  const topTypes = known.slice(0, 3);
  const moreTypes = known.slice(3, 6);

  const top = topTypes.map((ct, i) => ({
    ...careerCardProps(ct, industryNames.get(ct.industry) ?? null),
    slug: ct.slug,
    topMatch: i === 0,
    moreSchool: needsMoreSchool(ct, result),
    whyThisFits: whyThisFits({ ...ct, firstStepInstitution: firstStepInstitutions.get(ct.slug) ?? null }, result),
  }));
  const more = moreTypes.map((ct) => ({
    ...careerCardProps(ct, industryNames.get(ct.industry) ?? null),
    slug: ct.slug,
    moreSchool: needsMoreSchool(ct, result),
  }));

  const five = topFive(result);
  const featuredMatch = pickFeatured(session.featuredEmployerSlug, employers, five);
  const featured = featuredMatch ? { slug: featuredMatch.slug, card: featuredCard(featuredMatch) } : null;
  const rest = orderShownEmployers(session.employerSlugsShown, employers, {
    exclude: session.featuredEmployerSlug,
    featuredShown: featured !== null,
  }).map((e) => ({
    slug: e.slug,
    card: employerCard(e),
  }));

  return {
    sessionId: session.id,
    createdAt: session.createdAt,
    sentence: resultsSentence(result),
    copy,
    top,
    more,
    moreIntro: moreIntro(
      topTypes.map((ct) => ct.industry),
      moreTypes.map((ct) => ct.industry),
    ),
    featured,
    employers: rest,
    directoryHref: directoryHrefFor(topTypes[0]?.slug ?? session.resultSlugs[0]),
    topFive: five,
  };
}
