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

/** Every message sent in this process while no provider is configured (for tests). */
export const outbox: EmailMessage[] = [];

export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  if (!env.RESEND_API_KEY) {
    outbox.push(message);
    if (process.env.NODE_ENV !== "test") console.info(`[email not sent: no RESEND_API_KEY] ${message.subject}`);
    return { sent: false, error: "no provider configured" };
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM ?? "VC Careers <hello@vccareer.com>",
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
