/**
 * The analytics scrubber (SPEC 13.4, 13.6), in the shape of a beforeSend hook: lib/analytics.ts runs
 * every page view and event through scrubAnalyticsEvent before it reaches the provider (Plausible),
 * so what leaves the browser is a path with no person in it. Pure, so every rule is unit-tested
 * (scrub.test.ts).
 *
 * - /admin and /dashboard pages send nothing at all (page views and events).
 * - /quiz/results/<session id> becomes /quiz/results/[id]: a results link is shareable, so its id
 *   must not be collected.
 * - Query parameters: only the site's own enum and slug parameters are kept (ALLOWED_PARAMS:
 *   filters, pages, the topic, the tier, the school code); everything else is removed, so a
 *   parameter someone adds by hand (?name=Jane) never leaves the browser. Removed for certain:
 *   the newsletter confirm `token`, sign-in `next`, Checkout `session_id`, auth `code` and
 *   `token_hash`, `email`, and the free-text search `q`. An allowed parameter is still dropped
 *   when its value looks like an email address or runs long. A school code names a campus, never
 *   a student. [CONFIRM: keep the school code in analytics URLs (/quiz?school=), or drop it?]
 * - A path segment that looks like an email address becomes [redacted].
 * - The hash is always dropped (Supabase can put tokens there).
 * - A URL that cannot be parsed is not sent.
 *
 * The referrer is not ours to scrub (Plausible's script sends document.referrer as it is), so pages
 * with an id or a token in the URL send Referrer-Policy: no-referrer (lib/security-headers.ts).
 *
 * [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify]
 */

/** Routes whose views and events are never sent. */
export const ANALYTICS_BLOCKED_PATHS = ["/admin", "/dashboard"] as const;

/** Parameter names always removed, compared lowercased (also not in ALLOWED_PARAMS; listed for the tests and the record). */
export const SENSITIVE_PARAMS = new Set(["token", "token_hash", "email", "session_id", "code", "next", "q"]);

/**
 * The only parameters sent, compared lowercased: the public pages' enum and slug parameters
 * (directory and news filters, government search filters, paging, the contact topic, Join's tier
 * and employer slug, the school code, the sign-in error code and the like).
 */
export const ALLOWED_PARAMS = new Set([
  "agency",
  "audience",
  "career_type",
  "checkout",
  "city",
  "claim",
  "employer",
  "error",
  "family",
  "featured",
  "from",
  "industry",
  "page",
  "region",
  "retake",
  "school",
  "sector",
  "series",
  "show",
  "signed_out",
  "size",
  "sort",
  "status",
  "tab",
  "tier",
  "topic",
  "type",
  "view",
]);

/** Values longer than this are dropped even for an allowed name (enums and slugs are short). */
const MAX_VALUE_LENGTH = 80;

/** An email address anywhere in a value (also URL-encoded, %40). */
const EMAIL_VALUE = /[^\s@]+(@|%40)[^\s@]+\.[^\s@]+/i;

/** The results route; the next segment is the session id. */
const RESULTS_PATH = /^\/quiz\/results\/[^/]+/;

export function isBlockedPath(pathname: string): boolean {
  return ANALYTICS_BLOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function keepParam(name: string, value: string): boolean {
  const key = name.toLowerCase();
  if (SENSITIVE_PARAMS.has(key) || !ALLOWED_PARAMS.has(key)) return false;
  return value.length <= MAX_VALUE_LENGTH && !EMAIL_VALUE.test(value);
}

/** Each path segment that looks like an email address becomes [redacted]. */
function redactPath(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) => (EMAIL_VALUE.test(segment) ? "[redacted]" : segment))
    .join("/");
}

/** The URL to send, or null to send nothing. */
export function scrubAnalyticsUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (isBlockedPath(url.pathname)) return null;

  url.pathname = redactPath(url.pathname.replace(RESULTS_PATH, "/quiz/results/[id]"));
  url.hash = "";
  const kept = new URLSearchParams();
  for (const [name, value] of url.searchParams) {
    if (keepParam(name, value)) kept.append(name, value);
  }
  url.search = kept.toString();
  // URL encodes "[id]" and "[redacted]" in the path; keep them readable in the reports.
  return url.toString().replace("/quiz/results/%5Bid%5D", "/quiz/results/[id]").replace(/%5Bredacted%5D/g, "[redacted]");
}

/** The beforeSend hook: the same event with a scrubbed URL, or null to drop it. */
export function scrubAnalyticsEvent<E extends { url: string }>(event: E): E | null {
  const url = scrubAnalyticsUrl(event.url);
  return url === null ? null : { ...event, url };
}
