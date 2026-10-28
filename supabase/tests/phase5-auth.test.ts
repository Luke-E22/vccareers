/**
 * Phase 5 auth reads and invitation acceptance against the real migrations (PGlite), with the real
 * lib/auth and lib/data code over the supabase-js emulator:
 * - acceptPendingInvites (/auth/callback) and acceptInvite (/dashboard/team/accept) accept editor
 *   invitations only. An unaccepted owner row is a purchase held for admin review and stays
 *   unaccepted, so following the welcome email or an invite link never grants a listing.
 * - awaitingOwnerReview tells the sign-in page who is waiting on review.
 * - The context source reads claim_pending and email_domain through employer_private_state() as
 *   the signed-in user, without the service role.
 *
 * Fixture employers and people are fictional (example domains).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ service: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => holder.service }));
vi.mock("@/lib/data/supabase", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/data/supabase")>();
  return { ...original, serviceDbOrNull: () => holder.service };
});

import type { PGlite } from "@electric-sql/pglite";
import { emulateSupabase } from "@/lib/billing/__fixtures__/pglite-supabase";
import { acceptPendingInvites, awaitingOwnerReview, supabaseContextSource } from "@/lib/auth/supabase-source";
import { acceptInvite } from "@/lib/data/dashboard";
import type { Db } from "@/lib/data/supabase";
import { createTestDb } from "./db";

const id = (n: number) => `72000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const EMP = { member: id(1), pending: id(2) } as const;
const USER = { owner: id(101), held: id(102), editor: id(103), editor2: id(104), claimant: id(105), stranger: id(106) } as const;

let db: PGlite;
const asUserDb = (userId: string) => emulateSupabase(db, { role: "authenticated", userId }) as unknown as Db;

async function acceptedAt(employerId: string, userId: string): Promise<string | null | undefined> {
  const { rows } = await db.query<{ accepted_at: string | null }>("select accepted_at from employer_users where employer_id = $1 and user_id = $2", [employerId, userId]);
  return rows[0]?.accepted_at;
}

beforeAll(async () => {
  db = await createTestDb();
  holder.service = emulateSupabase(db);
  await db.exec(`
    insert into auth.users (id, email) values
      ('${USER.owner}', 'owner@member.example'),
      ('${USER.held}', 'someone@other.example'),
      ('${USER.editor}', 'editor@member.example'),
      ('${USER.editor2}', 'second@member.example'),
      ('${USER.claimant}', 'claimant@gmail.example'),
      ('${USER.stranger}', 'someone@elsewhere.example');

    insert into public.employers (id, slug, name, status, published, website, email_domain, claim_pending, claim_requested_email) values
      ('${EMP.member}', 'example-member', 'Example Member Co', 'member', true, 'https://member.example', 'member.example', false, null),
      ('${EMP.pending}', 'example-pending', 'Example Pending Co', 'basic', true, 'https://pending.example', 'pending.example', true, 'claimant@gmail.example');

    insert into public.employer_users (employer_id, user_id, role, invited_at, accepted_at) values
      ('${EMP.member}', '${USER.owner}', 'owner', now(), now()),
      -- A second purchase of a listing that already has a member: held for admin review.
      ('${EMP.member}', '${USER.held}', 'owner', now(), null),
      -- Team invitations from the dashboard.
      ('${EMP.member}', '${USER.editor}', 'editor', now(), null),
      ('${EMP.member}', '${USER.editor2}', 'editor', now(), null),
      ('${EMP.pending}', '${USER.claimant}', 'owner', now(), now());
  `);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("invitation acceptance never accepts a held owner row", () => {
  it("/auth/callback (acceptPendingInvites) accepts the user's editor invitations only", async () => {
    await acceptPendingInvites(USER.held);
    expect(await acceptedAt(EMP.member, USER.held)).toBeNull();

    await acceptPendingInvites(USER.editor);
    expect(await acceptedAt(EMP.member, USER.editor)).not.toBeNull();
  });

  it("/dashboard/team/accept (acceptInvite) refuses the held owner row and accepts an editor", async () => {
    expect(await acceptInvite(EMP.member, USER.held)).toBe(false);
    expect(await acceptedAt(EMP.member, USER.held)).toBeNull();

    expect(await acceptInvite(EMP.member, USER.editor2)).toBe(true);
    expect(await acceptedAt(EMP.member, USER.editor2)).not.toBeNull();
    // Already on the team: still true, nothing changes.
    expect(await acceptInvite(EMP.member, USER.owner)).toBe(true);
  });

  it("tells the sign-in page who is waiting for review", async () => {
    expect(await awaitingOwnerReview(asUserDb(USER.held), USER.held)).toBe(true);
    expect(await awaitingOwnerReview(asUserDb(USER.owner), USER.owner)).toBe(false);
    expect(await awaitingOwnerReview(asUserDb(USER.editor), USER.editor)).toBe(false);
  });
});

describe("the employer context reads private claim fields as the user", () => {
  it("returns claim_pending and email_domain for the caller's own listing only", async () => {
    expect(await supabaseContextSource(asUserDb(USER.claimant)).privateFields(EMP.pending)).toEqual({
      claim_pending: true,
      email_domain: "pending.example",
    });
    expect(await supabaseContextSource(asUserDb(USER.owner)).privateFields(EMP.member)).toEqual({
      claim_pending: false,
      email_domain: "member.example",
    });
    expect(await supabaseContextSource(asUserDb(USER.stranger)).privateFields(EMP.pending)).toBeNull();
    // The held purchaser is not an employer user of the member's listing.
    expect(await supabaseContextSource(asUserDb(USER.held)).privateFields(EMP.member)).toBeNull();
  });
});
