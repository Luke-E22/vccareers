import { deployTarget, type DeployTarget } from "@/lib/deploy";

/**
 * The caller's IP address for rate limit keys (hashed with hashKeyPart before use, never stored).
 * One helper, so every form and route reads the same header the same way.
 *
 * Which header counts depends on the host (lib/deploy.ts deployTarget):
 * - Netlify: only x-nf-client-connection-ip, and only when it is one valid IPv4 or IPv6 address.
 *   It is the one client-IP header Netlify says it keeps (it survived the 2022 removal of the other
 *   x-nf- headers). Netlify gives no guarantee for x-forwarded-for, whose first entry the visitor
 *   can set, so it is never read there; a list ("1.1.1.1, 2.2.2.2") could mean Netlify appended to
 *   a value the visitor sent, so it is refused too.
 * - Vercel (fallback): only x-forwarded-for, as one valid address (Vercel overwrites it with the
 *   client address). x-nf-client-connection-ip is not read there, since a visitor could send it.
 * - No host (next dev, next start, CI, e2e): x-nf-client-connection-ip, then the first
 *   x-forwarded-for entry, then x-real-ip, unchecked, so local runs and the e2e specs (which send
 *   their own x-forwarded-for per test) keep working.
 *
 * Otherwise "unknown": every such request then shares one rate limit bucket (fails closed), and
 * the first one in a process logs a warning (never the header values).
 *
 * [CONFIRM: on the first Netlify deploy, x-nf-client-connection-ip reaches the Next server function
 * as one address, and Netlify overwrites a value the client sends; if the warning appears in the
 * function log, the rate limits are sharing one bucket]
 */
export const NETLIFY_CLIENT_IP_HEADER = "x-nf-client-connection-ip";

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** True for exactly one IPv4 or IPv6 address: no list, port, brackets or zone. */
export function isSingleIpAddress(value: string): boolean {
  if (IPV4.test(value)) return true;
  if (!value.includes(":") || !/^[0-9a-f:.]+$/i.test(value)) return false;
  try {
    // The WHATWG URL parser validates IPv6 (and IPv4-mapped forms) the same in Node and the browser.
    new URL(`http://[${value}]/`);
    return true;
  } catch {
    return false;
  }
}

let warned = false;

function unknownOnHost(host: string, header: string): "unknown" {
  if (!warned) {
    warned = true;
    console.warn(`[client-ip] ${host}: no single valid client address in ${header}; rate limits use the shared "unknown" key`);
  }
  return "unknown";
}

/** The header's value when it is one valid address, else "unknown" (logged once per process). */
function trustedHeader(headers: Pick<Headers, "get">, header: string, host: string): string {
  const value = headers.get(header)?.trim();
  return value && isSingleIpAddress(value) ? value : unknownOnHost(host, header);
}

export function clientIp(headers: Pick<Headers, "get">, target: Pick<DeployTarget, "host"> = deployTarget()): string {
  if (target.host === "netlify") return trustedHeader(headers, NETLIFY_CLIENT_IP_HEADER, "Netlify");
  if (target.host === "vercel") return trustedHeader(headers, "x-forwarded-for", "Vercel");
  const first = (value: string | null) => value?.split(",")[0]?.trim() || null;
  return first(headers.get(NETLIFY_CLIENT_IP_HEADER)) ?? first(headers.get("x-forwarded-for")) ?? first(headers.get("x-real-ip")) ?? "unknown";
}
