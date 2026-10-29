/**
 * Response headers for next.config.ts headers(). Plain data, so a unit test can check it.
 *
 * - Every page: Referrer-Policy strict-origin-when-cross-origin (other sites see only our origin)
 *   and nosniff.
 * - /admin, /dashboard and the pages whose query can carry search words (the directory, the
 *   government landing and search, Join's employer search): strict-origin, so even the next page
 *   of our own site sees only the origin in document.referrer, which the analytics script
 *   (Plausible) sends as it is. Not no-referrer: a form posted from a no-referrer page sends
 *   `Origin: null`, which the dashboard billing routes' Origin check refuses.
 * - Pages whose URL carries an id or a token (a saved quiz result, sign-in and email links, the
 *   Checkout return): no-referrer, so the full URL never reaches the next page's
 *   document.referrer: the scrubber cannot reach it. None of them posts to the billing routes.
 * - /admin and /dashboard: never framed by another site (clickjacking).
 * - Before launch (lib/deploy.ts searchIndexingAllowed false), every path also sends
 *   X-Robots-Tag: noindex, nofollow (responseHeaders).
 *
 * When two entries match one path, the later entry wins for the same header (Next.js rule), so the
 * stricter entries come last.
 */
export type HeaderRule = { source: string; headers: { key: string; value: string }[] };

const ORIGIN_ONLY_PATHS = [
  "/admin",
  "/admin/:path*",
  "/dashboard",
  "/dashboard/:path*",
  "/directory",
  "/directory/government",
  "/directory/government/search",
  "/join",
] as const;
const NO_REFERRER_PATHS = ["/quiz/results/:path*", "/auth/:path*", "/newsletter/:path*", "/join/welcome", "/sign-in", "/s/:path*"] as const;
const NO_FRAME_PATHS = ["/admin", "/admin/:path*", "/dashboard", "/dashboard/:path*"] as const;

export const SECURITY_HEADERS: readonly HeaderRule[] = [
  {
    source: "/:path*",
    headers: [
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ],
  },
  ...ORIGIN_ONLY_PATHS.map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "strict-origin" }] })),
  ...NO_REFERRER_PATHS.map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
  ...NO_FRAME_PATHS.map((source) => ({
    source,
    headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    ],
  })),
];

/** The pre-launch rule: no page, file or response is indexed or its links followed. */
export const NOINDEX_RULE: HeaderRule = {
  source: "/:path*",
  headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
};

/**
 * Everything next.config.ts headers() serves: the noindex rule first when search indexing is not
 * allowed (lib/deploy.ts searchIndexingAllowed), then SECURITY_HEADERS.
 */
export function responseHeaders({ indexingAllowed }: { indexingAllowed: boolean }): HeaderRule[] {
  return indexingAllowed ? [...SECURITY_HEADERS] : [NOINDEX_RULE, ...SECURITY_HEADERS];
}
