import { runLapseCron } from "../lib/lapse-cron";

/**
 * Netlify Scheduled Function: the daily lapse job (replaces vercel.json's Vercel Cron, same time).
 * Calls GET <URL>/api/cron/lapse with `Authorization: Bearer <CRON_SECRET>`; the route lapses
 * memberships canceled or unpaid past grace_until, ends Stripe-billed featured placements, and sends
 * the lapse and 14-day reminder emails. Netlify runs it only on the published production deploy; it
 * can also be started from the Netlify UI (Functions > lapse-cron > Run now). The request and the
 * logging rules are in ../lib/lapse-cron.ts.
 *
 * Needs, in the Netlify UI with the Functions scope: CRON_SECRET (16+ characters, the same value
 * the route checks). URL is set by Netlify.
 */

/** The part of Netlify's function context this uses (no @netlify/functions dependency for one field). */
interface NetlifyContext {
  deploy?: { context?: string };
}

export default async function lapseCron(_request: Request, context?: NetlifyContext): Promise<void> {
  await runLapseCron(
    { siteUrl: process.env.URL, secret: process.env.CRON_SECRET, deployContext: context?.deploy?.context },
    { fetch: (url, init) => fetch(url, init), log: (line) => console.log(line) },
  );
}

// Daily at 15:00 UTC (7 or 8 AM Pacific), as vercel.json had it. Netlify reads this literal.
export const config = { schedule: "0 15 * * *" };
