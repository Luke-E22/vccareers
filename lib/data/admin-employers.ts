import "server-only";

import path from "node:path";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import members from "@/data/members.json";
import type { AdminClaimQueueRpcRow, AdminEmployerRpcRow } from "@/lib/admin/database.types";
import { createSeedSnapshotExecutor } from "@/lib/admin/import";
import type {
  AdminEmployer,
  AdminEmployerPage,
  AdminMembership,
  AdminOverview,
  AdminPlacement,
  CareerTypeOption,
  ClaimRequest,
  EmployerStatus,
  MembershipStatus,
  MembershipTier,
  OutreachStatus,
} from "@/lib/admin/types";
import type { EmployerEditPatch } from "@/lib/admin/employer-edit";
import { isAdminEmail } from "@/lib/auth/config";
import type { SessionUser } from "@/lib/auth/types";
import type { Database } from "@/lib/data/database.types";
import { hasSupabase } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { SeedExecutor } from "@/scripts/lib/executor";
import { createSupabaseExecutor } from "@/scripts/lib/supabase-executor";
import { loadSeedData, type SeedData } from "./seed-load";
import { seedId } from "./seed-model";
import { getSeedStore } from "./seed-store";

/**
 * Admin data access, employer side (SPEC 10.5): the employers table and its CSV export, the inline
 * editor, the claim queue, memberships and featured placements.
 *
 * Every function takes the admin user that lib/auth/session.ts requireAdmin() or adminForWrite()
 * returned. With Supabase, reads and writes use the service role (RLS gives no client role the
 * outreach columns or other employers' rows), so each call checks the user against ADMIN_EMAILS
 * again before it builds the client. Writes go through the SECURITY-checked functions in
 * 20261028003000_admin.sql, which change the rows and write the admin_audit row in one transaction.
 *
 * Without Supabase (demo mode) reads come from the seed files in data/, including the outreach
 * columns of employers-sweep.csv, and writes are never reached: adminForWrite refuses first.
 */

type AdminDb = SupabaseClient<Database>;

export type AdminWriteCode = "not_found" | "conflict" | "invalid" | "failed" | "demo";
export type AdminWriteResult<T> = { ok: true; value: T } | { ok: false; code: AdminWriteCode; message: string };

const SEED_WRITE: AdminWriteResult<never> = { ok: false, code: "demo", message: "No database is connected, so nothing is saved." };

function serviceDb(admin: SessionUser): AdminDb {
  if (!isAdminEmail(admin.email)) throw new Error("lib/data admin: the caller is not on ADMIN_EMAILS");
  return createSupabaseAdminClient() as unknown as AdminDb;
}

function readError(where: string, error: { message: string; code?: string }): Error {
  return new Error(`lib/data ${where}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
}

/** Maps a Postgres error from an admin function to a result the action can show. */
export function classifyAdminError(error: { message: string; code?: string }): { code: AdminWriteCode; message: string } {
  const message = error.message.replace(/^admin_[a-z_]+: /, "");
  switch (error.code) {
    case "P0002":
      return { code: "not_found", message };
    case "55000":
      return { code: "conflict", message };
    case "22023":
    case "23514":
    case "23503":
    case "22P02":
      return { code: "invalid", message };
    default:
      return { code: "failed", message };
  }
}

function writeFailure(where: string, error: { message: string; code?: string }): AdminWriteResult<never> {
  const { code, message } = classifyAdminError(error);
  if (code === "failed") console.error(`[admin] ${where} failed: ${error.message}${error.code ? ` (${error.code})` : ""}`);
  return { ok: false, code, message };
}

// ---------------------------------------------------------------------------------------------
// Seed mode
// ---------------------------------------------------------------------------------------------

interface SeedAdmin {
  employers: AdminEmployer[];
  memberships: AdminMembership[];
  placements: AdminPlacement[];
  careerTypes: CareerTypeOption[];
}

const SEED_MEMBERSHIP_STATUSES: readonly MembershipStatus[] = ["active", "trialing", "past_due", "canceled", "lapsed"];
const SEED_TIERS: readonly MembershipTier[] = ["annual", "quarterly", "monthly", "weekly"];

function loadSeedAdmin(data: SeedData): SeedAdmin {
  const store = getSeedStore();
  const employers: AdminEmployer[] = data.employers.map((e) => {
    const shown = store.employerBySlug.get(e.slug);
    const links = store.employerCareerTypes
      .filter((l) => l.employer_slug === e.slug)
      .map((l) => store.careerTypeBySlug.get(l.career_type_slug))
      .filter((ct): ct is NonNullable<typeof ct> => Boolean(ct))
      .sort((a, b) => a.title.localeCompare(b.title) || a.slug.localeCompare(b.slug));
    return {
      id: seedId("employers", e.slug),
      slug: e.slug,
      name: e.name,
      website: e.website,
      careers_url: shown?.careers_url ?? e.careers_url,
      industry_slug: e.industry,
      industry_name: e.industry ? (store.industryBySlug.get(e.industry)?.name ?? null) : null,
      sector: e.sector,
      size: e.size,
      hq_city: e.hq_city,
      cities: e.cities,
      region: e.region,
      summary: e.summary,
      description: shown?.description ?? null,
      logo_url: shown?.logo_url ?? null,
      status: shown?.status ?? "basic",
      published: e.published,
      claimed_at: null,
      claim_pending: false,
      claim_requested_email: null,
      email_domain: e.email_domain,
      source: e.source,
      source_url: e.source_url,
      // The sweep has no outreach status or contact dates; the database default is not_contacted.
      outreach_status: "not_contacted",
      // Demo mode has a demo admin anyone can be (a Vercel preview with no Supabase), so the
      // people in the sweep never show here or in the CSV export: contacts and notes stay blank.
      // With Supabase they come from the database, behind a real admin sign-in.
      contact_name: null,
      contact_title: null,
      contact_email: null,
      contact_phone: null,
      last_contacted_at: null,
      next_followup_at: null,
      outreach_notes: null,
      priority: e.priority,
      career_type_slugs: links.map((ct) => ct.slug),
      career_type_titles: links.map((ct) => ct.title),
      created_at: null,
      updated_at: null,
    };
  });
  const bySlug = new Map(employers.map((e) => [e.slug, e]));
  const memberships: AdminMembership[] = (members as ReadonlyArray<{ employer_slug: string; tier: string; status: string }>)
    .filter((m) => bySlug.has(m.employer_slug))
    .filter((m) => (SEED_TIERS as readonly string[]).includes(m.tier) && (SEED_MEMBERSHIP_STATUSES as readonly string[]).includes(m.status))
    .map((m) => {
      const e = bySlug.get(m.employer_slug)!;
      return {
        id: `seed-membership-${m.employer_slug}`,
        employerId: e.id,
        employerSlug: e.slug,
        employerName: e.name,
        tier: m.tier as MembershipTier,
        status: m.status as MembershipStatus,
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAt: null,
        graceUntil: null,
        createdAt: null,
      };
    });
  const placements: AdminPlacement[] = store.featured
    .filter((f) => bySlug.has(f.employer_slug))
    .map((f) => {
      const e = bySlug.get(f.employer_slug)!;
      return {
        id: seedId("featured_placements", f.employer_slug),
        employerId: e.id,
        employerSlug: e.slug,
        employerName: e.name,
        employerStatus: e.status,
        status: f.status,
        weight: f.weight,
        startsAt: null,
        endsAt: null,
        notes: f.notes ?? null,
        stripeSubscriptionItemId: null,
      };
    });
  const careerTypes = store.careerTypes
    .map((ct) => ({ id: ct.id, slug: ct.slug, title: ct.title }))
    .sort((a, b) => a.title.localeCompare(b.title));
  return { employers, memberships, placements, careerTypes };
}

/** The seed files, read once per request (admin pages are dynamic and rare). */
const seedAdmin = cache((): SeedAdmin => loadSeedAdmin(loadSeedData(path.join(process.cwd(), "data"))));

function compareEmployers(a: { name: string; slug: string }, b: { name: string; slug: string }): number {
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  return an < bn ? -1 : an > bn ? 1 : a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/** The same match as admin_employers(): name, slug, hq city or a site city contains q, case blind. */
export function employerMatches(e: Pick<AdminEmployer, "name" | "slug" | "hq_city" | "cities" | "status" | "outreach_status">, f: AdminEmployerFilter): boolean {
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay = [e.name, e.slug, e.hq_city ?? "", ...e.cities].map((s) => s.toLowerCase());
    if (!hay.some((s) => s.includes(q))) return false;
  }
  if (f.status && e.status !== f.status) return false;
  if (f.outreach && e.outreach_status !== f.outreach) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Employers
// ---------------------------------------------------------------------------------------------

export interface AdminEmployerFilter {
  q: string;
  status: EmployerStatus | null;
  outreach: OutreachStatus | null;
}

function toAdminEmployer(row: AdminEmployerRpcRow): AdminEmployer {
  const { total_count: _total, ...rest } = row;
  return { ...rest, cities: rest.cities ?? [], region: rest.region ?? [], career_type_slugs: rest.career_type_slugs ?? [], career_type_titles: rest.career_type_titles ?? [] };
}

/** One page of the admin employers table (perPage rows), or every match with `perPage: null` (the CSV export). */
export async function listAdminEmployers(
  admin: SessionUser,
  filter: AdminEmployerFilter,
  { page = 1, perPage }: { page?: number; perPage: number | null },
): Promise<AdminEmployerPage> {
  const safePage = Math.max(1, Math.floor(page));
  if (!hasSupabase) {
    const all = seedAdmin().employers.filter((e) => employerMatches(e, filter)).sort(compareEmployers);
    const items = perPage === null ? all : all.slice((safePage - 1) * perPage, safePage * perPage);
    return { items, total: all.length, page: perPage === null ? 1 : safePage, perPage: perPage ?? all.length, seed: true };
  }
  const db = serviceDb(admin);
  // The export pages through 1,000 rows at a time (PostgREST's default cap on one response).
  const chunk = perPage ?? 1000;
  const rows: AdminEmployerRpcRow[] = [];
  let total = 0;
  for (let offset = perPage === null ? 0 : (safePage - 1) * perPage; ; offset += chunk) {
    const { data, error } = await db.rpc("admin_employers", {
      p_q: filter.q,
      p_status: filter.status,
      p_outreach: filter.outreach,
      p_limit: chunk,
      p_offset: offset,
    });
    if (error) throw readError("listAdminEmployers", error);
    const batch = (data ?? []) as AdminEmployerRpcRow[];
    rows.push(...batch);
    if (batch[0]) total = Number(batch[0].total_count);
    if (perPage !== null || batch.length < chunk) break;
  }
  if (rows.length === 0 && safePage > 1 && perPage !== null) {
    // Past the end: report the real total so the page can offer the last page.
    const { data, error } = await db.rpc("admin_employers", { p_q: filter.q, p_status: filter.status, p_outreach: filter.outreach, p_limit: 1, p_offset: 0 });
    if (error) throw readError("listAdminEmployers", error);
    total = Number(((data ?? []) as AdminEmployerRpcRow[])[0]?.total_count ?? 0);
  }
  return { items: rows.map(toAdminEmployer), total, page: perPage === null ? 1 : safePage, perPage: perPage ?? rows.length, seed: false };
}

export interface AdminEmployerDetail {
  employer: AdminEmployer;
  /** A membership that still counts: admin may set the status back to member. */
  hasLiveMembership: boolean;
}

/** One employer by slug for the inline editor, whatever page of the table it is on. */
export async function getAdminEmployer(admin: SessionUser, slug: string): Promise<AdminEmployerDetail | null> {
  if (!hasSupabase) {
    const seed = seedAdmin();
    const employer = seed.employers.find((e) => e.slug === slug);
    if (!employer) return null;
    const live = seed.memberships.some((m) => m.employerId === employer.id && (m.status === "active" || m.status === "trialing"));
    return { employer, hasLiveMembership: live };
  }
  const db = serviceDb(admin);
  const { data, error } = await db.rpc("admin_employers", { p_q: slug, p_limit: 50, p_offset: 0 });
  if (error) throw readError("getAdminEmployer", error);
  const row = ((data ?? []) as AdminEmployerRpcRow[]).find((r) => r.slug === slug);
  if (!row) return null;
  const live = await db.rpc("admin_has_live_membership", { p_employer_id: row.id });
  if (live.error) throw readError("getAdminEmployer", live.error);
  return { employer: toAdminEmployer(row), hasLiveMembership: Boolean(live.data) };
}

/** Every career type (published or not), by title, for the editor's checkboxes. */
export async function getAdminCareerTypeOptions(admin: SessionUser): Promise<CareerTypeOption[]> {
  if (!hasSupabase) return seedAdmin().careerTypes;
  const { data, error } = await serviceDb(admin).from("career_types").select("id, slug, title").order("title");
  if (error) throw readError("getAdminCareerTypeOptions", error);
  return data ?? [];
}

/** The editor's save: one admin_update_employer() call (row, links and audit in one transaction). */
export async function updateAdminEmployer(
  admin: SessionUser,
  input: { employerId: string; expectedUpdatedAt?: string | null; patch: EmployerEditPatch; careerTypeIds: string[] | null },
): Promise<AdminWriteResult<{ changes: Record<string, unknown> }>> {
  if (!hasSupabase) return SEED_WRITE;
  const { data, error } = await serviceDb(admin).rpc("admin_update_employer", {
    p_employer_id: input.employerId,
    p_patch: input.patch as unknown as Database["public"]["Functions"]["admin_update_employer"]["Args"]["p_patch"],
    p_admin_email: admin.email,
    p_career_type_ids: input.careerTypeIds,
    p_expected_updated_at: input.expectedUpdatedAt ?? null,
  });
  if (error) return writeFailure("updateAdminEmployer", error);
  const changes = (data as { changes?: Record<string, unknown> } | null)?.changes ?? {};
  return { ok: true, value: { changes } };
}

// ---------------------------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------------------------

/** The sweep importer's executor: the service role, or the seed files read-only in demo mode. */
export function adminImportExecutor(admin: SessionUser): SeedExecutor {
  if (!hasSupabase) return createSeedSnapshotExecutor(loadSeedData(path.join(process.cwd(), "data")));
  return createSupabaseExecutor(serviceDb(admin) as unknown as SupabaseClient);
}

/**
 * An audit row for an admin action that is not one of the admin functions (the CSV import and
 * export). Returns ok: false when the row could not be written, so the export can refuse to serve
 * contact details it could not log. Seed mode writes nothing and reports ok.
 */
export async function recordAdminAudit(
  admin: SessionUser,
  entry: { action: string; targetTable: string; targetId: string | null; changes: Record<string, unknown> },
): Promise<{ ok: boolean }> {
  if (!hasSupabase) return { ok: true };
  const { error } = await serviceDb(admin)
    .from("admin_audit")
    .insert({
      admin_email: admin.email.trim().toLowerCase(),
      action: entry.action,
      target_table: entry.targetTable,
      target_id: entry.targetId,
      changes: entry.changes as Database["public"]["Tables"]["admin_audit"]["Insert"]["changes"],
    });
  if (error) {
    console.error(`[admin] audit ${entry.action} failed: ${error.message}`);
    return { ok: false };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Memberships
// ---------------------------------------------------------------------------------------------

const MEMBERSHIP_COLUMNS =
  "id, employer_id, tier, status, stripe_customer_id, stripe_subscription_id, current_period_start, current_period_end, cancel_at, grace_until, created_at";

type MembershipRow = {
  id: string;
  employer_id: string;
  tier: MembershipTier;
  status: MembershipStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at: string | null;
  grace_until: string | null;
  created_at: string;
};

async function employerNames(db: AdminDb, ids: readonly string[]): Promise<Map<string, { slug: string; name: string; status: EmployerStatus }>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from("employers").select("id, slug, name, status").in("id", unique);
  if (error) throw readError("employerNames", error);
  return new Map((data ?? []).map((e) => [e.id, { slug: e.slug, name: e.name, status: e.status }]));
}

function toAdminMembership(m: MembershipRow, names: Map<string, { slug: string; name: string }>): AdminMembership {
  const e = names.get(m.employer_id);
  return {
    id: m.id,
    employerId: m.employer_id,
    employerSlug: e?.slug ?? null,
    employerName: e?.name ?? null,
    tier: m.tier,
    status: m.status,
    stripeCustomerId: m.stripe_customer_id,
    stripeSubscriptionId: m.stripe_subscription_id,
    currentPeriodStart: m.current_period_start,
    currentPeriodEnd: m.current_period_end,
    cancelAt: m.cancel_at,
    graceUntil: m.grace_until,
    createdAt: m.created_at,
  };
}

const MAX_MEMBERSHIPS = 1000;

/** Memberships, newest first, optionally one status. */
export async function listAdminMemberships(admin: SessionUser, { status }: { status: MembershipStatus | null }): Promise<AdminMembership[]> {
  if (!hasSupabase) return seedAdmin().memberships.filter((m) => !status || m.status === status);
  const db = serviceDb(admin);
  let query = db.from("memberships").select(MEMBERSHIP_COLUMNS).order("created_at", { ascending: false }).limit(MAX_MEMBERSHIPS);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw readError("listAdminMemberships", error);
  const rows = (data ?? []) as MembershipRow[];
  const names = await employerNames(db, rows.map((m) => m.employer_id));
  return rows.map((m) => toAdminMembership(m, names));
}

// ---------------------------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------------------------

/** Pending claims and held purchases, oldest request first, each with the listing's memberships. */
export async function getClaimQueue(admin: SessionUser): Promise<ClaimRequest[]> {
  // The seed files hold no claims: claim_pending is set only by the Stripe webhook.
  if (!hasSupabase) return [];
  const db = serviceDb(admin);
  const { data, error } = await db.rpc("admin_claim_queue");
  if (error) throw readError("getClaimQueue", error);
  const rows = (data ?? []) as AdminClaimQueueRpcRow[];
  if (rows.length === 0) return [];
  const employerIds = [...new Set(rows.map((r) => r.employer_id))];
  const ms = await db.from("memberships").select(MEMBERSHIP_COLUMNS).in("employer_id", employerIds).order("created_at", { ascending: false });
  if (ms.error) throw readError("getClaimQueue", ms.error);
  const names = new Map(rows.map((r) => [r.employer_id, { slug: r.employer_slug, name: r.employer_name }]));
  const memberships = ((ms.data ?? []) as MembershipRow[]).map((m) => toAdminMembership(m, names));
  return rows.map((r) => ({
    employerId: r.employer_id,
    employerSlug: r.employer_slug,
    employerName: r.employer_name,
    employerStatus: r.employer_status,
    published: r.published,
    website: r.website,
    emailDomain: r.email_domain,
    claimPending: r.claim_pending,
    userId: r.user_id,
    requesterEmail: r.requester_email,
    kind: r.kind === "pending" ? "pending" : "held",
    ownerAccepted: r.owner_accepted,
    requestedAt: r.requested_at,
    otherTeamMembers: r.other_team_members,
    memberships: memberships.filter((m) => m.employerId === r.employer_id),
  }));
}

export interface ApproveClaimResult {
  employerName: string;
  employerSlug: string;
  requesterEmail: string | null;
  placementsResumed: number;
  teamRemoved: number;
}

export async function approveClaim(
  admin: SessionUser,
  input: { employerId: string; userId: string; removeOthers: boolean },
): Promise<AdminWriteResult<ApproveClaimResult>> {
  if (!hasSupabase) return SEED_WRITE;
  const { data, error } = await serviceDb(admin).rpc("admin_approve_claim", {
    p_employer_id: input.employerId,
    p_user_id: input.userId,
    p_admin_email: admin.email,
    p_remove_others: input.removeOthers,
  });
  if (error) return writeFailure("approveClaim", error);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    value: {
      employerName: String(r.employer_name ?? ""),
      employerSlug: String(r.employer_slug ?? ""),
      requesterEmail: typeof r.requester_email === "string" ? r.requester_email : null,
      placementsResumed: Number(r.placements_resumed ?? 0),
      teamRemoved: Number(r.team_removed ?? 0),
    },
  };
}

export interface EndedMembership {
  id: string;
  tier: MembershipTier;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export interface RejectClaimResult {
  employerName: string;
  employerSlug: string;
  requesterEmail: string | null;
  postsHidden: number;
  placementsEnded: number;
  membershipsEnded: EndedMembership[];
}

export async function rejectClaim(
  admin: SessionUser,
  input: { employerId: string; userId: string | null; endMembershipIds: string[] },
): Promise<AdminWriteResult<RejectClaimResult>> {
  if (!hasSupabase) return SEED_WRITE;
  const { data, error } = await serviceDb(admin).rpc("admin_reject_claim", {
    p_employer_id: input.employerId,
    p_user_id: input.userId,
    p_admin_email: admin.email,
    p_end_membership_ids: input.endMembershipIds,
  });
  if (error) return writeFailure("rejectClaim", error);
  const r = (data ?? {}) as Record<string, unknown>;
  const ended = Array.isArray(r.memberships_ended) ? (r.memberships_ended as Record<string, unknown>[]) : [];
  return {
    ok: true,
    value: {
      employerName: String(r.employer_name ?? ""),
      employerSlug: String(r.employer_slug ?? ""),
      requesterEmail: typeof r.requester_email === "string" ? r.requester_email : null,
      postsHidden: Number(r.posts_hidden ?? 0),
      placementsEnded: Number(r.placements_ended ?? 0),
      membershipsEnded: ended.map((m) => ({
        id: String(m.id),
        tier: m.tier as MembershipTier,
        stripeCustomerId: typeof m.stripe_customer_id === "string" ? m.stripe_customer_id : null,
        stripeSubscriptionId: typeof m.stripe_subscription_id === "string" ? m.stripe_subscription_id : null,
      })),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Featured placements
// ---------------------------------------------------------------------------------------------

/** Every placement: active first, then paused, then ended; by employer name within each. */
export async function listAdminPlacements(admin: SessionUser): Promise<AdminPlacement[]> {
  const order: Record<AdminPlacement["status"], number> = { active: 0, paused: 1, ended: 2 };
  const sort = (list: AdminPlacement[]) =>
    [...list].sort((a, b) => order[a.status] - order[b.status] || (a.employerName ?? "").localeCompare(b.employerName ?? "") || a.id.localeCompare(b.id));
  if (!hasSupabase) return sort(seedAdmin().placements);
  const db = serviceDb(admin);
  const { data, error } = await db
    .from("featured_placements")
    .select("id, employer_id, status, weight, starts_at, ends_at, notes, stripe_subscription_item_id")
    .limit(1000);
  if (error) throw readError("listAdminPlacements", error);
  const names = await employerNames(db, (data ?? []).map((p) => p.employer_id));
  return sort(
    (data ?? []).map((p) => {
      const e = names.get(p.employer_id);
      return {
        id: p.id,
        employerId: p.employer_id,
        employerSlug: e?.slug ?? null,
        employerName: e?.name ?? null,
        employerStatus: e?.status ?? null,
        status: p.status,
        weight: p.weight,
        startsAt: p.starts_at,
        endsAt: p.ends_at,
        notes: p.notes,
        stripeSubscriptionItemId: p.stripe_subscription_item_id,
      };
    }),
  );
}

export interface FeaturableEmployer {
  id: string;
  slug: string;
  name: string;
}

const MAX_FEATURABLE = 200;

/** Members (only a member can be featured), by name, matching `find` in the name or slug when given. */
export async function listFeaturableEmployers(admin: SessionUser, find: string): Promise<FeaturableEmployer[]> {
  const q = find.trim().toLowerCase();
  if (!hasSupabase) {
    return seedAdmin()
      .employers.filter((e) => e.status === "member" && (!q || e.name.toLowerCase().includes(q) || e.slug.includes(q)))
      .sort(compareEmployers)
      .slice(0, MAX_FEATURABLE)
      .map((e) => ({ id: e.id, slug: e.slug, name: e.name }));
  }
  let query = serviceDb(admin).from("employers").select("id, slug, name").eq("status", "member").order("name").limit(MAX_FEATURABLE);
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    query = query.ilike("name", pattern);
  }
  const { data, error } = await query;
  if (error) throw readError("listFeaturableEmployers", error);
  return data ?? [];
}

export async function createAdminPlacement(
  admin: SessionUser,
  input: { employerId: string; weight: number; notes: string | null; startsAt: string | null; endsAt: string | null },
): Promise<AdminWriteResult<{ id: string }>> {
  if (!hasSupabase) return SEED_WRITE;
  const { data, error } = await serviceDb(admin).rpc("admin_create_featured_placement", {
    p_employer_id: input.employerId,
    p_weight: input.weight,
    p_notes: input.notes,
    p_admin_email: admin.email,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
  });
  if (error) return writeFailure("createAdminPlacement", error);
  return { ok: true, value: { id: String(data) } };
}

export type PlacementPatch = Partial<{
  status: AdminPlacement["status"];
  weight: number;
  notes: string | null;
  starts_at: string | null;
  ends_at: string | null;
}>;

export async function updateAdminPlacement(
  admin: SessionUser,
  placementId: string,
  patch: PlacementPatch,
): Promise<AdminWriteResult<{ changes: Record<string, unknown> }>> {
  if (!hasSupabase) return SEED_WRITE;
  const { data, error } = await serviceDb(admin).rpc("admin_update_featured_placement", {
    p_placement_id: placementId,
    p_patch: patch as Database["public"]["Functions"]["admin_update_featured_placement"]["Args"]["p_patch"],
    p_admin_email: admin.email,
  });
  if (error) return writeFailure("updateAdminPlacement", error);
  return { ok: true, value: { changes: ((data as { changes?: Record<string, unknown> } | null)?.changes ?? {}) } };
}

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------

/** Counts for /admin. */
export async function getAdminOverview(admin: SessionUser): Promise<AdminOverview> {
  if (!hasSupabase) {
    const seed = seedAdmin();
    return {
      employers: seed.employers.length,
      published: seed.employers.filter((e) => e.published).length,
      members: seed.employers.filter((e) => e.status === "member").length,
      claimsWaiting: 0,
      liveMemberships: seed.memberships.filter((m) => m.status === "active" || m.status === "trialing" || m.status === "past_due").length,
      activePlacements: seed.placements.filter((p) => p.status === "active").length,
      seed: true,
    };
  }
  const db = serviceDb(admin);
  const count = async (label: string, q: PromiseLike<{ count: number | null; error: { message: string; code?: string } | null }>) => {
    const { count: n, error } = await q;
    if (error) throw readError(`getAdminOverview ${label}`, error);
    return n ?? 0;
  };
  const head = { count: "exact" as const, head: true };
  const [employers, published, memberCount, liveMemberships, activePlacements, queue] = await Promise.all([
    count("employers", db.from("employers").select("id", head)),
    count("published", db.from("employers").select("id", head).eq("published", true)),
    count("members", db.from("employers").select("id", head).eq("status", "member")),
    count("memberships", db.from("memberships").select("id", head).in("status", ["active", "trialing", "past_due"])),
    count("placements", db.from("featured_placements").select("id", head).eq("status", "active")),
    db.rpc("admin_claim_queue"),
  ]);
  if (queue.error) throw readError("getAdminOverview claims", queue.error);
  return {
    employers,
    published,
    members: memberCount,
    claimsWaiting: ((queue.data ?? []) as unknown[]).length,
    liveMemberships,
    activePlacements,
    seed: false,
  };
}
