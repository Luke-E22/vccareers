import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

describe("clientIp", () => {
  it("prefers the platform headers, then the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "203.0.113.9", "x-real-ip": "198.51.100.2", "x-forwarded-for": "192.0.2.1, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": " 198.51.100.2 ", "x-forwarded-for": "192.0.2.1" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1, 10.0.0.1" }))).toBe("192.0.2.1");
  });

  it("is unknown when no header is set or the headers are blank", () => {
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": " , ", "x-real-ip": "" }))).toBe("unknown");
  });
});
