import { describe, expect, it, vi } from "vitest";
import { acceptPath, inviteEditorFlow, inviteSchema, type InviteDeps, type UserLinkResult } from "./invite";

const EMPLOYER = { id: "00000000-0000-4000-8000-000000000042", name: "Example Clinic" };
const NOW = new Date("2026-10-28T18:00:00Z");

type Mail = Parameters<InviteDeps["sendEmail"]>[0];

function fakes(overrides: Partial<InviteDeps> = {}) {
  const deps = {
    createUserLink: vi.fn(
      async (_email: string): Promise<UserLinkResult> => ({ kind: "ok", userId: "user-new", tokenHash: "hash-new", linkType: "invite", isNewUser: true }),
    ),
    getMember: vi.fn(async (_e: string, _u: string): Promise<{ role: "owner" | "editor"; acceptedAt: string | null } | null> => null),
    addEditor: vi.fn(async (_e: string, _u: string, _at: string) => ({ ok: true as const })),
    sendEmail: vi.fn(async (_m: Mail) => ({ sent: true })),
    ...overrides,
  };
  return deps;
}

const request = (email: string) => ({ employer: EMPLOYER, inviterEmail: "owner@example.com", email, siteUrl: "https://venturacountycareers.com/", now: NOW });

function acceptUrl(tokenHash: string, type: string): string {
  const url = new URL("https://venturacountycareers.com/auth/callback");
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  url.searchParams.set("next", acceptPath(EMPLOYER.id));
  return url.toString();
}

describe("inviteSchema", () => {
  it("trims and lowercases, and rejects non-addresses", () => {
    expect(inviteSchema.parse({ email: "  Pat@Example.COM " })).toEqual({ email: "pat@example.com" });
    const bad = inviteSchema.safeParse({ email: "pat" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]?.message).toBe("Enter an email address, like name@example.com.");
  });
});

describe("inviteEditorFlow", () => {
  it("creates the user, adds an editor row awaiting acceptance and emails a token link to /auth/callback", async () => {
    const deps = fakes();
    const r = await inviteEditorFlow(deps, request("editor@example.com"));
    expect(r).toEqual({ ok: true, message: "We sent an invitation to editor@example.com. They can edit the listing and write posts once they accept." });
    expect(deps.createUserLink).toHaveBeenCalledWith("editor@example.com");
    expect(deps.addEditor).toHaveBeenCalledWith(EMPLOYER.id, "user-new", NOW.toISOString());
    const mail = vi.mocked(deps.sendEmail).mock.calls[0]?.[0];
    expect(mail?.to).toBe("editor@example.com");
    expect(mail?.subject).toBe("You're invited to help manage Example Clinic on VC Careers");
    expect(mail?.text).toContain(`Accept and sign in: ${acceptUrl("hash-new", "invite")}`);
    expect(mail?.text).toContain("https://venturacountycareers.com/sign-in");
    expect(mail?.text).not.toMatch(/!/);
  });

  it("uses a magic link for someone who already has an account", async () => {
    const deps = fakes({
      createUserLink: vi.fn(async (): Promise<UserLinkResult> => ({ kind: "ok", userId: "user-existing", tokenHash: "hash-old", linkType: "magiclink", isNewUser: false })),
    });
    const r = await inviteEditorFlow(deps, request("someone@example.com"));
    expect(r.ok).toBe(true);
    expect(deps.addEditor).toHaveBeenCalledWith(EMPLOYER.id, "user-existing", NOW.toISOString());
    expect(vi.mocked(deps.sendEmail).mock.calls[0]?.[0].text).toContain(acceptUrl("hash-old", "magiclink"));
  });

  it("does not add someone twice, and re-sends a pending invitation", async () => {
    const accepted = fakes({ getMember: vi.fn(async () => ({ role: "editor" as const, acceptedAt: "2026-10-01T00:00:00Z" })) });
    expect(await inviteEditorFlow(accepted, request("editor@example.com"))).toEqual({ ok: false, message: "editor@example.com is already on your team." });
    expect(accepted.addEditor).not.toHaveBeenCalled();
    expect(accepted.sendEmail).not.toHaveBeenCalled();

    const pending = fakes({ getMember: vi.fn(async () => ({ role: "editor" as const, acceptedAt: null })) });
    expect(await inviteEditorFlow(pending, request("editor@example.com"))).toEqual({ ok: true, message: "We sent the invitation to editor@example.com again." });
    expect(pending.addEditor).not.toHaveBeenCalled();
    expect(pending.sendEmail).toHaveBeenCalledTimes(1);
  });

  it("refuses the owner's own address and reports failures plainly", async () => {
    const deps = fakes();
    expect(await inviteEditorFlow(deps, request("Owner@Example.com"))).toMatchObject({ ok: false, message: expect.stringMatching(/your own email/) });
    expect(deps.createUserLink).not.toHaveBeenCalled();

    const failing = fakes({ createUserLink: vi.fn(async (): Promise<UserLinkResult> => ({ kind: "error", message: "rate limited" })) });
    expect(await inviteEditorFlow(failing, request("editor@example.com"))).toEqual({ ok: false, message: "We couldn't send the invitation. Try again in a few minutes." });
    expect(failing.addEditor).not.toHaveBeenCalled();

    const unsent = fakes({ sendEmail: vi.fn(async () => ({ sent: false, error: "provider down" })) });
    const r = await inviteEditorFlow(unsent, request("editor@example.com"));
    expect(r).toEqual({ ok: false, message: "We added editor@example.com to your team, but the invitation email did not go out. Send it again in a few minutes." });
  });
});
