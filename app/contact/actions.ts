"use server";

import { headers } from "next/headers";
import { contactAdminEmail, contactValuesFrom, formatStoredMessage, validateContactForm } from "@/components/contact/contact-schema";
import { CONTACT_HONEYPOT, isContactTopic, type ContactState } from "@/components/contact/contact-shared";
import { serviceDbOrNull } from "@/lib/data/supabase";
import { sendEmail } from "@/lib/email/send";
import { env, hasSupabase } from "@/lib/env";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";

/**
 * The contact form (SPEC 6 `/contact`; 13.6 CCPA requests come in here with the privacy topic).
 * Validates with zod, drops honeypot hits, rate limits on a keyed hash of the caller's IP, inserts
 * into contact_messages with the service role (the table is service role only) and emails the
 * admin with reply-to set to the sender. Name, email and message go to the database and the email
 * provider only: never to logs or analytics. Without Supabase (seed mode) it validates, stores
 * nothing, sends nothing and writes one log line with the topic.
 */

/** Messages allowed per IP hash per window. A technical default. */
const LIMIT = 5;
const WINDOW_SECONDS = 10 * 60;

const TRY_LATER = "We couldn't send your message right now. Try again in a few minutes.";
const TOO_MANY = "Too many messages from here. Wait a few minutes and try again.";

async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = clientIp(h);
  return `contact:${await hashKeyPart(ip)}`;
}

function filled(value: FormDataEntryValue | null): boolean {
  return typeof value === "string" ? value.trim() !== "" : value != null;
}

export async function sendContactMessage(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const values = contactValuesFrom(formData);

  // A bot filled the hidden field: look like a success, store nothing, send nothing.
  if (filled(formData.get(CONTACT_HONEYPOT))) {
    return { status: "success", topic: isContactTopic(values.topic) ? values.topic : "general", preview: false };
  }

  const checked = validateContactForm(values);
  if (!checked.ok) return { status: "error", fieldErrors: checked.fieldErrors, values };
  const message = checked.data;

  if (!(await allowRequest(await clientKey(), LIMIT, WINDOW_SECONDS))) {
    return { status: "error", fieldErrors: {}, formError: TOO_MANY, values };
  }

  if (!hasSupabase) {
    console.info(`[contact] seed mode (no Supabase): message not stored and no email sent (topic: ${message.topic})`);
    return { status: "success", topic: message.topic, preview: true };
  }

  const db = serviceDbOrNull();
  if (!db) {
    console.error("[contact] SUPABASE_SERVICE_ROLE_KEY is not set; message refused");
    return { status: "error", fieldErrors: {}, formError: TRY_LATER, values };
  }

  try {
    const inserted = await db.from("contact_messages").insert({
      name: message.name,
      email: message.email,
      organization: message.organization,
      message: formatStoredMessage(message),
    });
    if (inserted.error) throw new Error(`insert: ${inserted.error.message}${inserted.error.code ? ` (${inserted.error.code})` : ""}`);
  } catch (err) {
    // The log names the step, never the sender.
    console.error("[contact] storing the message failed", err instanceof Error ? err.message : "unknown error");
    return { status: "error", fieldErrors: {}, formError: TRY_LATER, values };
  }

  // The message is stored, so the sender sees success even if the notice does not go out.
  if (env.ADMIN_NOTIFY_EMAIL) {
    const notice = contactAdminEmail(message);
    const sent = await sendEmail({ to: env.ADMIN_NOTIFY_EMAIL, ...notice, replyTo: message.email });
    if (!sent.sent) console.warn(`[contact] admin notice not sent: ${sent.error ?? "unknown error"}`);
  } else {
    console.warn("[contact] ADMIN_NOTIFY_EMAIL is not set; message stored without a notice");
  }

  return { status: "success", topic: message.topic, preview: false };
}
