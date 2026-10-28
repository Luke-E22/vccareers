import "server-only";

import { cookies } from "next/headers";
import { getCareerType, getCareerTypes } from "@/lib/data/careers";
import { getEmployersForCareerTypes } from "@/lib/data/employers";
import { getPublicJobsForCareerTypes, type PublicJobMatch } from "@/lib/data/gov";
import { getIndustries } from "@/lib/data/industries";
import { getQuizSession } from "@/lib/data/quiz-sessions";
import { SCHOOL_COOKIE } from "@/lib/quiz/school-code";
import { scoreQuiz, topFive } from "@/lib/quiz/scoring";
import { isLocalSessionId } from "@/lib/quiz/session-id";
import { buildResultsView, type ResultsView } from "./model";

export interface LoadedResults {
  view: ResultsView;
  /** City and County job classes for the top career types; the section renders only with rows. */
  publicJobs: PublicJobMatch[];
}

/** Public jobs listed under the results, at most. */
const PUBLIC_JOBS_LIMIT = 6;

/**
 * Everything the results page shows for a session id, or null for an unknown id. Reads go through
 * lib/data (seed or Supabase). The session is the record of what was shown (career types, the
 * featured employer, employers); the answers are re-scored only for the explanations.
 *
 * A local id cannot carry a school code, so for one the vcc_school cookie (set by /s/[code] or the
 * quiz intro) is passed along: a school session that fell back to a local id keeps its school
 * flag, and FEATURED_IN_SCHOOL_SESSIONS still applies to it (SPEC 9.5). getQuizSession checks the
 * code against active schools. Saved sessions use their stored school_code.
 */
export async function loadResults(sessionId: string): Promise<LoadedResults | null> {
  const schoolCode = isLocalSessionId(sessionId) ? ((await cookies()).get(SCHOOL_COOKIE)?.value ?? null) : null;
  const session = await getQuizSession(sessionId, { schoolCode });
  if (!session) return null;

  const careerTypes = await getCareerTypes();
  const result = scoreQuiz(session.answers, careerTypes);
  const five = topFive(result);
  const topSlugs = session.resultSlugs.slice(0, 3);
  // The top five first, so each card's "Hiring for" Tags lead with the taker's own career types.
  const wanted = [...new Set([...five, ...session.resultSlugs])];

  const [industries, details, employers, publicJobs] = await Promise.all([
    getIndustries(),
    Promise.all(topSlugs.map((slug) => getCareerType(slug))),
    getEmployersForCareerTypes(wanted, { region: session.region }),
    getPublicJobsForCareerTypes(topSlugs, { limit: PUBLIC_JOBS_LIMIT }),
  ]);

  const view = buildResultsView({
    session,
    result,
    careerTypes: new Map(careerTypes.map((ct) => [ct.slug, ct])),
    industryNames: new Map(industries.map((i) => [i.slug, i.name])),
    firstStepInstitutions: new Map(
      details
        .filter((d): d is NonNullable<typeof d> => d !== null)
        .map((d) => [d.slug, d.pathway_steps[0]?.institution?.name ?? null]),
    ),
    employers: new Map(employers.map((e) => [e.slug, e])),
  });
  return { view, publicJobs: publicJobs.slice(0, PUBLIC_JOBS_LIMIT) };
}
