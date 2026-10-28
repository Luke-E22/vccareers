import { SCHOOL_COOKIE, SCHOOL_COOKIE_MAX_AGE, normalizeSchoolCode } from "@/lib/quiz/school-code";

/**
 * Client-side writes to the vcc_school attribution cookie (it is not HttpOnly by design, so the
 * quiz can clear it without a round trip). Same attributes as the /s/[schoolCode] route.
 */
function secureFlag(): string {
  return window.location.protocol === "https:" ? "; Secure" : "";
}

export function rememberSchoolCookie(code: string): void {
  const normalized = normalizeSchoolCode(code);
  if (!normalized) return;
  document.cookie = `${SCHOOL_COOKIE}=${normalized}; Path=/; Max-Age=${SCHOOL_COOKIE_MAX_AGE}; SameSite=Lax${secureFlag()}`;
}

export function forgetSchoolCookie(): void {
  document.cookie = `${SCHOOL_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secureFlag()}`;
}
