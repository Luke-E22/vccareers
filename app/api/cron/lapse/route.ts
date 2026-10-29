import { NextResponse } from "next/server";
import { isAuthorizedCron, runBillingCron } from "@/lib/billing/webhooks";
import { billingSiteUrl, serviceBillingStore } from "@/lib/data/memberships";
import { notifyAdmin, sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";

/**
 * GET /api/cron/lapse, daily from the Netlify Scheduled Function netlify/functions/lapse-cron.mts,
 * which sends `Authorization: Bearer <CRON_SECRET>`; anything else is a 401. The route is public, so
 * the bearer check is what guards it. Lapses memberships that are canceled or unpaid past
 * grace_until (employer to lapsed, Stripe-billed featured placements ended), emails owners on
 * lapse, and sends the 14-days-before-period-end email once per period.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"), env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  }
  const service = serviceBillingStore();
  if (!service) return NextResponse.json({ skipped: "database not configured" }, { headers: noStore });
  try {
    const result = await runBillingCron({ store: service.store, mail: { send: sendEmail, notifyAdmin }, siteUrl: billingSiteUrl() }, new Date());
    return NextResponse.json(result, { headers: noStore });
  } catch (err) {
    console.error(`[billing] lapse job failed: ${err instanceof Error ? err.message : String(err)}`);
    return NextResponse.json({ error: "lapse job failed" }, { status: 500, headers: noStore });
  }
}
