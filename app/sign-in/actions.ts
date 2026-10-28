"use server";

import { headers } from "next/headers";
import { env, hasSupabase } from "@/lib/env";
import { isDemo } from "@/lib/auth/session";
import { resolveOrigin } from "@/lib/auth/config";
import { HONEYPOT_FIELD, requestMagicLink, type SignInState } from "@/lib/auth/sign-in";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Emails a magic link (Supabase signInWithOtp, shouldCreateUser false: only purchasers, invited
 * editors and admins have accounts). The rules live in lib/auth/sign-in.ts.
 */
export async function requestMagicLinkAction(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const h = await headers();
  const clientIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
  return requestMagicLink(
    { email: formData.get("email"), next: formData.get("next"), honeypot: formData.get(HONEYPOT_FIELD) },
    {
      mode: hasSupabase ? "live" : isDemo() ? "demo" : "unavailable",
      allow: allowRequest,
      hash: hashKeyPart,
      clientIp,
      origin: resolveOrigin({
        siteUrl: env.NEXT_PUBLIC_SITE_URL,
        host: h.get("host"),
        forwardedHost: h.get("x-forwarded-host"),
        forwardedProto: h.get("x-forwarded-proto"),
        vercelUrl: process.env.VERCEL_URL,
      }),
      signInWithOtp: async (params) => {
        const supabase = await createSupabaseServerClient();
        const { error } = await supabase.auth.signInWithOtp(params);
        return { error: error ? { message: error.message, code: error.code, status: error.status } : null };
      },
      log: (message) => console.error(message),
    },
  );
}
