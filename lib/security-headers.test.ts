import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { SECURITY_HEADERS } from "./security-headers";

function headersFor(source: string): Record<string, string> {
  return Object.fromEntries(SECURITY_HEADERS.filter((r) => r.source === source).flatMap((r) => r.headers.map((h) => [h.key, h.value])));
}

describe("security headers", () => {
  it("are what next.config.ts serves", async () => {
    expect(await nextConfig.headers?.()).toEqual(SECURITY_HEADERS);
  });

  it("send only the origin as referrer by default, and nothing from pages with ids or tokens in the URL", () => {
    expect(headersFor("/:path*")).toEqual({ "Referrer-Policy": "strict-origin-when-cross-origin", "X-Content-Type-Options": "nosniff" });
    for (const source of ["/quiz/results/:path*", "/auth/:path*", "/newsletter/:path*", "/join/welcome", "/sign-in"]) {
      expect(headersFor(source), source).toEqual({ "Referrer-Policy": "no-referrer" });
    }
    // The stricter rules come after the default, so they win where both match.
    const order = SECURITY_HEADERS.map((r) => r.source);
    expect(order[0]).toBe("/:path*");
  });

  it("keep admin and the dashboard out of other sites' frames", () => {
    for (const source of ["/admin", "/admin/:path*", "/dashboard", "/dashboard/:path*"]) {
      expect(headersFor(source), source).toEqual({ "X-Frame-Options": "DENY", "Content-Security-Policy": "frame-ancestors 'none'" });
    }
  });
});
