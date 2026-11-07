import { z } from "zod";
import { EMAIL_ERROR, NEWSLETTER_AUDIENCE_VALUES, NEWSLETTER_SOURCES } from "./newsletter-shared";

/**
 * Newsletter sign-up (SPEC 7 `subscribers`, 13.6 double opt-in). The form schema runs on the
 * server; the client form imports newsletter-shared.ts (no zod), which this module re-exports. The
 * confirmation token is an HMAC-SHA256 signature over the subscriber id and an expiry, so the link
 * in the email carries no email address. Web Crypto works in Node, the edge runtime and the
 * browser; nothing here reads env or stores anything. The secret (env.NEWSLETTER_SECRET) is passed
 * in by server code only.
 */

// The constants and types the browser form needs live in newsletter-shared.ts (no zod there).
export {
  EMAIL_ERROR,
  NEWSLETTER_AUDIENCE_VALUES,
  NEWSLETTER_AUDIENCES,
  NEWSLETTER_HONEYPOT,
  NEWSLETTER_IDLE,
  NEWSLETTER_SOURCES,
  isNewsletterAudience,
  type NewsletterAudience,
  type NewsletterSource,
  type NewsletterState,
} from "./newsletter-shared";

/** How long a confirmation link works. */
export const CONFIRM_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

/** RFC 5321 caps an address at 254 characters. */
const MAX_EMAIL_LENGTH = 254;

/**
 * The form fields after validation. `email` is trimmed and lowercased (the database trigger does
 * the same). An empty audience is no audience.
 */
export const newsletterFormSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(MAX_EMAIL_LENGTH, { message: EMAIL_ERROR })
    .pipe(z.email({ message: EMAIL_ERROR })),
  audience: z
    .union([z.enum(NEWSLETTER_AUDIENCE_VALUES), z.literal("")])
    .optional()
    .transform((v) => (v ? v : null)),
  source: z.enum(NEWSLETTER_SOURCES).default("quiz_results"),
});

export type NewsletterForm = z.infer<typeof newsletterFormSchema>;

/** True when the honeypot field came back with anything in it. */
export function isHoneypotFilled(value: FormDataEntryValue | null | undefined): boolean {
  return typeof value === "string" ? value.trim() !== "" : value != null;
}

// ---------------------------------------------------------------------------------------------
// Confirmation tokens: "v1.<base64url payload>.<base64url signature>"
// ---------------------------------------------------------------------------------------------

const TOKEN_VERSION = "v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

interface TokenPayload {
  /** subscribers.id */
  sid: string;
  /** Expiry, Unix seconds. */
  exp: number;
}

export type VerifyResult =
  | { ok: true; subscriberId: string; expiresAt: Date }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" };

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function hmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  if (secret.length < 16) throw new Error("NEWSLETTER_SECRET must be at least 16 characters");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

/** Signs a confirmation token for a subscriber row. */
export async function signConfirmToken(
  subscriberId: string,
  secret: string,
  opts: { now?: Date; ttlSeconds?: number } = {},
): Promise<string> {
  if (!UUID.test(subscriberId)) throw new Error("signConfirmToken: subscriberId must be a uuid");
  const now = opts.now ?? new Date();
  const ttl = opts.ttlSeconds ?? CONFIRM_TOKEN_TTL_SECONDS;
  const payload: TokenPayload = { sid: subscriberId.toLowerCase(), exp: Math.floor(now.getTime() / 1000) + ttl };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signed = `${TOKEN_VERSION}.${body}`;
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), encoder.encode(signed));
  return `${signed}.${toBase64Url(new Uint8Array(signature))}`;
}

/**
 * Checks a token's signature (constant time, through Web Crypto) and then its expiry. The payload
 * is only trusted after the signature checks out.
 */
export async function verifyConfirmToken(
  token: string | null | undefined,
  secret: string,
  opts: { now?: Date } = {},
): Promise<VerifyResult> {
  if (typeof token !== "string" || token.length > 512) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return { ok: false, reason: "malformed" };
  const [version, body, sig] = parts as [string, string, string];
  const signature = fromBase64Url(sig);
  const payloadBytes = fromBase64Url(body);
  if (!signature || !payloadBytes || signature.length !== 32) return { ok: false, reason: "malformed" };

  const valid = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(secret, "verify"),
    signature,
    encoder.encode(`${version}.${body}`),
  );
  if (!valid) return { ok: false, reason: "bad_signature" };

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const parsed = z.object({ sid: z.string().regex(UUID), exp: z.number().int().positive() }).safeParse(payload);
  if (!parsed.success) return { ok: false, reason: "malformed" };

  const now = opts.now ?? new Date();
  if (parsed.data.exp * 1000 <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, subscriberId: parsed.data.sid, expiresAt: new Date(parsed.data.exp * 1000) };
}

/** The link in the confirmation email. `baseUrl` is the site origin. */
export function confirmUrl(baseUrl: string, token: string): string {
  const url = new URL("/newsletter/confirm", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

/** The confirmation email. Plain words, no tracking pixels, nothing about the reader but the link. */
export function confirmationEmail(link: string): { subject: string; text: string; html: string } {
  const subject = "Confirm your VC Careers sign-up";
  const text = [
    "Someone, hopefully you, asked to get VC Careers news at this address.",
    "",
    "Confirm here:",
    link,
    "",
    "The link works for 7 days. If you did not ask for this, ignore this email and we will not write again.",
    "",
    "VC Careers, venturacountycareers.com",
  ].join("\n");
  const safeLink = link.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const html = [
    "<p>Someone, hopefully you, asked to get VC Careers news at this address.</p>",
    `<p><a href="${safeLink}">Confirm your sign-up</a></p>`,
    "<p>The link works for 7 days. If you did not ask for this, ignore this email and we will not write again.</p>",
    "<p>VC Careers, venturacountycareers.com</p>",
  ].join("");
  return { subject, text, html };
}
