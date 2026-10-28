/**
 * The caller's IP address for rate limit keys (hashed with hashKeyPart before use, never stored).
 *
 * On Vercel, x-vercel-forwarded-for and x-real-ip are set by the platform, and x-forwarded-for is
 * overwritten with the client address, so none can be forged there. Elsewhere (local dev, another
 * proxy) the first x-forwarded-for entry is the best guess. One helper, so every form reads the
 * same headers in the same order. "unknown" when none is present.
 */
export function clientIp(headers: Pick<Headers, "get">): string {
  const first = (value: string | null) => value?.split(",")[0]?.trim() || null;
  return first(headers.get("x-vercel-forwarded-for")) ?? first(headers.get("x-real-ip")) ?? first(headers.get("x-forwarded-for")) ?? "unknown";
}
