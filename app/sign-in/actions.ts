"use server";

import { headers } from "next/headers";
import { hasSupabase, pinnedSiteUrl, siteUrl } from "@/lib/env";
import { isDemo } from "@/lib/auth/session";
import { resolveOrigin } from "@/lib/auth/config";
import { HONEYPOT_FIELD, requestMagicLink, type SignInState } from "@/lib/auth/sign-in";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clientIp } from "@/lib/client-ip";

/**
 * Emails a magic link (Supabase signInWithOtp, shouldCreateUser false: only purchasers, invited
 * editors and admins have accounts). The rules live in lib/auth/sign-in.ts.
 */
export async function requestMagicLinkAction(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const h = await headers();
  const callerIp = clientIp(h);
  return requestMagicLink(
    { email: formData.get("email"), next: formData.get("next"), honeypot: formData.get(HONEYPOT_FIELD) },
    {
      mode: hasSupabase ? "live" : isDemo() ? "demo" : "unavailable",
      allow: allowRequest,
      hash: hashKeyPart,
      clientIp: callerIp,
      origin: resolveOrigin({
        // Production pins the link to the site URL; previews and local runs use the request's host,
        // where the PKCE cookie is (lib/deploy.ts pinnedSiteUrlFromEnv).
        siteUrl: pinnedSiteUrl,
        host: h.get("host"),
        forwardedHost: h.get("x-forwarded-host"),
        forwardedProto: h.get("x-forwarded-proto"),
        fallbackUrl: siteUrl,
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
