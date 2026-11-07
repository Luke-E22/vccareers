/**
 * Print helpers for the results page (SPEC 14 Phase 3: "print works on one page"). The print
 * stylesheet is results-print.css, scoped to RESULTS_ROOT_CLASS so it never touches another page.
 */

/** Class on the results page's root; results-print.css keys every print rule off it. */
export const RESULTS_ROOT_CLASS = "vcc-results";

/** The path of a results page. */
export function resultsPath(sessionId: string): string {
  return `/quiz/results/${encodeURIComponent(sessionId)}`;
}

/** A URL as it reads on paper: no scheme, no `www.`, no trailing slash. */
export function displayUrl(url: string): string {
  return url.replace(/^[a-z][a-z\d+.-]*:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}

const takenFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "America/Los_Angeles",
});

/**
 * The line printed under the results so a counselor can open them again:
 * `Your results: venturacountycareers.com/quiz/results/<id> · Taken Oct 28, 2026`. No period after the link, so it
 * copies cleanly. The date shows only when the session was stored (local sessions have no created_at).
 */
export function printSourceLine({ url, createdAt }: { url: string; createdAt: string | null }): string {
  const when = createdAt ? new Date(createdAt) : null;
  const taken = when && !Number.isNaN(when.getTime()) ? ` · Taken ${takenFormat.format(when)}` : "";
  return `Your results: ${displayUrl(url)}${taken}`;
}
