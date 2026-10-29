import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

describe("clientIp", () => {
  it("prefers Netlify's client connection header over anything the client can send", () => {
    expect(
      clientIp(
        new Headers({
          "x-nf-client-connection-ip": "203.0.113.9",
          "x-forwarded-for": "192.0.2.1, 10.0.0.1",
          "x-real-ip": "198.51.100.2",
          "x-vercel-forwarded-for": "198.51.100.77",
        }),
      ),
    ).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": " 2001:db8::1 " }))).toBe("2001:db8::1");
  });

  it("then takes the first x-forwarded-for entry, then x-real-ip", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1, 10.0.0.1", "x-real-ip": "198.51.100.2" }))).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-real-ip": " 198.51.100.2 " }))).toBe("198.51.100.2");
    expect(clientIp(new Headers({ "x-nf-client-connection-ip": " ", "x-forwarded-for": "192.0.2.1" }))).toBe("192.0.2.1");
  });

  it("no longer trusts x-vercel-forwarded-for, which nothing sets on Netlify", () => {
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "203.0.113.50", "x-forwarded-for": "192.0.2.1" }))).toBe("192.0.2.1");
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "203.0.113.50" }))).toBe("unknown");
  });

  it("is unknown when no header is set or the headers are blank", () => {
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": " , ", "x-real-ip": "", "x-nf-client-connection-ip": "" }))).toBe("unknown");
  });
});
