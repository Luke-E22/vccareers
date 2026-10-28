"use server";

import { headers } from "next/headers";
import { env, hasSupabase, siteUrl } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { serviceDbOrNull } from "@/lib/data/supabase";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import {
  EMAIL_ERROR,
  NEWSLETTER_HONEYPOT,
  confirmUrl,
  confirmationEmail,
  isHoneypotFilled,
  newsletterFormSchema,
  signConfirmToken,
  type NewsletterState,
} from "@/lib/newsletter";

/**
 * Newsletter sign-up, double opt-in (SPEC 13.6). Validates with zod, drops honeypot hits, rate
 * limits on a hash of the caller's IP, writes `subscribers` with the service role (confirmed
 * false, consent_at now) and emails a signed confirmation link (lib/newsletter.ts). The email
 * address goes to the database and the email provider only: never to logs, analytics or the
 * response. Without Supabase (seed mode) nothing is stored and no email is sent.
 *
 * [CONFIRM: attorney review: the form sits on quiz results, so high school students, most of them
 * minors, can sign up. Is double opt-in with no age gate enough under COPPA and SOPIPA? See
 * PROGRESS.md Phase 3.]
 */

/** Sign-ups allowed per IP hash per window. */
const LIMIT = 5;
const WINDOW_SECONDS = 10 * 60;

const TRY_LATER = "We couldn't sign you up right now. Try again in a few minutes.";

async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return `newsletter:${await hashKeyPart(ip)}`;
}

export async function subscribeToNewsletter(_prev: NewsletterState, formData: FormData): Promise<NewsletterState> {
  // A bot filled the hidden field: look like a success, store nothing, send nothing.
  if (isHoneypotFilled(formData.get(NEWSLETTER_HONEYPOT))) return { status: "success", audience: null, stored: false };

  const parsed = newsletterFormSchema.safeParse({
    email: formData.get("email") ?? "",
    audience: formData.get("audience") ?? "",
    source: formData.get("source") ?? undefined,
  });
  if (!parsed.success) {
    const emailIssue = parsed.error.issues.find((i) => i.path[0] === "email");
    return emailIssue ? { status: "error", fieldError: EMAIL_ERROR } : { status: "error", formError: TRY_LATER };
  }
  const { email, audience, source } = parsed.data;

  if (!(await allowRequest(await clientKey(), LIMIT, WINDOW_SECONDS))) {
    return { status: "error", formError: "Too many tries from here. Wait a few minutes and try again." };
  }

  if (!hasSupabase) {
    console.info("[newsletter] seed mode (no Supabase): sign-up not stored and no confirmation email sent");
    return { status: "success", audience, stored: false };
  }

  const db = serviceDbOrNull();
  if (!db || !env.NEWSLETTER_SECRET) {
    console.error("[newsletter] SUPABASE_SERVICE_ROLE_KEY or NEWSLETTER_SECRET is not set; sign-up refused");
    return { status: "error", formError: TRY_LATER };
  }

  try {
    const consentAt = new Date().toISOString();
    const existing = await db
      .from("subscribers")
      .select("id, confirmed, unsubscribed_at")
      .eq("email", email)
      .maybeSingle();
    if (existing.error) throw new Error(`select: ${existing.error.message}`);

    let subscriberId: string;
    if (existing.data) {
      if (existing.data.confirmed && !existing.data.unsubscribed_at) {
        // Already subscribed: same answer as a new sign-up, so the form never reveals who is on the list.
        return { status: "success", audience, stored: true };
      }
      const updated = await db
        .from("subscribers")
        .update({ audience, source, consent_at: consentAt, confirmed: false, unsubscribed_at: null })
        .eq("id", existing.data.id);
      if (updated.error) throw new Error(`update: ${updated.error.message}`);
      subscriberId = existing.data.id;
    } else {
      const inserted = await db
        .from("subscribers")
        .insert({ email, audience, source, consent_at: consentAt, confirmed: false })
        .select("id")
        .single();
      // 23505: a second submit of the same address won the race; that request sends the email.
      if (inserted.error?.code === "23505") return { status: "success", audience, stored: true };
      if (inserted.error) throw new Error(`insert: ${inserted.error.message}${inserted.error.code ? ` (${inserted.error.code})` : ""}`);
      subscriberId = inserted.data.id;
    }

    const token = await signConfirmToken(subscriberId, env.NEWSLETTER_SECRET);
    const message = confirmationEmail(confirmUrl(siteUrl, token));
    const sent = await sendEmail({ to: email, ...message });
    if (!sent.sent) console.warn(`[newsletter] confirmation email not sent: ${sent.error ?? "unknown error"}`);
    return { status: "success", audience, stored: true };
  } catch (err) {
    // The message names the step, never the address.
    console.error("[newsletter] sign-up failed", err instanceof Error ? err.message : "unknown error");
    return { status: "error", formError: TRY_LATER };
  }
}
