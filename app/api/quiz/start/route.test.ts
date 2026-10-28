/**
 * POST /api/quiz/start with the school lookup, the rate limit and the counter mocked. The school
 * is fictional test data. What matters: only an active school code reaches the counter, the IP
 * is used only through hashKeyPart, and bad bodies never count.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/schools", () => ({
  getActiveSchool: vi.fn(async (raw: string) => (raw.trim().toLowerCase() === "example-high" ? { code: "example-high", schoolName: "Example High School", district: null } : null)),
}));
vi.mock("@/lib/data/admin-ops", () => ({ recordQuizStart: vi.fn(async () => true) }));
vi.mock("@/lib/data/supabase", () => ({ serviceDbOrNull: vi.fn(() => ({ fake: "service-db" })) }));
vi.mock("@/lib/rate-limit", () => ({
  allowRequest: vi.fn(async () => true),
  hashKeyPart: vi.fn(async (value: string) => `hash(${value.length})`),
}));

import { recordQuizStart } from "@/lib/data/admin-ops";
import { getActiveSchool } from "@/lib/data/schools";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { POST, STARTS_PER_WINDOW, WINDOW_SECONDS } from "./route";

const IP = "203.0.113.7";

function post(body: string | null, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3400/api/quiz/start", {
    method: "POST",
    body: body ?? undefined,
    headers: { "content-type": "text/plain;charset=UTF-8", "x-forwarded-for": `${IP}, 10.0.0.1`, ...headers },
  });
}

beforeEach(() => {
  vi.mocked(recordQuizStart).mockClear();
  vi.mocked(getActiveSchool).mockClear();
  vi.mocked(allowRequest).mockClear();
  vi.mocked(allowRequest).mockResolvedValue(true);
  vi.mocked(hashKeyPart).mockClear();
});

describe("POST /api/quiz/start", () => {
  it("counts a start with no school when the body is empty or {}", async () => {
    for (const body of [null, "", "{}"]) {
      const res = await POST(post(body));
      expect(res.status).toBe(204);
    }
    expect(recordQuizStart).toHaveBeenCalledTimes(3);
    for (const call of vi.mocked(recordQuizStart).mock.calls) expect(call[1]).toBeNull();
    expect(getActiveSchool).not.toHaveBeenCalled();
  });

  it("keeps an active school code, in its canonical form", async () => {
    const res = await POST(post(JSON.stringify({ school: "Example-High" })));
    expect(res.status).toBe(204);
    expect(getActiveSchool).toHaveBeenCalledWith("Example-High");
    expect(recordQuizStart).toHaveBeenCalledWith({ fake: "service-db" }, "example-high");
  });

  it("counts an unknown or inactive code as a start with no school", async () => {
    const res = await POST(post(JSON.stringify({ school: "retired-high" })));
    expect(res.status).toBe(204);
    expect(recordQuizStart).toHaveBeenCalledWith({ fake: "service-db" }, null);
  });

  it("refuses malformed JSON, unknown keys and oversized bodies without counting", async () => {
    expect((await POST(post("{not json"))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ school: "example-high", email: "a@example.com" })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ school: 42 })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ school: "x".repeat(600) })))).status).toBe(413);
    expect(recordQuizStart).not.toHaveBeenCalled();
  });

  it("refuses a cross-site origin and allows same-site or no origin", async () => {
    expect((await POST(post("{}", { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(post("{}", { origin: "http://localhost:3400" }))).status).toBe(204);
    expect(recordQuizStart).toHaveBeenCalledTimes(1);
  });

  it("rate limits by a hash of the first forwarded IP and never passes the IP on", async () => {
    vi.mocked(allowRequest).mockResolvedValueOnce(false);
    expect((await POST(post("{}"))).status).toBe(429);
    expect(recordQuizStart).not.toHaveBeenCalled();
    expect(hashKeyPart).toHaveBeenCalledWith(IP);
    const [key, limit, windowSeconds] = vi.mocked(allowRequest).mock.calls[0]!;
    expect(key).toBe(`quiz-start:hash(${IP.length})`);
    expect(key).not.toContain(IP);
    expect(limit).toBe(STARTS_PER_WINDOW);
    expect(windowSeconds).toBe(WINDOW_SECONDS);

    await POST(post(JSON.stringify({ school: "example-high" })));
    expect(JSON.stringify(vi.mocked(recordQuizStart).mock.calls)).not.toContain(IP);
  });
});
