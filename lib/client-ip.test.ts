import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, isSingleIpAddress } from "./client-ip";

const NETLIFY = { host: "netlify" } as const;
const VERCEL = { host: "vercel" } as const;
const NO_HOST = { host: null } as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("clientIp on Netlify", () => {
  it("uses x-nf-client-connection-ip over anything the client can send", () => {
    expect(
      clientIp(
        new Headers({
          "x-nf-client-connection-ip": "203.0.113.9",
          "x-forwarded-for": "192.0.2.1, 10.0.0.1",
          "x-real-ip": "198.51.100.2",
          "x-vercel-forwarded-for": "198.51.100.77",
        }),
        NETLIFY,
      ),
    ).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": " 2001:db8::1 " }), NETLIFY)).toBe("2001:db8::1");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": "::ffff:192.0.2.5" }), NETLIFY)).toBe("::ffff:192.0.2.5");
  });

  it("is unknown when only x-forwarded-for or x-real-ip is set (the visitor controls them)", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }), NETLIFY)).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1, 10.0.0.1", "x-real-ip": "198.51.100.2" }), NETLIFY)).toBe("unknown");
    expect(clientIp(new Headers(), NETLIFY)).toBe("unknown");
  });

  it("is unknown when the Netlify header holds a list or anything but one address", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const value of ["1.1.1.1, 2.2.2.2", "1.1.1.1,2.2.2.2", "203.0.113.9:443", "[2001:db8::1]", "fe80::1%eth0", "999.1.1.1", "01.2.3.4", "unknown", "abc", " "]) {
      expect(clientIp(new Headers({ "x-nf-client-connection-ip": value, "x-forwarded-for": "192.0.2.1" }), NETLIFY), value).toBe("unknown");
    }
  });

  it("reads the deploy target from the build when none is passed", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "production");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }))).toBe("unknown");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "deploy-preview");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }))).toBe("unknown");
  });

  it("logs once per process, without the header values", async () => {
    vi.resetModules();
    const fresh = await import("./client-ip");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fresh.clientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }), NETLIFY);
    fresh.clientIp(new Headers({ "x-nf-client-connection-ip": "1.1.1.1, 2.2.2.2" }), NETLIFY);
    expect(fresh.clientIp(new Headers({ "x-nf-client-connection-ip": "203.0.113.9" }), NETLIFY)).toBe("203.0.113.9");
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("x-nf-client-connection-ip");
    expect(message).not.toMatch(/192\.0\.2\.1|1\.1\.1\.1/);
  });
});

describe("clientIp on Vercel (fallback)", () => {
  it("uses x-forwarded-for as one address, never the Netlify header", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1", "x-nf-client-connection-ip": "203.0.113.9" }), VERCEL)).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": "203.0.113.9" }), VERCEL)).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1, 10.0.0.1" }), VERCEL)).toBe("unknown");
  });
});

describe("clientIp with no host (next dev, next start, CI, e2e)", () => {
  it("takes the Netlify header, then the first x-forwarded-for entry, then x-real-ip", () => {
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": "203.0.113.9", "x-forwarded-for": "192.0.2.1" }), NO_HOST)).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1, 10.0.0.1", "x-real-ip": "198.51.100.2" }), NO_HOST)).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-real-ip": " 198.51.100.2 " }), NO_HOST)).toBe("198.51.100.2");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": " ", "x-forwarded-for": "192.0.2.1" }), NO_HOST)).toBe("192.0.2.1");
  });

  it("is the default outside a host build, so the e2e specs' own x-forwarded-for still gives each test a bucket", () => {
    vi.stubEnv("VCC_NETLIFY_CONTEXT", "");
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("VERCEL_ENV", "");
    expect(clientIp(new Headers({ "x-forwarded-for": "e2e-1234" }))).toBe("e2e-1234");
  });

  it("no longer trusts x-vercel-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "203.0.113.50", "x-forwarded-for": "192.0.2.1" }), NO_HOST)).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "203.0.113.50" }), NO_HOST)).toBe("unknown");
  });

  it("is unknown when no header is set or the headers are blank", () => {
    expect(clientIp(new Headers(), NO_HOST)).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": " , ", "x-real-ip": "", "x-nf-client-connection-ip": "" }), NO_HOST)).toBe("unknown");
  });
});

describe("isSingleIpAddress", () => {
  it("accepts one IPv4 or IPv6 address only", () => {
    for (const ok of ["0.0.0.0", "203.0.113.9", "255.255.255.255", "::1", "2001:db8::1", "2001:0db8:0000:0000:0000:ff00:0042:8329", "::ffff:192.0.2.5"]) {
      expect(isSingleIpAddress(ok), ok).toBe(true);
    }
    for (const bad of ["", "256.1.1.1", "1.2.3", "1.2.3.4.5", "1.1.1.1, 2.2.2.2", "1.2.3.4:80", "[::1]", "2001:db8::1::2", "fe80::1%eth0", "localhost", "::g"]) {
      expect(isSingleIpAddress(bad), bad).toBe(false);
    }
  });
});
