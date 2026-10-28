/**
 * 20261028003000_admin.sql on PGlite: the audit table's grants, admin_employers (filters, paging,
 * the career type arrays), admin_update_employer (audit, the status rule, no career type cap for
 * admin), the claim queue with approve and reject effects (PROGRESS.md Phase 5 "Next"), and the
 * admin featured placement functions.
 *
 * Fixtures are fictional (example.com addresses, "Example" and "Sample" employers).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb } from "./db";

const id = (prefix: number, n: number) => `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const IND = id(71, 1);
const CT = Array.from({ length: 12 }, (_, i) => id(72, i + 1));
const EMP = {
  pending: id(73, 1), // basic listing with a pending claim
  member: id(73, 2), // member listing with an owner, plus a held purchase
  hidden: id(73, 3), // hidden, unpublished, no claim
  lapsed: id(73, 4), // lapsed listing, old owner, no claim
};
const USER = {
  claimant: id(74, 1),
  memberOwner: id(74, 2),
  heldBuyer: id(74, 3),
  lapsedOwner: id(74, 4),
};
const MS = {
  claimant: id(75, 1),
  memberOwn: id(75, 2),
  held: id(75, 3),
  lapsedOld: id(75, 4),
};
const FP = { pendingHeld: id(76, 1), memberHeld: id(76, 2), memberPaid: id(76, 3) };
const POST = { oldLapsed: id(77, 1), claimantPublished: id(77, 2), claimantDraft: id(77, 3), memberPost: id(77, 4) };
const HELD = "Held until the listing claim is approved";
const ADMIN = "luke@vccareer.example";
const RIASEC = `'{"r":4,"i":4,"a":4,"s":4,"e":4,"c":4}'::jsonb`;

async function load(db: PGlite) {
  const careerTypes = CT.map((ct, i) => `('${ct}', 'test-type-${String(i + 1).padStart(2, "0")}', 'Test type ${String(i + 1).padStart(2, "0")}', '${IND}', 'Test summary.', ${RIASEC}, true)`).join(",\n");
  await db.exec(`
    insert into public.industries (id, slug, name, sort_order) values ('${IND}', 'manufacturing', 'Manufacturing', 1);
    insert into public.career_types (id, slug, title, industry_id, summary, riasec, published) values ${careerTypes};

    insert into auth.users (id, email) values
      ('${USER.claimant}', 'claimer@sample-mail.example'),
      ('${USER.memberOwner}', 'owner@member.example'),
      ('${USER.heldBuyer}', 'buyer@other.example'),
      ('${USER.lapsedOwner}', 'old@lapsed.example');

    insert into public.employers
      (id, slug, name, industry_id, hq_city, cities, status, published, email_domain, claim_pending, claim_requested_email,
       outreach_status, contact_name, priority, claimed_at)
    values
      ('${EMP.pending}', 'example-basic-co', 'Example Basic Co', '${IND}', 'Oxnard', array['Oxnard'], 'basic', true,
       'example-basic.example', true, 'Claimer@Sample-Mail.example', 'contacted', 'Pat Example', 1, null),
      ('${EMP.member}', 'sample-member-co', 'Sample Member Co', '${IND}', 'Ventura', array['Ventura', 'Camarillo'], 'member', true,
       'member.example', false, null, 'member', null, 2, '2026-09-01T00:00:00Z'),
      ('${EMP.hidden}', 'example-hidden-co', 'Example Hidden Co', null, 'Los Angeles', array[]::text[], 'hidden', false,
       null, false, null, 'not_contacted', null, null, null),
      ('${EMP.lapsed}', 'sample-lapsed-co', 'Sample 100% Lapsed Co', '${IND}', 'Simi Valley', array['Simi Valley'], 'lapsed', true,
       'lapsed.example', false, null, 'declined', null, 3, '2025-01-01T00:00:00Z');

    insert into public.employer_users (employer_id, user_id, role, invited_at, accepted_at) values
      ('${EMP.pending}', '${USER.claimant}', 'owner', '2026-10-20T12:00:00Z', '2026-10-20T12:00:00Z'),
      ('${EMP.member}', '${USER.memberOwner}', 'owner', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z'),
      ('${EMP.member}', '${USER.heldBuyer}', 'owner', '2026-10-21T12:00:00Z', null),
      ('${EMP.lapsed}', '${USER.lapsedOwner}', 'owner', '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z');

    insert into public.employer_career_types (employer_id, career_type_id, note) values
      ('${EMP.member}', '${CT[0]}', 'hires new grads'),
      ('${EMP.member}', '${CT[1]}', null);

    insert into public.memberships (id, employer_id, tier, status, stripe_customer_id, stripe_subscription_id, current_period_end, grace_until) values
      ('${MS.claimant}', '${EMP.pending}', 'monthly', 'active', 'cus_claimant', 'sub_claimant', now() + interval '300 days', now() + interval '314 days'),
      ('${MS.memberOwn}', '${EMP.member}', 'annual', 'active', 'cus_member', 'sub_member', now() + interval '200 days', now() + interval '214 days'),
      ('${MS.held}', '${EMP.member}', 'weekly', 'active', 'cus_held', 'sub_held', now() + interval '360 days', now() + interval '374 days'),
      ('${MS.lapsedOld}', '${EMP.lapsed}', 'annual', 'lapsed', 'cus_old', 'sub_old', now() - interval '100 days', now() - interval '86 days');

    insert into public.featured_placements (id, employer_id, stripe_subscription_item_id, status, weight, notes) values
      ('${FP.pendingHeld}', '${EMP.pending}', 'si_pending', 'paused', 1, '${HELD}'),
      ('${FP.memberHeld}', '${EMP.member}', 'si_held', 'paused', 1, '${HELD}'),
      ('${FP.memberPaid}', '${EMP.member}', 'si_member', 'active', 2, null);

    insert into public.news_posts (id, employer_id, slug, type, title, status, published_at, period_key, created_at) values
      ('${POST.claimantPublished}', '${EMP.pending}', 'claimant-post', 'update', 'A claimant post', 'published', '2026-10-22T00:00:00Z', '2026-10', '2026-10-22T00:00:00Z'),
      ('${POST.claimantDraft}', '${EMP.pending}', 'claimant-draft', 'update', 'A claimant draft', 'draft', null, null, '2026-10-23T00:00:00Z'),
      ('${POST.oldLapsed}', '${EMP.pending}', 'older-post', 'update', 'An older post', 'published', '2026-01-05T00:00:00Z', '2026-01', '2026-01-05T00:00:00Z'),
      ('${POST.memberPost}', '${EMP.member}', 'member-post', 'update', 'A member post', 'published', '2026-10-22T00:00:00Z', '2026-10', '2026-10-22T00:00:00Z');
  `);
}

let db: PGlite;

async function fresh() {
  db = await createTestDb();
  await load(db);
}

type Q = Record<string, unknown>;

async function svc<T = Q>(sql: string, params: unknown[] = []): Promise<T[]> {
  return asService(db, async (tx) => (await tx.query<T>(sql, params)).rows);
}

async function one<T = Q>(sql: string, params: unknown[] = []): Promise<T> {
  const rows = await svc<T>(sql, params);
  if (!rows[0]) throw new Error(`no row: ${sql}`);
  return rows[0];
}

async function audit(action: string) {
  return svc<{ admin_email: string; action: string; target_table: string; target_id: string; changes: Q }>(
    "select admin_email, action, target_table, target_id, changes from public.admin_audit where action = $1 order by created_at",
    [action],
  );
}

describe("admin_audit and grants", () => {
  beforeAll(fresh, 30_000);
  afterAll(() => db.close());

  it("is closed to anon and authenticated", async () => {
    await expect(asAnon(db, (tx) => tx.query("select * from public.admin_audit"))).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, USER.memberOwner, (tx) =>
        tx.query("insert into public.admin_audit (admin_email, action, target_table) values ('x@example.com', 'employer.update', 'employers')"),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("lets the service role append and read, never edit or delete", async () => {
    await svc("insert into public.admin_audit (admin_email, action, target_table, target_id, changes) values ($1, 'employer.update', 'employers', $2, '{}')", [ADMIN, EMP.member]);
    expect((await audit("employer.update")).length).toBe(1);
    await expect(svc("update public.admin_audit set action = 'claim.approve'")).rejects.toThrow(/permission denied/);
    await expect(svc("delete from public.admin_audit")).rejects.toThrow(/permission denied/);
  });

  it("checks the email, action and target shapes", async () => {
    await expect(svc("insert into public.admin_audit (admin_email, action, target_table) values ('Luke@Example.com', 'employer.update', 'employers')")).rejects.toThrow(/check/);
    await expect(svc("insert into public.admin_audit (admin_email, action, target_table) values ('luke@example.com', 'update', 'employers')")).rejects.toThrow(/check/);
  });

  it("keeps every admin function from anon and authenticated", async () => {
    for (const call of [
      "select * from public.admin_employers()",
      "select * from public.admin_claim_queue()",
      `select public.admin_update_employer('${EMP.member}', '{}', 'x@example.com')`,
      `select public.admin_approve_claim('${EMP.pending}', '${USER.claimant}', 'x@example.com')`,
      `select public.admin_reject_claim('${EMP.pending}', '${USER.claimant}', 'x@example.com')`,
      `select public.admin_create_featured_placement('${EMP.member}', 1, null, 'x@example.com')`,
      `select public.admin_update_featured_placement('${FP.memberPaid}', '{}', 'x@example.com')`,
    ]) {
      await expect(asAnon(db, (tx) => tx.query(call)), call).rejects.toThrow(/permission denied/);
      await expect(asUser(db, USER.memberOwner, (tx) => tx.query(call)), call).rejects.toThrow(/permission denied/);
    }
  });
});

describe("admin_employers", () => {
  beforeAll(fresh, 30_000);
  afterAll(() => db.close());

  type Row = { slug: string; total_count: string | number; career_type_slugs: string[]; career_type_titles: string[]; industry_slug: string | null; outreach_status: string; contact_name: string | null };
  const list = (args: string) => svc<Row>(`select * from public.admin_employers(${args})`);

  it("lists every employer, unpublished and hidden too, by name, with the total", async () => {
    const rows = await list("");
    expect(rows.map((r) => r.slug)).toEqual(["example-basic-co", "example-hidden-co", "sample-lapsed-co", "sample-member-co"]);
    expect(Number(rows[0]!.total_count)).toBe(4);
    expect(rows[0]).toMatchObject({ industry_slug: "manufacturing", outreach_status: "contacted", contact_name: "Pat Example" });
  });

  it("returns career type slugs and titles in title order", async () => {
    const [member] = await list("p_q => 'sample member'");
    expect(member?.career_type_slugs).toEqual(["test-type-01", "test-type-02"]);
    expect(member?.career_type_titles).toEqual(["Test type 01", "Test type 02"]);
  });

  it("searches name, slug, hq city and site cities, case blind", async () => {
    expect((await list("p_q => 'CAMARILLO'")).map((r) => r.slug)).toEqual(["sample-member-co"]);
    expect((await list("p_q => 'los angeles'")).map((r) => r.slug)).toEqual(["example-hidden-co"]);
    expect((await list("p_q => 'basic-co'")).map((r) => r.slug)).toEqual(["example-basic-co"]);
  });

  it("treats LIKE wildcards in the search as text", async () => {
    expect((await list("p_q => '100%'")).map((r) => r.slug)).toEqual(["sample-lapsed-co"]);
    // "%" matches only the name with a literal percent sign; "_" matches nothing (no underscores).
    expect((await list("p_q => '%'")).map((r) => r.slug)).toEqual(["sample-lapsed-co"]);
    expect(await list("p_q => '_'")).toEqual([]);
  });

  it("filters by status and outreach status", async () => {
    expect((await list("p_status => 'hidden'")).map((r) => r.slug)).toEqual(["example-hidden-co"]);
    expect((await list("p_outreach => 'declined'")).map((r) => r.slug)).toEqual(["sample-lapsed-co"]);
    expect(await list("p_status => 'member', p_outreach => 'declined'")).toEqual([]);
  });

  it("pages with limit and offset, the total counting every match", async () => {
    const page = await list("p_limit => 2, p_offset => 2");
    expect(page.map((r) => r.slug)).toEqual(["sample-lapsed-co", "sample-member-co"]);
    expect(Number(page[0]!.total_count)).toBe(4);
  });
});

describe("admin_update_employer", () => {
  beforeEach(fresh, 30_000);
  afterAll(() => db.close());

  it("changes outreach fields and writes one audit row with from and to", async () => {
    const patch = { outreach_status: "interested", contact_email: "hr@member.example", priority: 1, next_followup_at: "2026-11-05T17:00:00Z" };
    const result = await one<{ r: { changes: Q } }>("select public.admin_update_employer($1, $2, $3) as r", [EMP.member, JSON.stringify(patch), ` ${ADMIN.toUpperCase()} `]);
    expect(Object.keys(result.r.changes).sort()).toEqual(["contact_email", "next_followup_at", "outreach_status", "priority"]);
    expect(result.r.changes.outreach_status).toEqual({ from: "member", to: "interested" });
    const row = await one("select outreach_status, contact_email, priority, next_followup_at from public.employers where id = $1", [EMP.member]);
    expect(row).toMatchObject({ outreach_status: "interested", contact_email: "hr@member.example", priority: 1 });
    const trail = await audit("employer.update");
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({ admin_email: ADMIN, target_table: "employers", target_id: EMP.member });
    expect(trail[0]!.changes.priority).toEqual({ from: 2, to: 1 });
  });

  it("writes no audit row when nothing changed", async () => {
    const result = await one<{ r: { changes: Q } }>("select public.admin_update_employer($1, $2, $3) as r", [EMP.member, JSON.stringify({ priority: 2 }), ADMIN]);
    expect(result.r.changes).toEqual({});
    expect(await audit("employer.update")).toEqual([]);
  });

  it("cuts long text in the audit trail", async () => {
    const notes = "n".repeat(500);
    await svc("select public.admin_update_employer($1, $2, $3)", [EMP.member, JSON.stringify({ outreach_notes: notes }), ADMIN]);
    const [entry] = await audit("employer.update");
    expect((entry!.changes.outreach_notes as { to: string }).to).toBe(`${"n".repeat(200)}...`);
    expect((await one<{ outreach_notes: string }>("select outreach_notes from public.employers where id = $1", [EMP.member])).outreach_notes).toBe(notes);
  });

  it("refuses a save from an editor opened before the listing changed, so a stale status never wins", async () => {
    const opened = (await one<{ updated_at: string }>("select updated_at::text from public.employers where id = $1", [EMP.pending])).updated_at;
    // A save with the time the editor was opened goes through.
    await svc("select public.admin_update_employer($1, $2, $3, null, $4::timestamptz)", [EMP.pending, JSON.stringify({ priority: 3 }), ADMIN, opened]);
    const now = (await one<{ updated_at: string }>("select updated_at::text from public.employers where id = $1", [EMP.pending])).updated_at;
    // Meanwhile billing makes the listing a member; the old form still says basic.
    await svc("update public.employers set status = 'member', updated_at = now() + interval '1 second' where id = $1", [EMP.pending]);
    await expect(
      svc("select public.admin_update_employer($1, $2, $3, null, $4::timestamptz)", [EMP.pending, JSON.stringify({ status: "basic", outreach_notes: "note" }), ADMIN, now]),
    ).rejects.toMatchObject({ code: "55000" });
    expect((await one("select status, outreach_notes from public.employers where id = $1", [EMP.pending]))).toEqual({ status: "member", outreach_notes: null });
    // Without the argument (older callers, the tests above) nothing is compared.
    await svc("select public.admin_update_employer($1, $2, $3)", [EMP.pending, JSON.stringify({ outreach_notes: "note" }), ADMIN]);
  });

  it("refuses fields outside the admin edit set", async () => {
    await expect(svc("select public.admin_update_employer($1, $2, $3)", [EMP.member, JSON.stringify({ name: "Renamed" }), ADMIN])).rejects.toThrow(/name cannot be changed here/);
    await expect(svc("select public.admin_update_employer($1, $2, $3)", [EMP.member, JSON.stringify({ claim_pending: true }), ADMIN])).rejects.toThrow(/cannot be changed here/);
  });

  it("sets status to hidden or basic, and member only with a live membership", async () => {
    await svc("select public.admin_update_employer($1, $2, $3)", [EMP.member, JSON.stringify({ status: "hidden", published: false }), ADMIN]);
    expect(await one("select status, published from public.employers where id = $1", [EMP.member])).toEqual({ status: "hidden", published: false });
    await svc("select public.admin_update_employer($1, $2, $3)", [EMP.member, JSON.stringify({ status: "member" }), ADMIN]);
    await expect(svc("select public.admin_update_employer($1, $2, $3)", [EMP.hidden, JSON.stringify({ status: "member" }), ADMIN])).rejects.toThrow(/live membership/);
    await expect(svc("select public.admin_update_employer($1, $2, $3)", [EMP.hidden, JSON.stringify({ status: "lapsed" }), ADMIN])).rejects.toThrow(/basic, hidden or member/);
  });

  it("replaces career type links past the cap of 10, keeping notes on links that stay", async () => {
    const result = await one<{ r: { changes: { career_types: { added: string[]; removed: string[] } } } }>(
      "select public.admin_update_employer($1, '{}', $2, $3::uuid[]) as r",
      [EMP.member, ADMIN, CT.slice(0, 11)],
    );
    expect(result.r.changes.career_types.added).toHaveLength(9);
    expect(result.r.changes.career_types.removed).toEqual([]);
    expect(Number((await one<{ n: number }>("select count(*) as n from public.employer_career_types where employer_id = $1", [EMP.member])).n)).toBe(11);
    expect((await one("select note from public.employer_career_types where employer_id = $1 and career_type_id = $2", [EMP.member, CT[0]])).note).toBe("hires new grads");

    const removed = await one<{ r: { changes: { career_types: { removed: string[] } } } }>(
      "select public.admin_update_employer($1, '{}', $2, $3::uuid[]) as r",
      [EMP.member, ADMIN, [CT[1]]],
    );
    expect(removed.r.changes.career_types.removed).toHaveLength(10);
    expect((await svc<{ career_type_id: string }>("select career_type_id from public.employer_career_types where employer_id = $1", [EMP.member])).map((r) => r.career_type_id)).toEqual([CT[1]]);
  });

  it("leaves links alone when the list is null, and refuses unknown career types", async () => {
    await svc("select public.admin_update_employer($1, '{}', $2, null)", [EMP.member, ADMIN]);
    expect(Number((await one<{ n: number }>("select count(*) as n from public.employer_career_types where employer_id = $1", [EMP.member])).n)).toBe(2);
    await expect(
      svc("select public.admin_update_employer($1, '{}', $2, $3::uuid[])", [EMP.member, ADMIN, [id(99, 1)]]),
    ).rejects.toThrow(/unknown career type/);
  });
});

describe("the claim queue", () => {
  beforeEach(fresh, 30_000);
  afterAll(() => db.close());

  const isActive = async (employerId: string) =>
    (await one<{ live: boolean }>("select public.employer_has_active_membership($1) as live", [employerId])).live;

  it("lists the pending claim and the held purchase with the requester's address", async () => {
    const rows = await svc<{ employer_slug: string; kind: string; requester_email: string; owner_accepted: boolean; other_team_members: number; user_id: string }>(
      "select * from public.admin_claim_queue()",
    );
    expect(rows.map((r) => [r.employer_slug, r.kind, r.requester_email, r.owner_accepted, r.other_team_members])).toEqual([
      ["example-basic-co", "pending", "claimer@sample-mail.example", true, 0],
      ["sample-member-co", "held", "buyer@other.example", false, 1],
    ]);
  });

  it("lists a pending claim with no owner row, so admin can clear it", async () => {
    await svc("delete from public.employer_users where user_id = $1", [USER.claimant]);
    const rows = await svc<{ employer_slug: string; kind: string; user_id: string | null; requester_email: string }>("select * from public.admin_claim_queue() where employer_slug = 'example-basic-co'");
    expect(rows).toEqual([expect.objectContaining({ kind: "pending", user_id: null, requester_email: "claimer@sample-mail.example" })]);
    await svc("select public.admin_reject_claim($1, null, $2)", [EMP.pending, ADMIN]);
    expect(await one("select claim_pending, claim_requested_email from public.employers where id = $1", [EMP.pending])).toEqual({ claim_pending: false, claim_requested_email: null });
  });

  it("approve: member, claimed, flags cleared, owner accepted, held placement resumed, posts public, audited", async () => {
    expect(await isActive(EMP.pending)).toBe(false);
    const result = await one<{ r: Q }>("select public.admin_approve_claim($1, $2, $3) as r", [EMP.pending, USER.claimant, ADMIN]);
    expect(result.r).toMatchObject({ requester_email: "claimer@sample-mail.example", kind: "pending", previous_status: "basic", placements_resumed: 1, team_removed: 0 });

    const employer = await one<{ status: string; claim_pending: boolean; claim_requested_email: string | null; claimed_at: unknown }>(
      "select status, claim_pending, claim_requested_email, claimed_at from public.employers where id = $1",
      [EMP.pending],
    );
    expect(employer).toMatchObject({ status: "member", claim_pending: false, claim_requested_email: null });
    expect(employer.claimed_at).not.toBeNull();
    expect((await one("select status, notes from public.featured_placements where id = $1", [FP.pendingHeld]))).toEqual({ status: "active", notes: null });
    expect(await isActive(EMP.pending)).toBe(true);
    expect(await svc("select * from public.admin_claim_queue() where employer_slug = 'example-basic-co'")).toEqual([]);
    const [entry] = await audit("claim.approve");
    expect(entry).toMatchObject({ admin_email: ADMIN, target_id: EMP.pending });
    expect(entry!.changes).toMatchObject({ requester: "claimer@sample-mail.example", status: { from: "basic", to: "member" } });
  });

  it("approve a held purchase: accepts the row, keeps the existing owner, resumes the held placement", async () => {
    await svc("select public.admin_approve_claim($1, $2, $3)", [EMP.member, USER.heldBuyer, ADMIN]);
    const team = await svc<{ user_id: string; accepted: boolean }>(
      "select user_id, accepted_at is not null as accepted from public.employer_users where employer_id = $1 order by user_id",
      [EMP.member],
    );
    expect(team).toEqual([
      { user_id: USER.memberOwner, accepted: true },
      { user_id: USER.heldBuyer, accepted: true },
    ]);
    expect((await one("select status from public.featured_placements where id = $1", [FP.memberHeld])).status).toBe("active");
  });

  it("approve can replace the team when the listing changed hands", async () => {
    const result = await one<{ r: Q }>("select public.admin_approve_claim($1, $2, $3, true) as r", [EMP.member, USER.heldBuyer, ADMIN]);
    expect(result.r.team_removed).toBe(1);
    expect((await svc<{ user_id: string }>("select user_id from public.employer_users where employer_id = $1", [EMP.member])).map((r) => r.user_id)).toEqual([USER.heldBuyer]);
  });

  it("approve refuses a held purchase while another claim waits, unless the team is replaced", async () => {
    await svc("insert into public.employer_users (employer_id, user_id, role, accepted_at) values ($1, $2, 'owner', null)", [EMP.pending, USER.heldBuyer]);
    await expect(svc("select public.admin_approve_claim($1, $2, $3)", [EMP.pending, USER.heldBuyer, ADMIN])).rejects.toThrow(/another claim/);
    await svc("select public.admin_approve_claim($1, $2, $3, true)", [EMP.pending, USER.heldBuyer, ADMIN]);
    expect(await one("select claim_pending from public.employers where id = $1", [EMP.pending])).toEqual({ claim_pending: false });
    expect((await svc<{ user_id: string }>("select user_id from public.employer_users where employer_id = $1", [EMP.pending])).map((r) => r.user_id)).toEqual([USER.heldBuyer]);
  });

  it("approve refuses when the membership ended while the request waited", async () => {
    await svc("update public.memberships set status = 'lapsed', grace_until = now() - interval '1 day' where id = $1", [MS.claimant]);
    await expect(svc("select public.admin_approve_claim($1, $2, $3)", [EMP.pending, USER.claimant, ADMIN])).rejects.toMatchObject({ code: "23514" });
    expect(await one("select status, claim_pending from public.employers where id = $1", [EMP.pending])).toEqual({ status: "basic", claim_pending: true });
    expect((await one("select status from public.featured_placements where id = $1", [FP.pendingHeld])).status).toBe("paused");
    expect(await audit("claim.approve")).toEqual([]);
  });

  it("approve and reject refuse when nothing waits", async () => {
    await expect(svc("select public.admin_approve_claim($1, $2, $3)", [EMP.member, USER.memberOwner, ADMIN])).rejects.toThrow(/nothing waits/);
    await expect(svc("select public.admin_reject_claim($1, $2, $3)", [EMP.member, USER.memberOwner, ADMIN])).rejects.toThrow(/nothing waits/);
    await expect(svc("select public.admin_reject_claim($1, null, $2)", [EMP.member, ADMIN])).rejects.toThrow(/nothing waits/);
    await expect(svc("select public.admin_approve_claim($1, $2, $3)", [EMP.member, USER.claimant, ADMIN])).rejects.toThrow(/no owner request/);
  });

  it("reject a pending claim: requester off the team, still basic, claimant posts hidden, membership ended, held placement ended", async () => {
    const result = await one<{ r: { memberships_ended: Q[]; posts_hidden: number; placements_ended: number; team_removed: number; kind: string } }>(
      "select public.admin_reject_claim($1, $2, $3, $4::uuid[]) as r",
      [EMP.pending, USER.claimant, ADMIN, [MS.claimant, MS.memberOwn]],
    );
    expect(result.r).toMatchObject({ kind: "pending", posts_hidden: 2, placements_ended: 1, team_removed: 1 });
    // Only the listing's own membership ends, even when another employer's id is passed.
    expect(result.r.memberships_ended).toEqual([{ id: MS.claimant, tier: "monthly", stripe_customer_id: "cus_claimant", stripe_subscription_id: "sub_claimant" }]);

    expect(await one("select status, claim_pending, claim_requested_email from public.employers where id = $1", [EMP.pending])).toEqual({
      status: "basic",
      claim_pending: false,
      claim_requested_email: null,
    });
    expect(await svc("select * from public.employer_users where employer_id = $1", [EMP.pending])).toEqual([]);
    const posts = await svc<{ id: string; status: string }>("select id, status from public.news_posts where employer_id = $1 order by created_at", [EMP.pending]);
    expect(posts).toEqual([
      { id: POST.oldLapsed, status: "published" },
      { id: POST.claimantPublished, status: "hidden" },
      { id: POST.claimantDraft, status: "hidden" },
    ]);
    const membership = await one<{ status: string; grace_passed: boolean }>(
      "select status, grace_until <= now() as grace_passed from public.memberships where id = $1",
      [MS.claimant],
    );
    expect(membership).toEqual({ status: "lapsed", grace_passed: true });
    expect((await one("select status from public.memberships where id = $1", [MS.memberOwn])).status).toBe("active");
    expect((await one("select status from public.featured_placements where id = $1", [FP.pendingHeld])).status).toBe("ended");
    expect(await isActive(EMP.pending)).toBe(false);
    const [entry] = await audit("claim.reject");
    expect(entry!.changes).toMatchObject({ requester: "claimer@sample-mail.example", posts_hidden: 2, placements_ended: 1 });
  });

  it("reject a held purchase: only that requester goes; the member's posts and membership stay", async () => {
    const result = await one<{ r: { kind: string; posts_hidden: number; placements_ended: number } }>(
      "select public.admin_reject_claim($1, $2, $3, $4::uuid[]) as r",
      [EMP.member, USER.heldBuyer, ADMIN, [MS.held]],
    );
    expect(result.r).toMatchObject({ kind: "held", posts_hidden: 0, placements_ended: 1 });
    expect((await svc<{ user_id: string }>("select user_id from public.employer_users where employer_id = $1", [EMP.member])).map((r) => r.user_id)).toEqual([USER.memberOwner]);
    expect((await one("select status from public.news_posts where id = $1", [POST.memberPost])).status).toBe("published");
    expect((await one("select status from public.memberships where id = $1", [MS.memberOwn])).status).toBe("active");
    expect((await one("select status from public.memberships where id = $1", [MS.held])).status).toBe("lapsed");
    expect((await one("select status from public.featured_placements where id = $1", [FP.memberPaid])).status).toBe("active");
    expect((await one("select status from public.employers where id = $1", [EMP.member])).status).toBe("member");
  });
});

describe("admin featured placements", () => {
  beforeEach(fresh, 30_000);
  afterAll(() => db.close());

  it("creates an admin-made placement for a member only, with an audit row", async () => {
    const created = await one<{ id: string }>("select public.admin_create_featured_placement($1, 3, '  Founding partner  ', $2) as id", [EMP.member, ADMIN]);
    const row = await one("select status, weight, notes, stripe_subscription_item_id, starts_at is not null as started from public.featured_placements where id = $1", [created.id]);
    expect(row).toEqual({ status: "active", weight: 3, notes: "Founding partner", stripe_subscription_item_id: null, started: true });
    expect((await audit("featured.create"))[0]).toMatchObject({ target_table: "featured_placements", target_id: created.id });
    await expect(svc("select public.admin_create_featured_placement($1, 1, null, $2)", [EMP.pending, ADMIN])).rejects.toThrow(/only a member/);
    await expect(svc("select public.admin_create_featured_placement($1, 0, null, $2)", [EMP.member, ADMIN])).rejects.toThrow(/check/);
    await expect(
      svc("select public.admin_create_featured_placement($1, 1, null, $2, '2026-11-02', '2026-11-01')", [EMP.member, ADMIN]),
    ).rejects.toThrow(/end must come after/);
  });

  it("pauses, resumes, re-weights and ends, auditing each change", async () => {
    await svc("select public.admin_update_featured_placement($1, $2, $3)", [FP.memberPaid, JSON.stringify({ status: "paused" }), ADMIN]);
    expect((await one("select status from public.featured_placements where id = $1", [FP.memberPaid])).status).toBe("paused");
    await svc("select public.admin_update_featured_placement($1, $2, $3)", [FP.memberPaid, JSON.stringify({ status: "active", weight: 5 }), ADMIN]);
    expect(await one("select status, weight from public.featured_placements where id = $1", [FP.memberPaid])).toEqual({ status: "active", weight: 5 });
    await svc("select public.admin_update_featured_placement($1, $2, $3)", [FP.memberPaid, JSON.stringify({ status: "ended" }), ADMIN]);
    expect(await one("select status, ends_at is not null and ends_at <= now() as ended_now from public.featured_placements where id = $1", [FP.memberPaid])).toEqual({
      status: "ended",
      ended_now: true,
    });
    await svc("select public.admin_update_featured_placement($1, $2, $3)", [FP.memberPaid, JSON.stringify({ status: "active" }), ADMIN]);
    expect(await one("select status, ends_at from public.featured_placements where id = $1", [FP.memberPaid])).toEqual({ status: "active", ends_at: null });
    const trail = await audit("featured.update");
    expect(trail.map((t) => Object.keys(t.changes).sort())).toEqual([["status"], ["status", "weight"], ["ends_at", "status"], ["ends_at", "status"]]);
    await expect(svc("select public.admin_update_featured_placement($1, $2, $3)", [FP.memberPaid, JSON.stringify({ employer_id: EMP.pending }), ADMIN])).rejects.toThrow(/cannot be changed here/);
  });
});
