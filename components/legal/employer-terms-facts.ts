import { GRACE_DAYS, REMINDER_DAYS } from "@/lib/billing/webhooks";

/**
 * Numbers the Employer terms quote, read from the billing code so the page cannot drift from what
 * the webhooks and the daily lapse job do (lib/billing/webhooks.ts).
 */
export const GRACE_DAYS_TEXT = `${GRACE_DAYS} days`;
export const REMINDER_DAYS_TEXT = `${REMINDER_DAYS} days`;
