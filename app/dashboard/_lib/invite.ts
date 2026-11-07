/**
 * Inviting an editor (dashboard Team, SPEC 10.4). The flow is written against injected
 * dependencies so it is unit-tested with fakes; lib/data/dashboard.ts supplies the real ones
 * (Supabase auth admin and the service role, used only from the owner-checked Server Action).
 *
 * The auth admin creates the invited user (generateLink type "invite"), or, for someone who already
 * has an account, makes a magic link (type "magiclink"). Either way we email our own link to
 * /auth/callback with the hashed token (authCallbackUrl), which works on any device; the callback
 * signs them in, accepts pending invitations and opens /dashboard/team/accept. Supabase's own
 * action_link is never emailed: it lands with the session in the URL fragment, which a server
 * route cannot read (lib/auth/config authCallbackUrl).
 *
 * The employer_users row is an editor with invited_at now and accepted_at null until they accept.
 */
import { z } from "zod";
import { authCallbackUrl } from "@/lib/auth/config";
import type { EmailMessage } from "@/lib/email/send";

export const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Enter an email address, like name@example.com." }).max(254, { error: "That email address is too long." })),
});

export type UserLinkResult =
  | { kind: "ok"; userId: string; tokenHash: string; linkType: "invite" | "magiclink"; isNewUser: boolean }
  | { kind: "error"; message: string };

export interface InviteDeps {
  /** auth.admin.generateLink: invite (creating the user) or, when the account exists, magiclink. */
  createUserLink(email: string): Promise<UserLinkResult>;
  getMember(employerId: string, userId: string): Promise<{ role: "owner" | "editor"; acceptedAt: string | null } | null>;
  addEditor(employerId: string, userId: string, invitedAt: string): Promise<{ ok: true } | { ok: false; message: string }>;
  sendEmail(message: EmailMessage): Promise<{ sent: boolean; error?: string }>;
}

export interface InviteRequest {
  employer: { id: string; name: string };
  inviterEmail: string;
  email: string;
  siteUrl: string;
  now: Date;
}

export type InviteResult = { ok: true; message: string } | { ok: false; message: string };

export function acceptPath(employerId: string): string {
  return `/dashboard/team/accept?employer=${encodeURIComponent(employerId)}`;
}

/** The invitation email. The employer's name is theirs; nothing is added in their voice. */
export function inviteEmail({ to, employerName, acceptUrl, signInUrl }: { to: string; employerName: string; acceptUrl: string; signInUrl: string }): EmailMessage {
  return {
    to,
    subject: `You're invited to help manage ${employerName} on VC Careers`,
    text: [
      `You've been added as an editor for ${employerName} on VC Careers (venturacountycareers.com).`,
      "",
      "Editors can update the directory listing and write news posts.",
      "",
      `Accept and sign in: ${acceptUrl}`,
      "",
      `The link works once. If it has expired, sign in at ${signInUrl} with this email address.`,
      "",
      "If you weren't expecting this, you can ignore this email.",
    ].join("\n"),
  };
}

const TRY_AGAIN = "We couldn't send the invitation. Try again in a few minutes.";

export async function inviteEditorFlow(deps: InviteDeps, req: InviteRequest): Promise<InviteResult> {
  const email = req.email.trim().toLowerCase();
  if (email === req.inviterEmail.trim().toLowerCase()) {
    return { ok: false, message: "That's your own email. Invite someone else on your team." };
  }

  const link = await deps.createUserLink(email);
  if (link.kind === "error") return { ok: false, message: TRY_AGAIN };

  const member = await deps.getMember(req.employer.id, link.userId);
  if (member?.acceptedAt) return { ok: false, message: `${email} is already on your team.` };
  if (!member) {
    const added = await deps.addEditor(req.employer.id, link.userId, req.now.toISOString());
    if (!added.ok) return { ok: false, message: TRY_AGAIN };
  }

  const next = acceptPath(req.employer.id);
  const base = req.siteUrl.replace(/\/+$/, "");
  const sent = await deps.sendEmail(
    inviteEmail({
      to: email,
      employerName: req.employer.name,
      acceptUrl: authCallbackUrl(base, { next, tokenHash: link.tokenHash, type: link.linkType }),
      signInUrl: `${base}/sign-in`,
    }),
  );
  if (!sent.sent) {
    return { ok: false, message: `We added ${email} to your team, but the invitation email did not go out. Send it again in a few minutes.` };
  }
  return {
    ok: true,
    message: member
      ? `We sent the invitation to ${email} again.`
      : `We sent an invitation to ${email}. They can edit the listing and write posts once they accept.`,
  };
}
