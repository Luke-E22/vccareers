"use server";

import { headers } from "next/headers";
import { hasSupabase } from "@/lib/env";
import { serviceDbOrNull } from "@/lib/data/supabase";
import { notifyAdmin } from "@/lib/email/send";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { isHoneypotFilled, parseSchoolInquiry, schoolInquiryNotice } from "@/components/about/school-inquiry";
import { SCHOOL_INQUIRY_COPY, type SchoolInquiryState } from "@/components/about/school-inquiry-shared";
import { clientIp } from "@/lib/client-ip";

/**
 * "Bring VC Careers to your school" (SPEC 12, /about/schools). Drops honeypot hits, validates with
 * zod, rate limits on a hash of the caller's IP, then inserts into school_inquiries with the service
 * role (RLS gives anon nothing on that table) and emails ADMIN_NOTIFY_EMAIL. The name, email and
 * message go to the database and the admin notice only: never to logs, analytics or the response.
 * Without Supabase (seed mode) it validates, stores nothing, sends nothing, says so in the server
 * log, and tells the visitor that this preview sent nothing (like /contact).
 * [CONFIRM: notification address for inquiries (SPEC 15 item 5)]
 */

/** Inquiries allowed per IP hash per window. */
const LIMIT = 5;
const WINDOW_SECONDS = 10 * 60;

async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = clientIp(h);
  return `school-inquiry:${await hashKeyPart(ip)}`;
}

export async function submitSchoolInquiry(_prev: SchoolInquiryState, formData: FormData): Promise<SchoolInquiryState> {
  // A bot filled the hidden field: look like a success, store nothing, send nothing.
  if (isHoneypotFilled(formData)) return { status: "success" };

  const parsed = parseSchoolInquiry(formData);
  if (!parsed.ok) return { status: "error", fieldErrors: parsed.fieldErrors };

  if (!(await allowRequest(await clientKey(), LIMIT, WINDOW_SECONDS))) {
    return { status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tooMany };
  }

  if (!hasSupabase) {
    console.info("[school-inquiry] seed mode (no Supabase): inquiry is valid but was not stored, and no admin email was sent");
    return { status: "success", preview: true };
  }

  const db = serviceDbOrNull();
  if (!db) {
    console.error("[school-inquiry] SUPABASE_SERVICE_ROLE_KEY is not set; inquiry refused");
    return { status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tryLater };
  }

  const { error } = await db.from("school_inquiries").insert(parsed.data);
  if (error) {
    // The message names the step and the code, never what was sent.
    console.error(`[school-inquiry] insert failed${error.code ? ` (${error.code})` : ""}`);
    return { status: "error", fieldErrors: {}, formError: SCHOOL_INQUIRY_COPY.tryLater };
  }

  const notice = schoolInquiryNotice(parsed.data);
  const sent = await notifyAdmin(notice.subject, notice.text);
  if (!sent.sent) console.warn(`[school-inquiry] admin notice not sent: ${sent.error ?? "unknown error"}`);
  return { status: "success" };
}
