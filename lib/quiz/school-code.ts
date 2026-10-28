/**
 * School attribution (SPEC 6 `/s/[schoolCode]`, 7 `school_codes`, 9.5). A school code is a slug
 * such as `oxnard-high`: it names a school, never a person. Pure and client-safe, so the quiz flow
 * can clear the cookie without a round trip.
 */

/** The attribution cookie: the code, path /, 90 days, SameSite=Lax, not HttpOnly. */
export const SCHOOL_COOKIE = "vcc_school";
export const SCHOOL_COOKIE_MAX_AGE = 60 * 60 * 24 * 90;

export const SCHOOL_CODE_MAX_LENGTH = 64;

/** Same rule as public.is_slug in the database. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A school code as stored, or null when the input cannot be one. Trims and lowercases, so a code
 * typed as `Oxnard-High` still works. Never looks anything up.
 */
export function normalizeSchoolCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  if (code.length === 0 || code.length > SCHOOL_CODE_MAX_LENGTH || !SLUG.test(code)) return null;
  return code;
}
