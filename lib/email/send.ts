import "server-only";

import { Resend } from "resend";
import { env } from "@/lib/env";

/**
 * Transactional email (SPEC 5). Resend when RESEND_API_KEY is set; otherwise the message is
 * logged and reported as not sent, so flows work locally and in tests without a provider.
 * [CONFIRM: email provider and the from and notification addresses (SPEC 15 item 5)]
 * Templates live next to the feature that sends them; this module only delivers.
 */
export interface EmailMessage {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface SendResult {
  sent: boolean;
  id?: string;
  error?: string;
}

/**
 * Every message "sent" while no provider is configured, in tests only (NODE_ENV=test). Elsewhere
 * nothing is kept: messages carry names, addresses and message text, and a long-running server
 * would hold them in memory for good.
 */
export const outbox: EmailMessage[] = [];

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (!env.RESEND_API_KEY) {
    if (process.env.NODE_ENV === "test") outbox.push(message);
    // A fixed line: subjects can carry what a visitor typed (an organization name).
    else console.info("[email not sent: no RESEND_API_KEY]");
    return { sent: false, error: "no provider configured" };
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM ?? "VC Careers <hello@venturacountycareers.com>",
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    });
    if (error) return { sent: false, error: error.message };
    return { sent: true, id: data?.id };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Sends to ADMIN_NOTIFY_EMAIL when set (inquiries, claims, reports). */
export async function notifyAdmin(subject: string, text: string): Promise<SendResult> {
  if (!env.ADMIN_NOTIFY_EMAIL) return { sent: false, error: "ADMIN_NOTIFY_EMAIL not set" };
  return sendEmail({ to: env.ADMIN_NOTIFY_EMAIL, subject, text });
}
