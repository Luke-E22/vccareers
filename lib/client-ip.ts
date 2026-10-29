/**
 * The caller's IP address for rate limit keys (hashed with hashKeyPart before use, never stored).
 *
 * Order:
 * 1. x-nf-client-connection-ip: Netlify sets it to the client's address on requests to functions,
 *    and it is the one client-IP header Netlify says it keeps (it survived the 2022 removal of the
 *    other x-nf- headers). x-forwarded-for on Netlify is not guaranteed, and its first entry can
 *    come from the client.
 * 2. The first x-forwarded-for entry: the best guess elsewhere (Vercel overwrites it with the
 *    client address; local dev and other proxies pass it through).
 * 3. x-real-ip.
 * "unknown" when none is present. One helper, so every form reads the same headers in the same order.
 *
 * Off Netlify a client could send its own x-nf-client-connection-ip; behind another host, put a
 * proxy in front that strips it. Netlify CLI and local dev do not set it.
 * [CONFIRM: on the first Netlify deploy, x-nf-client-connection-ip reaches the Next server function
 * and Netlify overwrites a value the client sends]
 */
export const NETLIFY_CLIENT_IP_HEADER = "x-nf-client-connection-ip";

export function clientIp(headers: Pick<Headers, "get">): string {
  const first = (value: string | null) => value?.split(",")[0]?.trim() || null;
  return first(headers.get(NETLIFY_CLIENT_IP_HEADER)) ?? first(headers.get("x-forwarded-for")) ?? first(headers.get("x-real-ip")) ?? "unknown";
}
