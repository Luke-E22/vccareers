import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { LAPSE_CRON_PATH, describeLapseCronResponse, planLapseCron, runLapseCron, type LapseCronDeps } from "./lapse-cron";

const SECRET = "test-cron-secret-0123456789";
const PRODUCTION = { siteUrl: "https://venturacountycareers.com", secret: SECRET, deployContext: "production" };

function fakeFetch(status: number, body: unknown) {
  return vi.fn<LapseCronDeps["fetch"]>(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body }));
}

describe("planLapseCron", () => {
  it("calls /api/cron/lapse on the site URL with the bearer secret", () => {
    expect(planLapseCron(PRODUCTION)).toEqual({
      ok: true,
      url: "https://venturacountycareers.com/api/cron/lapse",
      headers: { authorization: `Bearer ${SECRET}`, accept: "application/json" },
    });
  });

  it("uses only the origin of URL", () => {
    const plan = planLapseCron({ ...PRODUCTION, siteUrl: "https://vccareer.netlify.app/some/path?x=1" });
    expect(plan.ok && plan.url).toBe("https://vccareer.netlify.app/api/cron/lapse");
  });

  it("runs only for production", () => {
    for (const deployContext of ["deploy-preview", "branch-deploy", "dev"]) {
      expect(planLapseCron({ ...PRODUCTION, deployContext })).toEqual({ ok: false, reason: `not the production deploy (${deployContext})` });
    }
    // Netlify schedules only the production deploy; without a context it trusts that.
    expect(planLapseCron({ ...PRODUCTION, deployContext: undefined }).ok).toBe(true);
  });

  it("skips without the secret or a usable URL", () => {
    expect(planLapseCron({ ...PRODUCTION, secret: undefined })).toEqual({ ok: false, reason: "CRON_SECRET is not set" });
    expect(planLapseCron({ ...PRODUCTION, secret: "  " })).toEqual({ ok: false, reason: "CRON_SECRET is not set" });
    expect(planLapseCron({ ...PRODUCTION, siteUrl: undefined })).toEqual({ ok: false, reason: "URL is not set" });
    expect(planLapseCron({ ...PRODUCTION, siteUrl: "venturacountycareers.com" })).toEqual({ ok: false, reason: "URL is not set" });
    expect(planLapseCron({ ...PRODUCTION, siteUrl: "ftp://venturacountycareers.com" })).toEqual({ ok: false, reason: "URL is not an http(s) address" });
  });
});

describe("runLapseCron", () => {
  it("sends one GET with the bearer header and logs the counts, never the secret", async () => {
    const fetch = fakeFetch(200, { lapsed: 2, employersLapsed: 1, placementsEnded: 1, reminders: 3, emails: 4, note: "ignored" });
    const lines: string[] = [];
    expect(await runLapseCron(PRODUCTION, { fetch, log: (l) => lines.push(l) })).toBe("ok");
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`https://venturacountycareers.com${LAPSE_CRON_PATH}`);
    expect(init.method).toBe("GET");
    expect(init.headers.authorization).toBe(`Bearer ${SECRET}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(lines).toEqual(["[lapse-cron] /api/cron/lapse answered 200 lapsed=2 employersLapsed=1 placementsEnded=1 reminders=3 emails=4"]);
    expect(lines.join("\n")).not.toContain(SECRET);
  });

  it("reports a refused or failed run without the response body", async () => {
    const lines: string[] = [];
    const log = (l: string) => lines.push(l);
    expect(await runLapseCron(PRODUCTION, { fetch: fakeFetch(401, { error: "unauthorized" }), log })).toBe("failed");
    expect(await runLapseCron(PRODUCTION, { fetch: fakeFetch(500, { error: "lapse job failed" }), log })).toBe("failed");
    expect(lines).toEqual(["[lapse-cron] /api/cron/lapse answered 401", "[lapse-cron] /api/cron/lapse answered 500"]);
  });

  it("says when the database is not configured", () => {
    expect(describeLapseCronResponse(200, { skipped: "database not configured" })).toBe(
      "/api/cron/lapse answered 200 (skipped: database not configured)",
    );
    expect(describeLapseCronResponse(502, "<html>bad gateway</html>")).toBe("/api/cron/lapse answered 502");
  });

  it("never throws: a network error or a timeout is logged by name only", async () => {
    const lines: string[] = [];
    const failing = vi.fn<LapseCronDeps["fetch"]>(async () => {
      throw new TypeError(`fetch failed for Bearer ${SECRET}`);
    });
    expect(await runLapseCron(PRODUCTION, { fetch: failing, log: (l) => lines.push(l) })).toBe("failed");
    const timingOut = vi.fn<LapseCronDeps["fetch"]>(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    expect(await runLapseCron(PRODUCTION, { fetch: timingOut, log: (l) => lines.push(l), timeoutMs: 25_000 })).toBe("failed");
    expect(lines).toEqual(["[lapse-cron] request failed (TypeError)", "[lapse-cron] stopped waiting after 25 s; the job may still finish"]);
    expect(lines.join("\n")).not.toContain(SECRET);
  });

  it("skips outside production without calling the route", async () => {
    const fetch = fakeFetch(200, {});
    const lines: string[] = [];
    expect(await runLapseCron({ ...PRODUCTION, deployContext: "deploy-preview" }, { fetch, log: (l) => lines.push(l) })).toBe("skipped");
    expect(fetch).not.toHaveBeenCalled();
    expect(lines).toEqual(["[lapse-cron] skipped: not the production deploy (deploy-preview)"]);
  });
});

describe("netlify/functions/lapse-cron.mts", () => {
  const source = readFileSync(fileURLToPath(new URL("../functions/lapse-cron.mts", import.meta.url)), "utf8");

  it("is scheduled daily at 15:00 UTC, as the Vercel cron was", () => {
    expect(source).toMatch(/export const config = \{ schedule: "0 15 \* \* \*" \};/);
  });

  it("reads URL and CRON_SECRET from the runtime environment", () => {
    expect(source).toContain("process.env.URL");
    expect(source).toContain("process.env.CRON_SECRET");
  });
});
