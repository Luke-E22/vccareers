/**
 * The daily lapse job's trigger (was the Vercel Cron in vercel.json): GET <site>/api/cron/lapse
 * with `Authorization: Bearer <CRON_SECRET>`. Netlify adds no header of its own to a Scheduled
 * Function's work, so the function sends the bearer itself. The route
 * (app/api/cron/lapse/route.ts) does the work in the Next server function.
 *
 * Pure, with no imports, so it is unit-tested (lapse-cron.test.ts) and bundles with the Netlify
 * function on its own (Netlify bundles functions outside Next, without the @/ path alias).
 *
 * Logging: the outcome, the HTTP status and the job's counts. Never the secret, the header or the
 * response body.
 */

export const LAPSE_CRON_PATH = "/api/cron/lapse";

/**
 * Scheduled Functions stop after 30 seconds; give up waiting a little before that. The route runs
 * in the Next server function (60 second limit) and can still finish after the trigger stops waiting.
 * [CONFIRM: Netlify's current Scheduled Function and synchronous function limits, and that one run
 * of the lapse job fits]
 */
export const LAPSE_CRON_TIMEOUT_MS = 25_000;

/** The counts the route answers with (lib/billing/webhooks.ts CronResult). */
const COUNT_KEYS = ["lapsed", "employersLapsed", "placementsEnded", "reminders", "emails"] as const;

export type LapseCronPlan = { ok: true; url: string; headers: Record<string, string> } | { ok: false; reason: string };

export interface LapseCronInput {
  /** process.env.URL: the site's main address, set by Netlify at runtime in functions. */
  siteUrl: string | undefined;
  /** process.env.CRON_SECRET (Netlify UI, Functions scope). */
  secret: string | undefined;
  /** The Netlify function context's deploy.context, when the runtime gives one. */
  deployContext: string | undefined;
}

/**
 * The request to send, or why not. Runs only for production: Netlify schedules only the published
 * production deploy, and a run started anywhere else (netlify functions:invoke, netlify dev) is
 * skipped. With no context at all it trusts Netlify's own rule.
 */
export function planLapseCron({ siteUrl, secret, deployContext }: LapseCronInput): LapseCronPlan {
  const context = deployContext?.trim();
  if (context && context !== "production") return { ok: false, reason: `not the production deploy (${context})` };
  const token = secret?.trim();
  if (!token) return { ok: false, reason: "CRON_SECRET is not set" };
  let base: URL;
  try {
    base = new URL(siteUrl?.trim() ?? "");
  } catch {
    return { ok: false, reason: "URL is not set" };
  }
  if (base.protocol !== "https:" && base.protocol !== "http:") return { ok: false, reason: "URL is not an http(s) address" };
  return {
    ok: true,
    url: new URL(LAPSE_CRON_PATH, base.origin).toString(),
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
  };
}

/** One log line for a response: the status and the job's counts, never the body as sent. */
export function describeLapseCronResponse(status: number, body: unknown): string {
  const counts =
    body && typeof body === "object"
      ? COUNT_KEYS.flatMap((key) => {
          const value = (body as Record<string, unknown>)[key];
          return typeof value === "number" && Number.isFinite(value) ? [`${key}=${value}`] : [];
        })
      : [];
  const skipped = body && typeof body === "object" && "skipped" in body ? " (skipped: database not configured)" : "";
  return `${LAPSE_CRON_PATH} answered ${status}${counts.length ? ` ${counts.join(" ")}` : ""}${skipped}`;
}

export interface LapseCronDeps {
  fetch: (url: string, init: { method: "GET"; headers: Record<string, string>; signal?: AbortSignal }) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
  }>;
  log: (line: string) => void;
  timeoutMs?: number;
}

export type LapseCronOutcome = "skipped" | "ok" | "failed";

/** Plans, sends and logs one run. Never throws. */
export async function runLapseCron(input: LapseCronInput, deps: LapseCronDeps): Promise<LapseCronOutcome> {
  const plan = planLapseCron(input);
  if (!plan.ok) {
    deps.log(`[lapse-cron] skipped: ${plan.reason}`);
    return "skipped";
  }
  try {
    const response = await deps.fetch(plan.url, {
      method: "GET",
      headers: plan.headers,
      signal: AbortSignal.timeout(deps.timeoutMs ?? LAPSE_CRON_TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    deps.log(`[lapse-cron] ${describeLapseCronResponse(response.status, body)}`);
    return response.ok ? "ok" : "failed";
  } catch (err) {
    const name = err instanceof Error ? err.name : "Error";
    deps.log(
      name === "TimeoutError" || name === "AbortError"
        ? `[lapse-cron] stopped waiting after ${Math.round((deps.timeoutMs ?? LAPSE_CRON_TIMEOUT_MS) / 1000)} s; the job may still finish`
        : `[lapse-cron] request failed (${name})`,
    );
    return "failed";
  }
}
