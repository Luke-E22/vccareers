/**
 * The operations side of admin (20261028003200_admin_ops.sql, lib/data/admin-ops.ts) against the
 * real migrations on PGlite, through the supabase-js lookalike (lib/billing/__fixtures__).
 *
 * Acceptance (SPEC 14 Phase 6): "school codes create and attribute sessions". An admin creates a
 * code; /s/<code> sets the attribution cookie (the route handler with the real getActiveSchool
 * reading school_codes as anon); createQuizSession with that code saves a quiz_sessions row that
 * carries the school_code; the code's sessions and starts show in the admin stats. In seed mode
 * there is no school_codes table, so the e2e can only check the unknown-code path; this file is
 * the proof for an existing code.
 *
 * Every school, person and email here is fictional (example.com, "Test ..."). Career types and
 * employers for the quiz come from the seed files, as in lib/data/quiz-sessions.supabase.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    hasSupabase: true,
    env: { ...actual.env, NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test", FEATURED_IN_SCHOOL_SESSIONS: true },
  };
});
vi.mock("@/lib/data/careers", async () => {
  const { getSeedStore } = await import("@/lib/data/seed-store");
  const { seedCareerTypes } = await import("@/lib/data/seed-queries");
  return { getCareerTypes: async () => seedCareerTypes(getSeedStore()) };
});
vi.mock("@/lib/data/employers", async () => {
  const { getSeedStore } = await import("@/lib/data/seed-store");
  const { seedActiveFeaturedPlacements, seedEmployersForCareerTypes } = await import("@/lib/data/seed-queries");
  return {
    getEmployersForCareerTypes: async (slugs: readonly string[], opts: { region?: "west" | "east" | "santa_clara_valley" | null } = {}) =>
      seedEmployersForCareerTypes(getSeedStore(), slugs, opts),
    getActiveFeaturedPlacements: async () => seedActiveFeaturedPlacements(getSeedStore()),
  };
});
vi.mock("@/lib/data/events", () => ({ recordEmployerEvents: vi.fn(async () => {}) }));

/** The PGlite database the mocked lib/data/supabase clients talk to. */
const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/data/supabase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/data/supabase")>();
  const { emulateSupabase } = await import("@/lib/billing/__fixtures__/pglite-supabase");
  return {
    ...actual,
    publicDb: () => emulateSupabase(holder.db as PGlite, { role: "anon" }),
    serviceDbOrNull: () => emulateSupabase(holder.db as PGlite, { role: "service_role" }),
  };
});

import { createSchoolRedirect } from "@/app/s/[schoolCode]/handler";
import { emulateSupabase } from "@/lib/billing/__fixtures__/pglite-supabase";
import {
  countOpenInquiries,
  createSchoolCode,
  employerOwnerEmails,
  getModerationQueue,
  getQuizStats,
  hideNeedsOwnerEmail,
  listAdminNewsPosts,
  listInquiries,
  listSchoolCodes,
  moderateNewsPost,
  parseSchoolCodeForm,
  recordQuizStart,
  reviewGovItem,
  setInquiryHandled,
  setSchoolCodeActive,
  type OpsDb,
} from "@/lib/data/admin-ops";
import { createQuizSession } from "@/lib/data/quiz-sessions";
import { getActiveSchool } from "@/lib/data/schools";
import { buildAnswers } from "@/lib/quiz/test-helpers";
import { asAnon, asService, asUser, createTestDb } from "./db";
import { ids, loadFixtures } from "./fixtures";

const ADMIN = { email: "admin-test@example.com" };
const CODE = "test-attribution-high";
const SHA = "a".repeat(64);
const ANSWERS = buildAnswers({
  interests: { i: 5, c: 5 },
  interestDefault: 1,
  workStyle: { 32: 5 },
  practical: { 33: "C", 34: "D", 36: "C", 37: "B", 39: "D" },
});

let db: PGlite;
let service: OpsDb;

async function auditRows(targetTable: string, targetId?: string) {
  const { rows } = await db.query<{ admin_email: string; action: string; target_id: string | null; changes: Record<string, unknown> }>(
    `select admin_email, action, target_id, changes from public.admin_audit where target_table = $1 ${targetId ? "and target_id = $2" : ""} order by created_at, id`,
    targetId ? [targetTable, targetId] : [targetTable],
  );
  return rows;
}

function schoolForm(values: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  return form;
}

beforeAll(async () => {
  db = await createTestDb();
  await loadFixtures(db);
  holder.db = db;
  service = emulateSupabase(db, { role: "service_role" }) as unknown as OpsDb;
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("quiz_starts_daily and record_quiz_start", () => {
  it("is service role only: anon and authenticated can neither read the table nor count a start", async () => {
    await expect(asAnon(db, (tx) => tx.query("select * from public.quiz_starts_daily"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, ids.user.clinicOwner, (tx) => tx.query("select * from public.quiz_starts_daily"))).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, (tx) => tx.query("select public.record_quiz_start(null)"))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, ids.user.clinicOwner, (tx) => tx.query("select public.record_quiz_start('example-high')"))).rejects.toThrow(/permission denied/);
    for (const fn of [
      "public.admin_quiz_daily(current_date, current_date)",
      "public.admin_quiz_top_career_types(current_date, current_date)",
      "public.admin_quiz_school_months(current_date, current_date)",
      "public.admin_quiz_school_career_types(current_date, current_date)",
      "public.admin_quiz_district_career_types(current_date, current_date)",
      "public.admin_featured_appearances(current_date, current_date)",
    ]) {
      await expect(asAnon(db, (tx) => tx.query(`select * from ${fn}`)), fn).rejects.toThrow(/permission denied/);
    }
  });

  it("holds a count per county day and school code, and nothing that could identify anyone", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'quiz_starts_daily' order by ordinal_position",
    );
    expect(rows.map((r) => r.column_name)).toEqual(["id", "created_at", "updated_at", "date", "school_code", "starts"]);
  });

  it("adds one start per call for today in Ventura County, with no school as its own row", async () => {
    expect(await recordQuizStart(service, null)).toBe(true);
    expect(await recordQuizStart(service, null)).toBe(true);
    expect(await recordQuizStart(service, "example-high")).toBe(true);
    const { rows } = await db.query<{ school_code: string | null; starts: number; is_today: boolean }>(
      "select school_code, starts, date = (now() at time zone 'America/Los_Angeles')::date as is_today from public.quiz_starts_daily order by school_code nulls first",
    );
    expect(rows).toEqual([
      { school_code: null, starts: 2, is_today: true },
      { school_code: "example-high", starts: 1, is_today: true },
    ]);
  });

  it("refuses a school code that is not a slug, and reports failure instead of throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await recordQuizStart(service, "Not A Slug")).toBe(false);
    expect(await recordQuizStart(null, null)).toBe(false);
    error.mockRestore();
  });
});

describe("school codes create and attribute sessions (SPEC 14 Phase 6)", () => {
  it("creates a code with its audit row, without the counselor's contact details in the trail", async () => {
    const parsed = parseSchoolCodeForm(
      schoolForm({ code: " Test-Attribution-High ", schoolName: "Test Attribution High School", district: "Example Unified", contactName: "Test Counselor", contactEmail: "Counselor-Test@Example.com", active: "on" }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.code).toBe(CODE);
    expect(await createSchoolCode(service, parsed.data, ADMIN)).toEqual({ ok: true });

    const { rows } = await db.query<{ id: string; code: string; contact_email: string; active: boolean }>("select id, code, contact_email, active from public.school_codes where code = $1", [CODE]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ code: CODE, contact_email: "counselor-test@example.com", active: true });
    const audit = await auditRows("school_codes", rows[0]!.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ admin_email: ADMIN.email, action: "school_code.create" });
    expect(JSON.stringify(audit[0]!.changes)).not.toMatch(/counselor|contact/i);

    const listed = await listSchoolCodes(service);
    expect(listed.find((s) => s.code === CODE)).toMatchObject({ schoolName: "Test Attribution High School", contactEmail: "counselor-test@example.com", active: true });
  });

  it("refuses a taken code on the code field", async () => {
    const parsed = parseSchoolCodeForm(schoolForm({ code: CODE, schoolName: "Another Test School" }));
    if (!parsed.ok) throw new Error("expected a valid form");
    expect(await createSchoolCode(service, parsed.data, ADMIN)).toMatchObject({ ok: false, code: "taken", field: "code" });
  });

  it("/s/<code> sets the vcc_school cookie for the new code (school_codes read as anon)", async () => {
    const handler = createSchoolRedirect(getActiveSchool);
    const response = await handler(new NextRequest(`http://localhost:3400/s/${CODE}`), { params: Promise.resolve({ schoolCode: CODE }) });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(`http://localhost:3400/quiz?school=${CODE}`);
    expect(response.headers.get("set-cookie") ?? "").toMatch(new RegExp(`^vcc_school=${CODE};`));
  });

  it("a quiz finished with the code saves a session row that carries the school_code", async () => {
    await recordQuizStart(service, CODE);
    const session = await createQuizSession({ answers: ANSWERS, schoolCode: CODE });
    expect(session.persisted).toBe(true);
    expect(session.schoolCode).toBe(CODE);
    const { rows } = await db.query<{ school_code: string | null }>("select school_code from public.quiz_sessions where id = $1", [session.id]);
    expect(rows).toEqual([{ school_code: CODE }]);
  });

  it("shows the code's sessions and starts in the admin stats, per month", async () => {
    const stats = await getQuizStats(service, { range: 30, careerTitles: new Map() });
    expect(stats.available).toBe(true);
    const month = stats.schoolMonths.find((m) => m.code === CODE);
    expect(month).toMatchObject({ schoolName: "Test Attribution High School", sessions: 1, starts: 1, completionRate: 1 });
    // Today: the fixture session, the attributed one, and the starts counted above.
    const today = stats.daily.at(-1)!;
    expect(today.sessions).toBeGreaterThanOrEqual(2);
    expect(today.starts).toBeGreaterThanOrEqual(4);
    expect(stats.careerTypes.length).toBeGreaterThan(0);
  });

  it("a deactivated code stops attributing: no cookie, and new sessions carry no school_code", async () => {
    expect(await setSchoolCodeActive(service, CODE, false, ADMIN)).toEqual({ ok: true });
    const { rows: codeRows } = await db.query<{ id: string; active: boolean }>("select id, active from public.school_codes where code = $1", [CODE]);
    expect(codeRows[0]!.active).toBe(false);
    expect((await auditRows("school_codes", codeRows[0]!.id)).map((a) => a.action)).toEqual(["school_code.create", "school_code.deactivate"]);

    const handler = createSchoolRedirect(getActiveSchool);
    const response = await handler(new NextRequest(`http://localhost:3400/s/${CODE}`), { params: Promise.resolve({ schoolCode: CODE }) });
    expect(response.headers.get("location")).toBe("http://localhost:3400/quiz");
    expect(response.headers.get("set-cookie")).toBeNull();

    const session = await createQuizSession({ answers: ANSWERS, schoolCode: CODE });
    const { rows } = await db.query<{ school_code: string | null }>("select school_code from public.quiz_sessions where id = $1", [session.id]);
    expect(rows).toEqual([{ school_code: null }]);

    // Already inactive: nothing changes and no second audit row.
    expect(await setSchoolCodeActive(service, CODE, false, ADMIN)).toEqual({ ok: true });
    expect(await auditRows("school_codes", codeRows[0]!.id)).toHaveLength(2);
    expect(await setSchoolCodeActive(service, "no-such-code", true, ADMIN)).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("news moderation", () => {
  async function postId(slug: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>("select id from public.news_posts where slug = $1", [slug]);
    return rows[0]!.id;
  }
  async function post(slug: string) {
    const { rows } = await db.query<{ status: string; reported_count: number }>("select status, reported_count from public.news_posts where slug = $1", [slug]);
    return rows[0]!;
  }

  beforeAll(async () => {
    // As the report flow leaves them: one reported but live, one hidden at the third report.
    await db.query("update public.news_posts set reported_count = 1 where slug = 'clinic-opening'");
    await db.query("update public.news_posts set status = 'hidden', reported_count = 3 where slug = 'logistics-opening'");
  });

  it("the queue lists reported posts, hidden by reports first", async () => {
    const queue = await getModerationQueue(service);
    expect(queue.map((p) => [p.slug, p.status, p.reportedCount, p.hiddenByReports])).toEqual([
      ["logistics-opening", "hidden", 3, true],
      ["clinic-opening", "published", 1, false],
    ]);
    expect(queue[0]!.employer).toMatchObject({ slug: "sample-logistics", name: "Sample Logistics" });
  });

  it("all posts filter by status and employer", async () => {
    const hidden = await listAdminNewsPosts(service, { status: "hidden", employer: null });
    expect(hidden.posts.map((p) => p.slug).sort()).toEqual(["clinic-hidden", "logistics-opening"]);
    const clinic = await listAdminNewsPosts(service, { status: "all", employer: "example-clinic" });
    expect(clinic.posts.map((p) => p.slug).sort()).toEqual(["clinic-draft", "clinic-future", "clinic-hidden", "clinic-opening"]);
    expect(clinic.employers.map((e) => e.slug)).toContain("sample-bakery");
    expect((await listAdminNewsPosts(service, { status: "all", employer: "no-such-employer" })).unknownEmployer).toBe(true);
  });

  it("Restore publishes a post reports hid and clears its reports, with an audit row", async () => {
    const id = await postId("logistics-opening");
    const result = await moderateNewsPost(service, id, "restore", ADMIN);
    expect(result).toMatchObject({ ok: true, changed: true, fromStatus: "hidden", toStatus: "published", reportedCount: 3 });
    expect(await post("logistics-opening")).toEqual({ status: "published", reported_count: 0 });
    const audit = await auditRows("news_posts", id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ admin_email: ADMIN.email, action: "news_post.restore" });
    expect(audit[0]!.changes).toMatchObject({ status: { from: "hidden", to: "published" }, reported_count: { from: 3, to: 0 } });
  });

  it("Hide takes a published post off the site, clears its reports and asks for the owner email", async () => {
    const id = await postId("clinic-opening");
    const result = await moderateNewsPost(service, id, "hide", ADMIN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result).toMatchObject({ changed: true, fromStatus: "published", toStatus: "hidden", reportedCount: 1 });
    expect(hideNeedsOwnerEmail(result)).toBe(true);
    expect(await post("clinic-opening")).toEqual({ status: "hidden", reported_count: 0 });
    expect((await auditRows("news_posts", id)).map((a) => a.action)).toEqual(["news_post.hide"]);
    expect(await employerOwnerEmails(service, result.employer.id)).toEqual(["clinic-owner@example.com"]);
    // The queue is empty once both reported posts were reviewed.
    expect(await getModerationQueue(service)).toEqual([]);
  });

  it("Hide on a post an admin already hid changes nothing and sends nothing", async () => {
    const id = await postId("clinic-opening");
    const result = await moderateNewsPost(service, id, "hide", ADMIN);
    expect(result).toMatchObject({ ok: true, changed: false });
    if (result.ok) expect(hideNeedsOwnerEmail(result)).toBe(false);
    expect(await auditRows("news_posts", id)).toHaveLength(1);
  });

  it("refuses drafts and unknown posts", async () => {
    expect(await moderateNewsPost(service, await postId("clinic-draft"), "hide", ADMIN)).toMatchObject({ ok: false, code: "invalid" });
    expect(await moderateNewsPost(service, "00000000-0000-4000-8000-00000000abcd", "restore", ADMIN)).toMatchObject({ ok: false, code: "not_found" });
    expect(await moderateNewsPost(service, "not-a-uuid", "restore", ADMIN)).toMatchObject({ ok: false, code: "not_found" });
  });

  it("is service role only", async () => {
    const id = await postId("clinic-hidden");
    await expect(
      asUser(db, ids.user.clinicOwner, (tx) => tx.query("select public.admin_moderate_news_post($1, 'restore', 'x@example.com')", [id])),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("inquiries", () => {
  beforeAll(async () => {
    await db.query(
      `insert into public.school_inquiries (name, organization, role, email, message, created_at) values
         ('Test Teacher', 'Example High School', 'Teacher', 'teacher@example.com', 'Older message', now() - interval '2 days'),
         ('Test Principal', 'Example Middle School', 'Principal', 'principal@example.com', 'Newer message', now() - interval '1 day')`,
    );
  });

  it("lists open inquiries newest first, and counts them", async () => {
    const { items, truncated } = await listInquiries(service, "school");
    expect(items.map((i) => i.message)).toEqual(["Newer message", "Older message"]);
    expect(items[0]).toMatchObject({ kind: "school", organization: "Example Middle School", role: "Principal", handledAt: null, topic: null });
    expect(truncated).toBe(false);
    expect(await countOpenInquiries(service)).toMatchObject({ school: 2, contact: 1, employer: 0 });
  });

  it("marks one handled and open again, each with an audit row", async () => {
    const { items } = await listInquiries(service, "school");
    const id = items[0]!.id;
    expect(await setInquiryHandled(service, "school", id, true, ADMIN)).toEqual({ ok: true });
    expect((await listInquiries(service, "school")).items.map((i) => i.id)).not.toContain(id);
    const all = await listInquiries(service, "school", { includeHandled: true });
    expect(all.items.find((i) => i.id === id)?.handledAt).not.toBeNull();
    expect(await setInquiryHandled(service, "school", id, true, ADMIN)).toEqual({ ok: true });
    expect(await setInquiryHandled(service, "school", id, false, ADMIN)).toEqual({ ok: true });
    expect((await auditRows("school_inquiries", id)).map((a) => a.action)).toEqual(["inquiry.handle", "inquiry.reopen"]);
    expect(await setInquiryHandled(service, "contact", id, true, ADMIN)).toMatchObject({ ok: false, code: "not_found" });
  });

  it("the inboxes stay closed to anon and authenticated", async () => {
    for (const table of ["school_inquiries", "contact_messages", "employer_inquiries"]) {
      await expect(asAnon(db, (tx) => tx.query(`select handled_at from public.${table}`)), table).rejects.toThrow(/permission denied/);
    }
  });
});

describe("public careers review", () => {
  const gov: Record<string, string> = {};
  async function one(sql: string, params: unknown[] = []): Promise<string> {
    const { rows } = await db.query<{ id: string }>(`${sql} returning id`, params);
    return rows[0]!.id;
  }

  beforeAll(async () => {
    gov.agency = await one(
      `insert into public.gov_agencies (slug, name, kind, hr_url, jobs_url, platform, pay_schedule_page_url, access, reuse_status, available, class_count, with_pay_count, published)
       values ('city-of-example', 'City of Example', 'city', 'https://example.gov/hr', 'https://example.gov/jobs', 'neogov', 'https://example.gov/pay', 'auto', 'own_docs_ok', true, 2, 2, true)`,
    );
    gov.doc = await one(
      `insert into public.gov_source_documents (agency_id, doc_key, kind, url, access_method, retrieved_at, sha256, bytes, status, published)
       values ($1, 'schedule', 'pay_schedule', 'https://example.gov/pay.pdf', 'auto', now(), $2, 100, 'adopted', true)`,
      [gov.agency, SHA],
    );
    const cls = (key: string) =>
      one(
        `insert into public.gov_job_classes (agency_id, class_key, slug, title, title_normalized, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, raw_row, published)
         values ($1, $2, $2, $2, $2, $3, 20, 30, 'hourly', 2080, 41600, 62400, 'computed', 'row', true)`,
        [gov.agency, key, gov.doc],
      );
    gov.clerk1 = await cls("clerk-1");
    gov.clerk2 = await cls("clerk-2");
    gov.edge = await one(
      `insert into public.gov_ladder_edges (agency_id, from_class_id, to_class_id, relation, basis_section, basis_text, derived_by, confidence, review_status, published)
       values ($1, $2, $3, 'qualifies_for', 'title_pattern', 'Typical progression, inferred from job titles and pay', 'title-pattern v1', 0.9, 'proposed', true)`,
      [gov.agency, gov.clerk1, gov.clerk2],
    );
    gov.link = await one(
      `insert into public.gov_class_career_types (agency_id, class_id, career_type_slug, match_basis, review_status, published)
       values ($1, $2, 'office-clerk', 'keyword', 'unreviewed', true)`,
      [gov.agency, gov.clerk1],
    );
  });

  it("approves an edge once, with an audit row; the basis stays title_pattern", async () => {
    expect(await reviewGovItem(service, "edges", gov.edge!, "approved", ADMIN)).toEqual({ ok: true });
    const { rows } = await db.query<{ review_status: string; basis_section: string }>("select review_status, basis_section from public.gov_ladder_edges where id = $1", [gov.edge]);
    expect(rows[0]).toEqual({ review_status: "approved", basis_section: "title_pattern" });
    expect(await reviewGovItem(service, "edges", gov.edge!, "rejected", ADMIN)).toMatchObject({ ok: false, code: "conflict" });
    const audit = await auditRows("gov_ladder_edges", gov.edge);
    expect(audit.map((a) => a.action)).toEqual(["gov_ladder_edge.approve"]);
  });

  it("rejects a career type link, which then disappears for the public", async () => {
    await expect(asAnon(db, async (tx) => (await tx.query("select id from public.gov_class_career_types where id = $1", [gov.link])).rows)).resolves.toHaveLength(1);
    expect(await reviewGovItem(service, "links", gov.link!, "rejected", ADMIN)).toEqual({ ok: true });
    await expect(asAnon(db, async (tx) => (await tx.query("select id from public.gov_class_career_types where id = $1", [gov.link])).rows)).resolves.toHaveLength(0);
    expect((await auditRows("gov_class_career_types", gov.link)).map((a) => a.action)).toEqual(["gov_class_career_type.reject"]);
    expect(await reviewGovItem(service, "links", "00000000-0000-4000-8000-00000000abcd", "approved", ADMIN)).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("admin quiz aggregates (county days, a fresh database)", () => {
  let fresh: PGlite;
  const employerId = "00000000-0000-4000-8000-000000000e01";

  beforeAll(async () => {
    fresh = await createTestDb();
    await fresh.query(
      `insert into public.employers (id, slug, name, sector, hq_city, cities, status, published)
       values ($1, 'example-featured', 'Example Featured Co', 'private', 'Ventura', array['Ventura'], 'member', true)`,
      [employerId],
    );
    const session = (createdAt: string, slugs: string[], school: string | null, featured: string | null) =>
      fresh.query(
        `insert into public.quiz_sessions (quiz_version, answers, scores, result_slugs, school_code, featured_employer_id, created_at)
         values (1, '{}'::jsonb, '{}'::jsonb, $1, $2, $3, $4)`,
        [slugs, school, featured, createdAt],
      );
    // 2025-06-11 06:30 UTC is still June 10 in Ventura County (PDT, UTC-7); 07:30 UTC is June 11.
    await session("2025-06-11T06:30:00Z", ["nurse", "teacher", "welder", "a", "b", "c"], "example-high", employerId);
    await session("2025-06-11T07:30:00Z", ["teacher", "nurse", "welder", "a", "b", "c"], "example-high", null);
    await session("2025-06-11T20:00:00Z", ["nurse", "welder", "teacher", "a", "b", "c"], null, employerId);
    await session("2025-07-02T18:00:00Z", ["welder", "a", "b", "nurse", "c", "d"], "example-high", null);
    await fresh.query(
      `insert into public.quiz_starts_daily (date, school_code, starts) values
         ('2025-06-10', 'example-high', 2), ('2025-06-11', null, 3), ('2025-06-11', 'example-high', 1), ('2025-07-02', 'example-high', 1)`,
    );
  }, 60_000);

  afterAll(async () => {
    await fresh.close();
  });

  it("buckets sessions and starts by county day", async () => {
    const rows = await asService(fresh, async (tx) => (await tx.query<{ day: Date; sessions: number; starts: number }>("select * from public.admin_quiz_daily('2025-06-09', '2025-06-12')")).rows);
    expect(rows.map((r) => [r.day.toISOString().slice(0, 10), r.sessions, r.starts])).toEqual([
      ["2025-06-10", 1, 2],
      ["2025-06-11", 2, 4],
    ]);
  });

  it("counts top matches and top-three appearances from result_slugs (positions 4 to 6 ignored)", async () => {
    const rows = await asService(fresh, async (tx) => (await tx.query("select * from public.admin_quiz_top_career_types('2025-06-01', '2025-07-31')")).rows);
    expect(rows).toEqual([
      { career_type_slug: "nurse", top_match: 2, in_top_three: 3 },
      { career_type_slug: "welder", top_match: 1, in_top_three: 4 },
      { career_type_slug: "teacher", top_match: 1, in_top_three: 3 },
      { career_type_slug: "a", top_match: 0, in_top_three: 1 },
      { career_type_slug: "b", top_match: 0, in_top_three: 1 },
    ].sort((x, y) => y.in_top_three - x.in_top_three || y.top_match - x.top_match || x.career_type_slug.localeCompare(y.career_type_slug)));
  });

  it("groups school sessions and starts by county month, and featured appearances by employer", async () => {
    const months = await asService(fresh, async (tx) => (await tx.query("select * from public.admin_quiz_school_months('2025-01-01', '2025-12-31')")).rows);
    expect(months).toEqual([
      { school_code: "example-high", month: "2025-07", sessions: 1, starts: 1 },
      { school_code: "example-high", month: "2025-06", sessions: 2, starts: 3 },
    ]);
    const featured = await asService(fresh, async (tx) => (await tx.query("select * from public.admin_featured_appearances('2025-06-01', '2025-06-30')")).rows);
    expect(featured).toEqual([{ employer_id: employerId, employer_slug: "example-featured", employer_name: "Example Featured Co", appearances: 2 }]);
  });

  it("getQuizStats shapes them through the service role client", async () => {
    const client = emulateSupabase(fresh, { role: "service_role" }) as unknown as OpsDb;
    const stats = await getQuizStats(client, { range: 90, now: new Date("2025-07-15T19:00:00Z"), careerTitles: new Map([["nurse", "Registered nurse"]]) });
    expect(stats.from).toBe("2025-04-17");
    expect(stats.to).toBe("2025-07-15");
    expect(stats.daily).toHaveLength(90);
    expect(stats.summary).toEqual({ sessions: 4, starts: 7, completionRate: 4 / 7, startsCountedFrom: "2025-06-10" });
    expect(stats.careerTypes[0]).toEqual({ slug: "welder", title: null, topMatch: 1, inTopThree: 4 });
    expect(stats.careerTypes.find((c) => c.slug === "nurse")?.title).toBe("Registered nurse");
    expect(stats.featured).toEqual([{ slug: "example-featured", name: "Example Featured Co", appearances: 2, share: 0.5 }]);
    // No school_codes row for example-high in this database: the code shows without a name.
    expect(stats.schoolMonths.map((m) => [m.month, m.code, m.schoolName, m.sessions, m.starts])).toEqual([
      ["2025-07", "example-high", null, 1, 1],
      ["2025-06", "example-high", null, 2, 3],
    ]);
  });

  // Runs last: it adds school codes and one more session to this database.
  it("totals the top career types per campus and per district (SPEC 12 campus and district interest data)", async () => {
    await fresh.query(
      `insert into public.school_codes (code, school_name, district, active) values
         ('example-high', 'Example High', 'Example Unified', true), ('nodistrict-high', 'No District High', null, true)`,
    );
    await fresh.query(
      `insert into public.quiz_sessions (quiz_version, answers, scores, result_slugs, school_code, created_at)
       values (1, '{}'::jsonb, '{}'::jsonb, array['teacher', 'a', 'b', 'nurse', 'c', 'd'], 'nodistrict-high', '2025-07-03T18:00:00Z')`,
    );
    const schools = await asService(fresh, async (tx) => (await tx.query("select * from public.admin_quiz_school_career_types('2025-06-01', '2025-07-31')")).rows);
    expect(schools).toEqual([
      { school_code: "example-high", career_type_slug: "welder", top_match: 1, in_top_three: 3 },
      { school_code: "example-high", career_type_slug: "nurse", top_match: 1, in_top_three: 2 },
      { school_code: "example-high", career_type_slug: "teacher", top_match: 1, in_top_three: 2 },
      { school_code: "example-high", career_type_slug: "a", top_match: 0, in_top_three: 1 },
      { school_code: "example-high", career_type_slug: "b", top_match: 0, in_top_three: 1 },
      { school_code: "nodistrict-high", career_type_slug: "teacher", top_match: 1, in_top_three: 1 },
      { school_code: "nodistrict-high", career_type_slug: "a", top_match: 0, in_top_three: 1 },
      { school_code: "nodistrict-high", career_type_slug: "b", top_match: 0, in_top_three: 1 },
    ]);
    const districts = await asService(fresh, async (tx) => (await tx.query<{ district: string | null; career_type_slug: string; top_match: number; in_top_three: number }>("select * from public.admin_quiz_district_career_types('2025-06-01', '2025-07-31')")).rows);
    expect(districts.map((r) => [r.district, r.career_type_slug, r.top_match, r.in_top_three])).toEqual([
      ["Example Unified", "welder", 1, 3],
      ["Example Unified", "nurse", 1, 2],
      ["Example Unified", "teacher", 1, 2],
      ["Example Unified", "a", 0, 1],
      ["Example Unified", "b", 0, 1],
      [null, "teacher", 1, 1],
      [null, "a", 0, 1],
      [null, "b", 0, 1],
    ]);
    // The session with no school code (2025-06-11T20:00Z) is in neither.
    const outside = await asService(fresh, async (tx) => (await tx.query<{ school_code: string }>("select * from public.admin_quiz_school_career_types('2025-06-11', '2025-06-11')")).rows);
    expect(outside.map((r) => r.school_code)).toEqual(["example-high", "example-high", "example-high"]);

    const client = emulateSupabase(fresh, { role: "service_role" }) as unknown as OpsDb;
    const stats = await getQuizStats(client, { range: 90, now: new Date("2025-07-15T19:00:00Z"), careerTitles: new Map([["nurse", "Registered nurse"]]) });
    expect(stats.schoolCareerTypes.map((g) => [g.key, g.name, g.sessions, g.careerTypes.map((c) => c.slug)])).toEqual([
      ["example-high", "Example High", 3, ["welder", "nurse", "teacher", "a", "b"]],
      ["nodistrict-high", "No District High", 1, ["teacher", "a", "b"]],
    ]);
    expect(stats.districtCareerTypes.map((g) => [g.key, g.name, g.sessions])).toEqual([
      ["Example Unified", "Example Unified", 3],
      [null, null, 1],
    ]);
    expect(stats.schoolCareerTypes[0]!.careerTypes[1]).toEqual({ slug: "nurse", title: "Registered nurse", topMatch: 1, inTopThree: 2 });
  });
});
