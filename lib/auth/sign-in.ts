/**
 * The magic link request behind /sign-in (SPEC 5: Server Actions + zod, honeypot, rate limit).
 * Pure apart from the injected deps, so lib/auth/sign-in.test.ts runs it with a mocked
 * signInWithOtp; app/sign-in/actions.ts supplies the real ones. No server-only import, so the
 * client form can share the state type and messages.
 */
import { z } from "zod";
import { authCallbackUrl, safeNextPath } from "./config";

export const SIGN_IN_MESSAGES = {
  emailRequired: "Enter your email address.",
  emailInvalid: "Enter an email address like name@company.com.",
  rateLimited: "Too many sign-in requests from here. Wait 15 minutes, then try again.",
  providerRateLimited: "Too many sign-in emails were requested. Wait a minute, then try again.",
  sendFailed: "We could not send the link. Try again in a minute. If it keeps failing, contact us.",
  unavailable: "Sign-in is not available right now. Try again later.",
  demo: "Demo mode: no account system is connected, so no email was sent.",
} as const;

export type SignInState =
  | { status: "idle" }
  | { status: "invalid"; email: string; fieldErrors: { email?: string } }
  | { status: "error"; email: string; message: string }
  | { status: "sent"; email: string }
  | { status: "demo"; email: string };

export const SIGN_IN_IDLE: SignInState = { status: "idle" };

/** The honeypot input's name. People never see it; a filled value means a bot. */
export const HONEYPOT_FIELD = "website";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, SIGN_IN_MESSAGES.emailRequired)
  .max(254, SIGN_IN_MESSAGES.emailInvalid)
  .pipe(z.email(SIGN_IN_MESSAGES.emailInvalid));

/** Per client IP and per address, in a 15-minute window. Supabase adds its own per-address limit. */
export const SIGN_IN_LIMITS = { perIp: 10, perEmail: 3, windowSeconds: 15 * 60 } as const;

export interface OtpError {
  message: string;
  code?: string;
  status?: number;
}

export interface SignInWithOtpParams {
  email: string;
  options: { shouldCreateUser: false; emailRedirectTo: string };
}

export interface MagicLinkDeps {
  /** live: Supabase configured; demo: no Supabase outside production; unavailable: no Supabase in production. */
  mode: "live" | "demo" | "unavailable";
  allow(key: string, limit: number, windowSeconds: number): Promise<boolean>;
  hash(value: string): Promise<string>;
  clientIp: string;
  /** Origin for the emailed link (lib/auth/config.ts resolveOrigin). */
  origin: string;
  signInWithOtp(params: SignInWithOtpParams): Promise<{ error: OtpError | null }>;
  log?(message: string): void;
}

export interface MagicLinkInput {
  email: unknown;
  next: unknown;
  honeypot: unknown;
}

/**
 * Errors that mean "no account for this address". Shown as sent, so the form never reveals who
 * has an account (only purchasers, invited editors and admins do).
 */
const NO_ACCOUNT_CODES = new Set(["otp_disabled", "signup_disabled", "user_not_found"]);
const RATE_LIMIT_CODES = new Set(["over_email_send_rate_limit", "over_request_rate_limit"]);

function isNoAccount(error: OtpError): boolean {
  if (error.code && NO_ACCOUNT_CODES.has(error.code)) return true;
  return /signups? not allowed/i.test(error.message);
}

function isRateLimited(error: OtpError): boolean {
  return (error.code !== undefined && RATE_LIMIT_CODES.has(error.code)) || error.status === 429;
}

export async function requestMagicLink(input: MagicLinkInput, deps: MagicLinkDeps): Promise<SignInState> {
  const typed = typeof input.email === "string" ? input.email.trim() : "";

  if (typeof input.honeypot === "string" && input.honeypot.trim() !== "") {
    return { status: "sent", email: typed };
  }

  const parsed = emailSchema.safeParse(typed);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? SIGN_IN_MESSAGES.emailInvalid;
    return { status: "invalid", email: typed, fieldErrors: { email: message } };
  }
  const email = parsed.data;

  if (deps.mode === "demo") return { status: "demo", email };
  if (deps.mode === "unavailable") return { status: "error", email, message: SIGN_IN_MESSAGES.unavailable };

  const [ipKey, emailKey] = await Promise.all([deps.hash(deps.clientIp), deps.hash(email)]);
  const { perIp, perEmail, windowSeconds } = SIGN_IN_LIMITS;
  const ipOk = await deps.allow(`sign-in:ip:${ipKey}`, perIp, windowSeconds);
  const emailOk = ipOk && (await deps.allow(`sign-in:email:${emailKey}`, perEmail, windowSeconds));
  if (!ipOk || !emailOk) return { status: "error", email, message: SIGN_IN_MESSAGES.rateLimited };

  const emailRedirectTo = authCallbackUrl(deps.origin, { next: safeNextPath(input.next) });
  let result: { error: OtpError | null };
  try {
    result = await deps.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo } });
  } catch (err) {
    deps.log?.(`[auth] signInWithOtp threw: ${err instanceof Error ? err.message : String(err)}`);
    return { status: "error", email, message: SIGN_IN_MESSAGES.sendFailed };
  }

  const { error } = result;
  if (!error || isNoAccount(error)) return { status: "sent", email };
  if (isRateLimited(error)) return { status: "error", email, message: SIGN_IN_MESSAGES.providerRateLimited };
  deps.log?.(`[auth] signInWithOtp failed: ${error.code ?? error.status ?? ""} ${error.message}`);
  return { status: "error", email, message: SIGN_IN_MESSAGES.sendFailed };
}
