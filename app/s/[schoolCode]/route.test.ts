/**
 * /s/[schoolCode] with an injected school lookup. The school is fictional test data.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/schools", () => ({
  getActiveSchool: vi.fn(async (code: string) =>
    code === "example-high" ? { code, schoolName: "Example High School", district: null } : null,
  ),
}));

import { getActiveSchool } from "@/lib/data/schools";
import { createSchoolRedirect, type SchoolLookup } from "./handler";
import { GET } from "./route";

const EXAMPLE = { code: "example-high", schoolName: "Example High School", district: "Example Unified" };

function call(handler: ReturnType<typeof createSchoolRedirect>, code: string, origin = "http://localhost:3400") {
  const request = new NextRequest(`${origin}/s/${encodeURIComponent(code)}?utm=x`);
  return handler(request, { params: Promise.resolve({ schoolCode: code }) });
}

describe("/s/[schoolCode]", () => {
  it("an active code sets the cookie and redirects to /quiz?school=<code>", async () => {
    const lookup = vi.fn<SchoolLookup>(async (code) => (code === "example-high" ? EXAMPLE : null));
    const response = await call(createSchoolRedirect(lookup), "example-high");
    expect(lookup).toHaveBeenCalledWith("example-high");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3400/quiz?school=example-high");
    expect(response.headers.get("cache-control")).toBe("private, no-store");

    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^vcc_school=example-high;/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=7776000/); // 90 days
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).not.toMatch(/HttpOnly/i);
    expect(cookie).not.toMatch(/Secure/i); // http in dev
  });

  it("uses the canonical code from the lookup, not the typed one", async () => {
    const lookup = vi.fn<SchoolLookup>(async () => EXAMPLE);
    const response = await call(createSchoolRedirect(lookup), "Example-High");
    expect(lookup).toHaveBeenCalledWith("example-high");
    expect(response.headers.get("location")).toBe("http://localhost:3400/quiz?school=example-high");
  });

  it("marks the cookie Secure on https", async () => {
    const response = await call(createSchoolRedirect(async () => EXAMPLE), "example-high", "https://venturacountycareers.com");
    expect(response.headers.get("location")).toBe("https://venturacountycareers.com/quiz?school=example-high");
    expect(response.headers.get("set-cookie")).toMatch(/Secure/i);
  });

  it("an unknown code redirects to /quiz and sets nothing", async () => {
    const response = await call(createSchoolRedirect(async () => null), "unknown-code");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3400/quiz");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("a malformed code never reaches the lookup", async () => {
    const lookup = vi.fn<SchoolLookup>(async () => EXAMPLE);
    for (const code of ["", "../admin", "a b", "x_y", "<script>", "a".repeat(80)]) {
      const response = await call(createSchoolRedirect(lookup), code);
      expect(response.headers.get("location"), code).toBe("http://localhost:3400/quiz");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it("a lookup that throws still sends the taker to the quiz", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await call(
      createSchoolRedirect(async () => {
        throw new Error("down");
      }),
      "example-high",
    );
    expect(response.headers.get("location")).toBe("http://localhost:3400/quiz");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("the route handler uses getActiveSchool", async () => {
    const ok = await GET(new NextRequest("http://localhost:3400/s/example-high"), { params: Promise.resolve({ schoolCode: "example-high" }) });
    expect(ok.headers.get("location")).toBe("http://localhost:3400/quiz?school=example-high");
    const unknown = await GET(new NextRequest("http://localhost:3400/s/nope"), { params: Promise.resolve({ schoolCode: "nope" }) });
    expect(unknown.headers.get("location")).toBe("http://localhost:3400/quiz");
    expect(getActiveSchool).toHaveBeenCalledTimes(2);
  });
});
