import "server-only";

import members from "@/data/members.json";
import { anySupabaseEnv, isDemoMode } from "@/lib/auth/config";
import { deployTarget } from "@/lib/deploy";
import type { MembershipSummary } from "@/lib/auth/types";
import { localDate, type MembershipStatus } from "@/lib/billing/quotas";
import { isTier, type Tier } from "@/lib/billing/tiers";
import {
  EVENT_LEASE_MS,
  HELD_PLACEMENT_NOTE,
  type BillingAuth,
  type BillingStore,
  type EmployerPatch,
  type EmployerSnapshot,
  type FeaturedStatus,
  type MembershipSnapshot,
  type PlacementSnapshot,
} from "@/lib/billing/webhooks";
import { env, hasSupabase, siteUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { startOfCountyDay } from "./shared";
import { getSeedStore } from "./seed-store";
import { dbError, publicDb, type Db } from "./supabase";

/**
 * Memberships, featured placements and employer stats (SPEC 7, 10.4).
 *
 * Reads for the dashboard use the cookie-bound client, so RLS limits them to the signed-in
 * employer's rows. The service role is used in one place only: the BillingStore for the Stripe
 * webhook and the lapse job (route handlers that have verified Stripe's signature or the cron
 * secret). The raw-event stats and the quiz count go through narrow SECURITY DEFINER functions
 * (20261028000400_private_reads.sql) with the user's or the public client.
 *
 * Without Supabase (seed mode) reads come from data/members.json and data/featured.json.
 */

// ---------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------

export interface MembershipRecord extends MembershipSummary {
  id: string;
}

export interface FeaturedPlacementRecord {
  id: string;
  status: FeaturedStatus;
  startsAt: string | null;
  endsAt: string | null;
  weight: number;
  notes: string | null;
  stripeSubscriptionItemId: string | null;
  /** Paused by the webhook until admin approves the listing claim. */
  heldForClaim: boolean;
}

export interface EmployerStats {
  /** Length of the window in days, ending today (county time). */
  days: number;
  /** First day of the window, YYYY-MM-DD in county time. */
  since: string;
  profileViews: number;
  resultsAppearances: number;
  featuredAppearances: number;
  featuredClicks: number;
  outboundClicks: number;
  postViews: number;
  postClicks: number;
  /** featuredClicks / featuredAppearances, 0 to 1; null with no appearances (no rate to show). */
  clickThroughRate: number | null;
  /** True in demo mode: the numbers are zeros, not data. Label them as a demo. */
  demo: boolean;
  /** Where the numbers came from: nightly rollups, raw events for days not rolled up yet, or nothing. */
  source: "daily" | "daily+events" | "events" | "none" | "demo";
}

const MEMBERSHIP_COLUMNS =
  "id, employer_id, tier, status, stripe_customer_id, stripe_subscription_id, current_period_start, current_period_end, cancel_at, grace_until, created_at";

type MembershipRow = {
  id: string;
  employer_id: string;
  tier: Tier;
  status: MembershipStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at: string | null;
  grace_until: string | null;
  created_at: string;
};

function toRecord(row: MembershipRow): MembershipRecord {
  return {
    id: row.id,
    tier: row.tier,
    status: row.status,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    graceUntil: row.grace_until,
    cancelAt: row.cancel_at,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
  };
}

function toSnapshot(row: MembershipRow): MembershipSnapshot {
  return {
    id: row.id,
    employerId: row.employer_id,
    tier: row.tier,
    status: row.status,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAt: row.cancel_at,
    graceUntil: row.grace_until,
  };
}

/** The same demo rule as the dashboard and middleware (lib/auth/session.ts isDemo). */
function isDemo(): boolean {
  const supabaseConfigured =
    hasSupabase ||
    anySupabaseEnv(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return isDemoMode({ supabaseConfigured, deploy: deployTarget(), demoFlag: process.env.VCC_DEMO_MODE });
}

function time(iso: string | null): number {
  return iso ? new Date(iso).getTime() : Number.NEGATIVE_INFINITY;
}

/**
 * An employer can have several memberships over time (a lapsed one, then a new subscription). The
 * current one: active or trialing first, then past due or canceled still inside grace, then the
 * rest; ties go to the latest period end, then the newest row.
 */
export function pickCurrentMembership<T extends { status: MembershipStatus; grace_until: string | null; current_period_end: string | null; created_at: string }>(
  rows: readonly T[],
  now: Date = new Date(),
): T | null {
  const rank = (r: T) => {
    if (r.status === "active" || r.status === "trialing") return 0;
    if (r.status !== "lapsed" && r.grace_until && new Date(r.grace_until).getTime() >= now.getTime()) return r.status === "past_due" ? 1 : 2;
    return 3;
  };
  return (
    [...rows].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        time(b.current_period_end) - time(a.current_period_end) ||
        time(b.created_at) - time(a.created_at),
    )[0] ?? null
  );
}

// ---------------------------------------------------------------------------------------------
// Seed mode
// ---------------------------------------------------------------------------------------------

const MEMBERSHIP_STATUSES: readonly MembershipStatus[] = ["trialing", "active", "past_due", "canceled", "lapsed"];

function seedEmployerSlug(employerId: string): string | null {
  return getSeedStore().employers.find((e) => e.id === employerId)?.slug ?? null;
}

function seedMembership(employerId: string): MembershipRecord | null {
  const slug = seedEmployerSlug(employerId);
  if (!slug) return null;
  const seeded = (members as ReadonlyArray<{ employer_slug: string; tier: string; status: string }>).find((m) => m.employer_slug === slug);
  if (!seeded || !isTier(seeded.tier) || !(MEMBERSHIP_STATUSES as readonly string[]).includes(seeded.status)) return null;
  return {
    id: `seed-membership-${slug}`,
    tier: seeded.tier,
    status: seeded.status as MembershipStatus,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    graceUntil: null,
    cancelAt: null,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
  };
}

function seedPlacement(employerId: string): FeaturedPlacementRecord | null {
  const slug = seedEmployerSlug(employerId);
  const seeded = slug ? getSeedStore().featured.find((f) => f.employer_slug === slug) : undefined;
  if (!seeded) return null;
  return {
    id: `seed-featured-${seeded.employer_slug}`,
    status: seeded.status,
    startsAt: null,
    endsAt: null,
    weight: seeded.weight,
    notes: seeded.notes ?? null,
    stripeSubscriptionItemId: null,
    heldForClaim: false,
  };
}

// ---------------------------------------------------------------------------------------------
// Dashboard reads (cookie-bound client, RLS)
// ---------------------------------------------------------------------------------------------

async function userDb(): Promise<Db> {
  return (await createSupabaseServerClient()) as unknown as Db;
}

/** The employer's current membership (see pickCurrentMembership), or null. */
export async function getMembershipForEmployer(employerId: string, db?: Db): Promise<MembershipRecord | null> {
  if (!hasSupabase && !db) return seedMembership(employerId);
  const client = db ?? (await userDb());
  const { data, error } = await client.from("memberships").select(MEMBERSHIP_COLUMNS).eq("employer_id", employerId);
  if (error) throw dbError("getMembershipForEmployer", error);
  const current = pickCurrentMembership((data ?? []) as MembershipRow[]);
  return current ? toRecord(current) : null;
}

/** The employer's featured placement: active first, then paused, then the latest ended one. */
export async function getFeaturedPlacementForEmployer(employerId: string, db?: Db): Promise<FeaturedPlacementRecord | null> {
  if (!hasSupabase && !db) return seedPlacement(employerId);
  const client = db ?? (await userDb());
  const { data, error } = await client
    .from("featured_placements")
    .select("id, status, starts_at, ends_at, weight, notes, stripe_subscription_item_id, updated_at")
    .eq("employer_id", employerId);
  if (error) throw dbError("getFeaturedPlacementForEmployer", error);
  const order: Record<FeaturedStatus, number> = { active: 0, paused: 1, ended: 2 };
  const row = [...(data ?? [])].sort((a, b) => order[a.status] - order[b.status] || time(b.updated_at) - time(a.updated_at))[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    weight: row.weight,
    notes: row.notes,
    stripeSubscriptionItemId: row.stripe_subscription_item_id,
    heldForClaim: row.status === "paused" && row.notes === HELD_PLACEMENT_NOTE,
  };
}

const STAT_KINDS = [
  ["profile_view", "profileViews"],
  ["results_appearance", "resultsAppearances"],
  ["featured_appearance", "featuredAppearances"],
  ["featured_click", "featuredClicks"],
  ["outbound_click", "outboundClicks"],
  ["post_view", "postViews"],
  ["post_click", "postClicks"],
] as const;

type Counts = Pick<
  EmployerStats,
  "profileViews" | "resultsAppearances" | "featuredAppearances" | "featuredClicks" | "outboundClicks" | "postViews" | "postClicks"
>;

function zeroCounts(): Counts {
  return { profileViews: 0, resultsAppearances: 0, featuredAppearances: 0, featuredClicks: 0, outboundClicks: 0, postViews: 0, postClicks: 0 };
}

/** YYYY-MM-DD in county time. */
export function countyDate(at: Date): string {
  const { year, month, day } = localDate(at);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The county date `days` after a YYYY-MM-DD date (negative goes back). */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function withRate(counts: Counts): Pick<EmployerStats, "clickThroughRate"> & Counts {
  return {
    ...counts,
    clickThroughRate: counts.featuredAppearances > 0 ? counts.featuredClicks / counts.featuredAppearances : null,
  };
}

export interface StatsDeps {
  /** Cookie-bound client (RLS). */
  userDb?: Db;
  now?: Date;
}

/**
 * Last `days` days (default 30, ending today in county time) of profile views, results and
 * featured appearances, featured clicks, outbound clicks and post views. Rolled-up days come from
 * employer_stats_daily (RLS: the employer's own rows); days after the last rollup are counted from
 * employer_events through employer_event_counts() (20261028000400_private_reads.sql), which answers
 * only for an employer the caller manages. Everything runs as the signed-in user: no service role
 * in this page read (SPEC 5). Zeros in demo mode, with demo: true.
 */
export async function getEmployerStats(employerId: string, days: number = 30, deps: StatsDeps = {}): Promise<EmployerStats> {
  const now = deps.now ?? new Date();
  const span = Math.max(1, Math.min(366, Math.floor(days)));
  const today = countyDate(now);
  const since = shiftDate(today, -(span - 1));
  if (!deps.userDb && !hasSupabase) {
    return { days: span, since, ...withRate(zeroCounts()), demo: isDemo(), source: isDemo() ? "demo" : "none" };
  }

  const db = deps.userDb ?? (await userDb());
  const { data: daily, error } = await db
    .from("employer_stats_daily")
    .select("date, profile_views, results_appearances, featured_appearances, featured_clicks, outbound_clicks, post_views, post_clicks")
    .eq("employer_id", employerId)
    .gte("date", since)
    .lte("date", today);
  if (error) throw dbError("getEmployerStats", error);

  const counts = zeroCounts();
  let lastRolled: string | null = null;
  for (const row of daily ?? []) {
    counts.profileViews += row.profile_views;
    counts.resultsAppearances += row.results_appearances;
    counts.featuredAppearances += row.featured_appearances;
    counts.featuredClicks += row.featured_clicks;
    counts.outboundClicks += row.outbound_clicks;
    counts.postViews += row.post_views;
    counts.postClicks += row.post_clicks;
    if (!lastRolled || row.date > lastRolled) lastRolled = row.date;
  }

  // Days not rolled up yet (today, or every day before the first nightly run) come from raw events.
  const remainderFrom = lastRolled ? shiftDate(lastRolled, 1) : since;
  let usedEvents = false;
  if (remainderFrom <= today) {
    const from = startOfCountyDay(new Date(`${remainderFrom}T12:00:00Z`));
    const { data: events, error: eventsError } = await db.rpc("employer_event_counts", { p_employer_id: employerId, p_from: from });
    if (eventsError) throw dbError("getEmployerStats", eventsError);
    const byKind = new Map(STAT_KINDS);
    for (const row of (events ?? []) as { kind: string; count: number }[]) {
      const key = byKind.get(row.kind as (typeof STAT_KINDS)[number][0]);
      if (!key) continue;
      counts[key] += Number(row.count) || 0;
      usedEvents = true;
    }
  }
  const source: EmployerStats["source"] = lastRolled ? (usedEvents ? "daily+events" : "daily") : usedEvents ? "events" : "none";
  return { days: span, since, ...withRate(counts), demo: false, source };
}

function serviceClientOrNull(): Db | null {
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createSupabaseAdminClient() as unknown as Db;
}

// ---------------------------------------------------------------------------------------------
// Quiz session count (Join page stat tile)
// ---------------------------------------------------------------------------------------------

const COUNT_CACHE_MS = 5 * 60 * 1000;
let quizCountCache: { at: number; value: number | null } | null = null;

/**
 * How many quizzes have been taken: quiz_session_count() (20261028000400_private_reads.sql), a bare
 * count anon may call while quiz_sessions itself stays closed. Runs with the public client, so the
 * Join page needs no service role (SPEC 5). Null in seed mode or when the count fails, so the tile
 * can say the number is not available instead of showing a made-up one. Cached 5 minutes.
 */
export async function getQuizSessionCount(db?: Db | null): Promise<number | null> {
  const client = db === undefined ? (hasSupabase ? publicDb() : null) : db;
  if (!client) return null;
  if (db === undefined && quizCountCache && Date.now() - quizCountCache.at < COUNT_CACHE_MS) return quizCountCache.value;
  let value: number | null = null;
  try {
    const { data, error } = await client.rpc("quiz_session_count");
    if (error) console.error(`[lib/data] getQuizSessionCount: ${error.message}`);
    else value = typeof data === "number" ? data : Number(data ?? 0);
    if (value !== null && !Number.isFinite(value)) value = null;
  } catch (err) {
    console.error(`[lib/data] getQuizSessionCount: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (db === undefined) quizCountCache = { at: Date.now(), value };
  return value;
}

// ---------------------------------------------------------------------------------------------
// BillingStore: the service-role writes behind the Stripe webhook and the lapse job
// ---------------------------------------------------------------------------------------------

const EMPLOYER_COLUMNS = "id, slug, name, status, published, claimed_at, claim_pending, claim_requested_email, email_domain";

type EmployerRow = {
  id: string;
  slug: string;
  name: string;
  status: EmployerSnapshot["status"];
  published: boolean;
  claimed_at: string | null;
  claim_pending: boolean;
  claim_requested_email: string | null;
  email_domain: string | null;
};

function toEmployer(row: EmployerRow): EmployerSnapshot {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    published: row.published,
    claimedAt: row.claimed_at,
    claimPending: row.claim_pending,
    claimRequestedEmail: row.claim_requested_email,
    emailDomain: row.email_domain,
  };
}

function check<T>(where: string, result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw dbError(`billing ${where}`, result.error);
  return result.data;
}

function one<T>(where: string, result: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  const data = check(where, result);
  if (data === null || data === undefined) throw new Error(`lib/data billing ${where}: no row returned`);
  return data as NonNullable<T>;
}

/**
 * The BillingStore over a service-role client. Route handlers only (app/api/stripe/webhook,
 * app/api/cron/lapse), after the caller is verified.
 */
export function createBillingStore(db: Db): BillingStore {
  return {
    async claimEvent(id, type, now) {
      const nowIso = now.toISOString();
      const inserted = check(
        "claimEvent",
        await db.from("stripe_events").upsert({ id, type, received_at: nowIso }, { onConflict: "id", ignoreDuplicates: true }).select("id"),
      );
      if (inserted && inserted.length > 0) return "claimed";
      const row = check("claimEvent", await db.from("stripe_events").select("processed_at, received_at").eq("id", id).maybeSingle());
      if (!row) return "in_flight";
      if (row.processed_at) return "duplicate";
      // Unfinished and older than the lease: the run that claimed it died. Take it over.
      const cutoff = new Date(now.getTime() - EVENT_LEASE_MS).toISOString();
      const taken = check(
        "claimEvent",
        await db.from("stripe_events").update({ received_at: nowIso }).eq("id", id).is("processed_at", null).lt("received_at", cutoff).select("id"),
      );
      return taken && taken.length > 0 ? "claimed" : "in_flight";
    },

    async finishEvent(id, now) {
      check("finishEvent", await db.from("stripe_events").update({ processed_at: now.toISOString() }).eq("id", id));
    },

    async releaseEvent(id) {
      check("releaseEvent", await db.from("stripe_events").delete().eq("id", id).is("processed_at", null));
    },

    async claimNotice(key, now) {
      const nowIso = now.toISOString();
      const inserted = check(
        "claimNotice",
        await db
          .from("stripe_events")
          .upsert({ id: key, type: "notice", received_at: nowIso, processed_at: nowIso }, { onConflict: "id", ignoreDuplicates: true })
          .select("id"),
      );
      return Boolean(inserted && inserted.length > 0);
    },

    async getEmployerBySlug(slug) {
      const row = check("getEmployerBySlug", await db.from("employers").select(EMPLOYER_COLUMNS).eq("slug", slug).maybeSingle());
      return row ? toEmployer(row as EmployerRow) : null;
    },

    async getEmployersByIds(ids) {
      if (ids.length === 0) return [];
      const rows = check("getEmployersByIds", await db.from("employers").select(EMPLOYER_COLUMNS).in("id", [...ids]));
      return ((rows ?? []) as EmployerRow[]).map(toEmployer);
    },

    async getMembershipBySubscription(subscriptionId) {
      const row = check(
        "getMembershipBySubscription",
        await db.from("memberships").select(MEMBERSHIP_COLUMNS).eq("stripe_subscription_id", subscriptionId).maybeSingle(),
      );
      return row ? toSnapshot(row as MembershipRow) : null;
    },

    async getMembershipsForEmployers(employerIds) {
      if (employerIds.length === 0) return [];
      const rows = check("getMembershipsForEmployers", await db.from("memberships").select(MEMBERSHIP_COLUMNS).in("employer_id", [...employerIds]));
      return ((rows ?? []) as MembershipRow[]).map(toSnapshot);
    },

    async getPlacementsForEmployers(employerIds) {
      if (employerIds.length === 0) return [];
      const rows = check(
        "getPlacementsForEmployers",
        await db.from("featured_placements").select("id, employer_id, stripe_subscription_item_id, status").in("employer_id", [...employerIds]),
      );
      return (rows ?? []).map(
        (r): PlacementSnapshot => ({ id: r.id, employerId: r.employer_id, stripeSubscriptionItemId: r.stripe_subscription_item_id, status: r.status }),
      );
    },

    async getEmployerUser(employerId, userId) {
      const row = check(
        "getEmployerUser",
        await db.from("employer_users").select("role, accepted_at").eq("employer_id", employerId).eq("user_id", userId).maybeSingle(),
      );
      return row ? { role: row.role, acceptedAt: row.accepted_at } : null;
    },

    async ownerEmails(employerId) {
      const rows = check(
        "ownerEmails",
        await db.from("employer_users").select("user_id").eq("employer_id", employerId).eq("role", "owner").not("accepted_at", "is", null),
      );
      const emails = await Promise.all(
        (rows ?? []).map(async (r) => {
          const { data, error } = await db.auth.admin.getUserById(r.user_id);
          if (error) {
            console.error(`[billing] owner ${r.user_id} lookup failed: ${error.message}`);
            return null;
          }
          return data.user?.email?.trim().toLowerCase() || null;
        }),
      );
      return [...new Set(emails.filter((e): e is string => Boolean(e)))];
    },

    async createEmployer(input) {
      const taken = check("createEmployer", await db.from("employers").select("slug").like("slug", `${input.slugBase}%`));
      const used = new Set((taken ?? []).map((r) => r.slug));
      for (let n = 1; n < 200; n += 1) {
        const slug = n === 1 ? input.slugBase : `${input.slugBase}-${n}`;
        if (used.has(slug)) continue;
        const result = await db
          .from("employers")
          .insert({
            slug,
            name: input.name,
            status: input.status,
            published: input.published,
            claimed_at: input.claimedAt,
            email_domain: input.emailDomain,
          })
          .select("id, slug")
          .single();
        if (result.error?.code === "23505") {
          used.add(slug); // Taken since the read above.
          continue;
        }
        return one("createEmployer", result);
      }
      throw new Error(`lib/data billing createEmployer: no free slug for ${input.slugBase}`);
    },

    async updateEmployer(id, patch: EmployerPatch) {
      let query = db.from("employers").update(patch).eq("id", id);
      // A hidden listing is admin's call: billing never changes its status.
      if (patch.status !== undefined) query = query.neq("status", "hidden");
      check("updateEmployer", await query);
    },

    async upsertMembership(employerId, write) {
      const row = one(
        "upsertMembership",
        await db
          .from("memberships")
          .upsert({ employer_id: employerId, ...write }, { onConflict: "stripe_subscription_id" })
          .select("id, grace_until")
          .single(),
      );
      // memberships_set_grace_until moves grace_until with current_period_end unless the same
      // statement changed it; when our value equals the old one it wins, so set it again.
      const planned = write.grace_until ? new Date(write.grace_until).getTime() : null;
      const stored = row.grace_until ? new Date(row.grace_until).getTime() : null;
      if (planned !== stored) {
        check("upsertMembership", await db.from("memberships").update({ grace_until: write.grace_until }).eq("id", row.id));
      }
      return { id: row.id };
    },

    async upsertEmployerUser({ employerId, userId, role, acceptedAt, invitedAt }) {
      const existing = check(
        "upsertEmployerUser",
        await db.from("employer_users").select("id, accepted_at").eq("employer_id", employerId).eq("user_id", userId).maybeSingle(),
      );
      if (existing) {
        // A purchase held for review (acceptedAt null) changes nothing on a row the user already
        // has: no editor-to-owner upgrade and no lost access to what they had. A granted purchase
        // makes them the owner and keeps the first acceptance date.
        if (!acceptedAt) return;
        check(
          "upsertEmployerUser",
          await db.from("employer_users").update({ role, accepted_at: existing.accepted_at ?? acceptedAt }).eq("id", existing.id),
        );
        return;
      }
      const inserted = await db
        .from("employer_users")
        .insert({ employer_id: employerId, user_id: userId, role, invited_at: invitedAt, accepted_at: acceptedAt });
      if (inserted.error?.code === "23505") return; // A concurrent run linked them first.
      check("upsertEmployerUser", inserted);
    },

    async removeOtherMembers(employerId, keepUserId) {
      check("removeOtherMembers", await db.from("employer_users").delete().eq("employer_id", employerId).neq("user_id", keepUserId));
    },

    async createPlacement(employerId, op) {
      check(
        "createPlacement",
        await db.from("featured_placements").upsert(
          {
            employer_id: employerId,
            stripe_subscription_item_id: op.itemId,
            status: op.status,
            starts_at: op.startsAt,
            notes: op.notes,
          },
          { onConflict: "stripe_subscription_item_id", ignoreDuplicates: true },
        ),
      );
    },

    async updatePlacement(op) {
      check("updatePlacement", await db.from("featured_placements").update({ status: op.status, ends_at: op.endsAt }).eq("id", op.placementId));
    },

    async listLapseCandidates(now) {
      const rows = check(
        "listLapseCandidates",
        await db.from("memberships").select(MEMBERSHIP_COLUMNS).in("status", ["canceled", "past_due"]).lt("grace_until", now.toISOString()),
      );
      return ((rows ?? []) as MembershipRow[]).map(toSnapshot);
    },

    async listRenewalCandidates(now, until) {
      const rows = check(
        "listRenewalCandidates",
        await db
          .from("memberships")
          .select(MEMBERSHIP_COLUMNS)
          .in("status", ["active", "trialing"])
          .not("stripe_subscription_id", "is", null)
          .gt("current_period_end", now.toISOString())
          .lte("current_period_end", until.toISOString()),
      );
      return ((rows ?? []) as MembershipRow[]).map(toSnapshot);
    },

    async lapseMembership(id) {
      const rows = check(
        "lapseMembership",
        await db.from("memberships").update({ status: "lapsed" }).eq("id", id).in("status", ["canceled", "past_due"]).select("id"),
      );
      return Boolean(rows && rows.length > 0);
    },
  };
}

/** Supabase Auth admin for the purchaser: generateLink(magiclink) creates the user when new. */
export function createBillingAuth(db: Db): BillingAuth {
  return {
    async prepareSignIn(email) {
      let link = await db.auth.admin.generateLink({ type: "magiclink", email });
      if (link.error) {
        // Some Auth versions do not create users for magiclink: create, then ask again.
        const created = await db.auth.admin.createUser({ email, email_confirm: true });
        if (created.error && !/already|exists|registered/i.test(created.error.message)) {
          throw new Error(`billing prepareSignIn: ${created.error.message}`);
        }
        link = await db.auth.admin.generateLink({ type: "magiclink", email });
        if (link.error) throw new Error(`billing prepareSignIn: ${link.error.message}`);
      }
      const userId = link.data.user?.id;
      if (!userId) throw new Error("billing prepareSignIn: no user in the generateLink response");
      return { userId, tokenHash: link.data.properties?.hashed_token ?? null };
    },
  };
}

/**
 * The origin for links in billing emails, which have no request to take a host from (the Stripe
 * webhook, the lapse job): lib/env siteUrl, so NEXT_PUBLIC_SITE_URL, else the deploy's own address.
 */
export function billingSiteUrl(): string {
  return new URL(siteUrl).origin;
}

/** Store and auth over the service role, or null when it is not configured. Route handlers only. */
export function serviceBillingStore(): { store: BillingStore; auth: BillingAuth; db: Db } | null {
  const db = serviceClientOrNull();
  if (!db) return null;
  return { store: createBillingStore(db), auth: createBillingAuth(db), db };
}

