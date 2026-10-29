/**
 * Response headers for next.config.ts headers(). Plain data, so a unit test can check it.
 *
 * - Every page: Referrer-Policy strict-origin-when-cross-origin (other sites see only our origin)
 *   and nosniff.
 * - Pages whose URL carries an id or a token (a saved quiz result, sign-in and email links, the
 *   Checkout return): no-referrer, so the full URL never reaches the next page's
 *   document.referrer, which the analytics script (Plausible) sends as it is: the scrubber cannot
 *   reach it.
 * - /admin and /dashboard: never framed by another site (clickjacking).
 *
 * When two entries match one path, the later entry wins for the same header (Next.js rule), so the
 * stricter entries come last.
 */
export type HeaderRule = { source: string; headers: { key: string; value: string }[] };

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
  ...NO_REFERRER_PATHS.map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
  ...NO_FRAME_PATHS.map((source) => ({
    source,
    headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    ],
  })),
];
