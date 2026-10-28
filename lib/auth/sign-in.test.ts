import { describe, expect, it, vi } from "vitest";
import { SIGN_IN_LIMITS, SIGN_IN_MESSAGES, requestMagicLink, type MagicLinkDeps, type OtpError } from "./sign-in";

function deps(over: Partial<MagicLinkDeps> = {}) {
  const signInWithOtp = vi.fn(async () => ({ error: null as OtpError | null }));
  const allow = vi.fn(async () => true);
  const d: MagicLinkDeps = {
    mode: "live",
    allow,
    hash: async (value) => `h(${value})`,
    clientIp: "203.0.113.7",
    origin: "https://vccareer.example",
    signInWithOtp,
    log: vi.fn(),
    ...over,
  };
  return d;
}

const input = (email: unknown, extra: { next?: unknown; honeypot?: unknown } = {}) => ({
  email,
  next: extra.next ?? "/dashboard",
  honeypot: extra.honeypot ?? "",
});

describe("requestMagicLink validation", () => {
  it("asks for an email when it is blank", async () => {
    const d = deps();
    expect(await requestMagicLink(input("   "), d)).toEqual({
      status: "invalid",
      email: "",
      fieldErrors: { email: SIGN_IN_MESSAGES.emailRequired },
    });
    expect(await requestMagicLink(input(null), d)).toMatchObject({ fieldErrors: { email: SIGN_IN_MESSAGES.emailRequired } });
    expect(d.signInWithOtp).not.toHaveBeenCalled();
  });

  it("rejects something that is not an address and keeps what was typed", async () => {
    const d = deps();
    for (const bad of ["pat", "pat@", "@curri.com", "pat curri@curri.com", `${"a".repeat(250)}@x.com`]) {
      const state = await requestMagicLink(input(bad), d);
      expect(state, bad).toEqual({ status: "invalid", email: bad.trim(), fieldErrors: { email: SIGN_IN_MESSAGES.emailInvalid } });
    }
    expect(d.signInWithOtp).not.toHaveBeenCalled();
  });

  it("treats a filled honeypot as sent without sending or counting", async () => {
    const d = deps();
    expect(await requestMagicLink(input("pat@curri.com", { honeypot: "http://spam.example" }), d)).toEqual({
      status: "sent",
      email: "pat@curri.com",
    });
    expect(d.signInWithOtp).not.toHaveBeenCalled();
    expect(d.allow).not.toHaveBeenCalled();
  });
});

describe("requestMagicLink sending", () => {
  it("calls signInWithOtp without creating users, with the callback and a safe next", async () => {
    const d = deps();
    const state = await requestMagicLink(input("  Pat@Curri.com ", { next: "/dashboard/posts/new" }), d);
    expect(state).toEqual({ status: "sent", email: "pat@curri.com" });
    expect(d.signInWithOtp).toHaveBeenCalledTimes(1);
    expect(d.signInWithOtp).toHaveBeenCalledWith({
      email: "pat@curri.com",
      options: {
        shouldCreateUser: false,
        emailRedirectTo: "https://vccareer.example/auth/callback?next=%2Fdashboard%2Fposts%2Fnew",
      },
    });
  });

  it("never puts an off-site next into the emailed link", async () => {
    const d = deps();
    await requestMagicLink(input("pat@curri.com", { next: "https://evil.example" }), d);
    expect(d.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({ options: expect.objectContaining({ emailRedirectTo: "https://vccareer.example/auth/callback?next=%2Fdashboard" }) }),
    );
  });

  it("rate limits per hashed IP and per hashed address", async () => {
    const d = deps();
    await requestMagicLink(input("pat@curri.com"), d);
    const { perIp, perEmail, windowSeconds } = SIGN_IN_LIMITS;
    expect(d.allow).toHaveBeenCalledWith("sign-in:ip:h(203.0.113.7)", perIp, windowSeconds);
    expect(d.allow).toHaveBeenCalledWith("sign-in:email:h(pat@curri.com)", perEmail, windowSeconds);
  });

  it("stops at the rate limit without calling Supabase", async () => {
    const d = deps({ allow: vi.fn(async (key: string) => !key.startsWith("sign-in:email:")) });
    expect(await requestMagicLink(input("pat@curri.com"), d)).toEqual({
      status: "error",
      email: "pat@curri.com",
      message: SIGN_IN_MESSAGES.rateLimited,
    });
    expect(d.signInWithOtp).not.toHaveBeenCalled();
  });

  it("answers the same for an address with no account (no account enumeration)", async () => {
    for (const error of [
      { message: "Signups not allowed for otp", code: "otp_disabled", status: 422 },
      { message: "User not found", code: "user_not_found", status: 400 },
      { message: "Signups not allowed for otp", status: 422 },
    ]) {
      const d = deps({ signInWithOtp: vi.fn(async () => ({ error })) });
      expect(await requestMagicLink(input("nobody@example.com"), d)).toEqual({ status: "sent", email: "nobody@example.com" });
    }
  });

  it("says to wait when Supabase rate limits the email", async () => {
    const d = deps({
      signInWithOtp: vi.fn(async () => ({ error: { message: "For security purposes...", code: "over_email_send_rate_limit", status: 429 } })),
    });
    expect(await requestMagicLink(input("pat@curri.com"), d)).toMatchObject({
      status: "error",
      message: SIGN_IN_MESSAGES.providerRateLimited,
    });
  });

  it("reports other failures generically and logs them", async () => {
    const d = deps({ signInWithOtp: vi.fn(async () => ({ error: { message: "SMTP down", status: 500 } })) });
    expect(await requestMagicLink(input("pat@curri.com"), d)).toMatchObject({ status: "error", message: SIGN_IN_MESSAGES.sendFailed });
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("SMTP down"));

    const throwing = deps({ signInWithOtp: vi.fn(async () => Promise.reject(new Error("network"))) });
    expect(await requestMagicLink(input("pat@curri.com"), throwing)).toMatchObject({ status: "error", message: SIGN_IN_MESSAGES.sendFailed });
  });
});

describe("requestMagicLink without Supabase", () => {
  it("validates, then reports demo mode without sending", async () => {
    const d = deps({ mode: "demo" });
    expect(await requestMagicLink(input("pat@curri.com"), d)).toEqual({ status: "demo", email: "pat@curri.com" });
    expect(await requestMagicLink(input("pat"), d)).toMatchObject({ status: "invalid" });
    expect(d.signInWithOtp).not.toHaveBeenCalled();
  });

  it("says sign-in is unavailable in production", async () => {
    const d = deps({ mode: "unavailable" });
    expect(await requestMagicLink(input("pat@curri.com"), d)).toEqual({
      status: "error",
      email: "pat@curri.com",
      message: SIGN_IN_MESSAGES.unavailable,
    });
    expect(d.signInWithOtp).not.toHaveBeenCalled();
  });
});
