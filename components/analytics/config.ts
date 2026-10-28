/**
 * Vercel Analytics only works on a Vercel deployment (its script is served at /_vercel/insights).
 * Elsewhere (local dev, e2e, `next start`) it would load a third-party debug script or a 404, so
 * the layout leaves it out. VERCEL is "1" at build and at runtime on every Vercel deployment.
 */
export function analyticsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL === "1";
}
