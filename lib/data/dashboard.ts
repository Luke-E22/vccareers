import "server-only";

import { hasSupabase } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCareerTypes } from "./careers";
import { getEmployer } from "./employers";
import { getIndustries } from "./industries";
import { getEmployerStats, getFeaturedPlacementForEmployer } from "./memberships";
import { getEmployerPost, getEmployerPosts } from "./news";
import { dbError, type Db } from "./supabase";

/**
 * Data access for the employer dashboard and the news composer (SPEC 10.3, 10.4). Pages never
 * query Supabase directly (SPEC 5).
 *
 * Reads and writes of the employer's own rows go through the cookie-bound client, so RLS and the
 * column grants decide what the signed-in employer user may do (employers public columns,
 * employer_career_types, news_posts). The service role appears only in uploadLogo (after
 * can_edit_listing as the user), the invite helpers and acceptInvite, which are called from Server
 * Actions and route handlers after the caller is verified (owner check, or the user's own row).
 *
 * In demo mode (no Supabase, lib/auth/session demo context) reads fall back to the seed files and
 * writes are never called: every action returns the demo message first.
 */

export type PostStatus = "draft" | "published" | "hidden";
export type PostType = "opening" | "update" | "event";

/** One of the employer's posts, any status, as the dashboard and composer use it. */
export interface DashboardPost {
  id: string;
  slug: string;
  type: PostType;
  title: string;
  excerpt: string | null;
  body: string;
  linkUrl: string | null;
  linkLabel: string | null;
  eventStartsAt: string | null;
  eventLocation: string | null;
  status: PostStatus;
  publishedAt: string | null;
  periodKey: string | null;
}

/** The snake_case row shape lib/data/news getEmployerPosts returns (news_posts columns). */
interface EmployerPostRow {
  id: string;
  slug: string;
  type: PostType;
  title: string;
  excerpt: string | null;
  body: string;
  link_url: string | null;
  link_label: string | null;
  event_starts_at: string | null;
  event_location: string | null;
  status: PostStatus;
  published_at: string | null;
  period_key: string | null;
}

export function toDashboardPost(row: EmployerPostRow): DashboardPost {
  return {
    id: row.id,
    slug: row.slug,
    type: row.type,
    title: row.title,
    excerpt: row.excerpt,
    body: row.body ?? "",
    linkUrl: row.link_url,
    linkLabel: row.link_label,
    eventStartsAt: row.event_starts_at,
    eventLocation: row.event_location,
    status: row.status,
    publishedAt: row.published_at,
    periodKey: row.period_key,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** The employer's posts, newest first (all statuses; RLS: own rows only; empty in demo mode). */
export async function getDashboardPosts(employerId: string): Promise<DashboardPost[]> {
  const rows = await getEmployerPosts(employerId);
  return rows.map(toDashboardPost);
}

/** One of the employer's posts by id, or null (not theirs, or not found). */
export async function getDashboardPost(employerId: string, id: string): Promise<DashboardPost | null> {
  if (!isUuid(id)) return null;
  const row = await getEmployerPost(employerId, id);
  return row ? toDashboardPost(row) : null;
}

async function cookieDb(): Promise<Db> {
  return (await createSupabaseServerClient()) as unknown as Db;
}

// ---------------------------------------------------------------------------------------------
// Stats and featured placement (lib/data/memberships)
// ---------------------------------------------------------------------------------------------

/** Last-30-day counts for the Stats tiles (SPEC 10.4, 9.2). */
export interface StatsView {
  profileViews: number;
  resultsAppearances: number;
  featuredAppearances: number;
  featuredClicks: number;
  outboundClicks: number;
  postViews: number;
}

export const ZERO_STATS: StatsView = {
  profileViews: 0,
  resultsAppearances: 0,
  featuredAppearances: 0,
  featuredClicks: 0,
  outboundClicks: 0,
  postViews: 0,
};

/** The employer's stats for the last `days` days. Zeros in demo mode (the page labels them). */
export async function getDashboardStats(employerId: string, demo: boolean, days = 30): Promise<StatsView> {
  if (demo) return { ...ZERO_STATS };
  const s = await getEmployerStats(employerId, days);
  return {
    profileViews: s.profileViews,
    resultsAppearances: s.resultsAppearances,
    featuredAppearances: s.featuredAppearances,
    featuredClicks: s.featuredClicks,
    outboundClicks: s.outboundClicks,
    postViews: s.postViews,
  };
}

export interface FeaturedView {
  status: "active" | "paused" | "ended";
  active: boolean;
  since: string | null;
  /** Paused by the webhook until admin approves the listing claim. */
  heldForClaim: boolean;
}

/** The employer's featured placement for Billing (seed placement in demo mode), or null. */
export async function getDashboardFeatured(employerId: string): Promise<FeaturedView | null> {
  const f = await getFeaturedPlacementForEmployer(employerId);
  if (!f) return null;
  return { status: f.status, active: f.status === "active", since: f.startsAt ?? null, heldForClaim: f.heldForClaim };
}

// ---------------------------------------------------------------------------------------------
// Listing editor reads
// ---------------------------------------------------------------------------------------------

export interface HiringForChoice {
  slug: string;
  title: string;
}

/** Career types the employer lists now (employer_career_types; RLS: own rows, any published state). */
export async function getEmployerHiringFor(employer: { id: string; slug: string }, demo: boolean): Promise<HiringForChoice[]> {
  if (demo || !hasSupabase) {
    const profile = await getEmployer(employer.slug);
    return (profile?.hiringFor ?? []).map((h) => ({ slug: h.slug, title: h.title }));
  }
  const db = await cookieDb();
  const { data, error } = await db
    .from("employer_career_types")
    .select("created_at, career_types(slug, title)")
    .eq("employer_id", employer.id)
    .order("created_at");
  if (error) throw dbError("getEmployerHiringFor", error);
  return data
    .map((row) => row.career_types)
    .filter((ct): ct is { slug: string; title: string } => Boolean(ct))
    .map((ct) => ({ slug: ct.slug, title: ct.title }));
}

export interface ListingOptionsData {
  industries: { id: string; slug: string; name: string }[];
  careerTypes: { id: string; slug: string; title: string }[];
}

/** Industries and published career types for the listing editor's pickers. */
export async function getListingOptions(): Promise<ListingOptionsData> {
  const [industries, careerTypes] = await Promise.all([getIndustries(), getCareerTypes()]);
  return {
    industries: industries.map((i) => ({ id: i.id, slug: i.slug, name: i.name })),
    careerTypes: careerTypes.map((c) => ({ id: c.id, slug: c.slug, title: c.title })).sort((a, b) => a.title.localeCompare(b.title)),
  };
}

// ---------------------------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------------------------

export interface TeamMember {
  userId: string;
  role: "owner" | "editor";
  invitedAt: string | null;
  acceptedAt: string | null;
}

/**
 * The employer's team (employer_users; RLS lets a team member read teammates' rows). Emails live
 * in auth.users, which only the service role can read, so rows carry role and dates; the page
 * names the signed-in user. [CONFIRM: show teammates' email addresses (needs a service-role read)?]
 */
export async function getTeam(employerId: string, demo: boolean, self: { id: string }): Promise<TeamMember[]> {
  if (demo || !hasSupabase) return [{ userId: self.id, role: "owner", invitedAt: null, acceptedAt: null }];
  const db = await cookieDb();
  const { data, error } = await db
    .from("employer_users")
    .select("user_id, role, invited_at, accepted_at")
    .eq("employer_id", employerId)
    .order("invited_at");
  if (error) throw dbError("getTeam", error);
  return data.map((r) => ({ userId: r.user_id, role: r.role, invitedAt: r.invited_at, acceptedAt: r.accepted_at }));
}

// ---------------------------------------------------------------------------------------------
// Writes through the cookie-bound client (RLS)
// ---------------------------------------------------------------------------------------------

export type WriteErrorCode = "period_taken" | "slug_taken" | "limit" | "denied" | "not_found" | "failed";
export type WriteResult<T = null> = { ok: true; value: T } | { ok: false; code: WriteErrorCode; message: string };

interface PgError {
  code?: string;
  message: string;
}

export function classifyWriteError(error: PgError): WriteErrorCode {
  if (error.code === "23505") {
    if (/one_per_period/.test(error.message)) return "period_taken";
    if (/slug/.test(error.message)) return "slug_taken";
    return "failed";
  }
  if (error.code === "23514" && /at most 10 career types/i.test(error.message)) return "limit";
  if (error.code === "42501" || error.code === "PGRST301") return "denied";
  return "failed";
}

function fail<T>(where: string, error: PgError): WriteResult<T> {
  const code = classifyWriteError(error);
  if (code === "failed" || code === "denied") console.error(`[lib/data/dashboard] ${where}: ${error.message}${error.code ? ` (${error.code})` : ""}`);
  return { ok: false, code, message: error.message };
}

/** The news_posts columns an employer user may write (column grants). */
export interface PostWrite {
  slug: string;
  type: PostType;
  title: string;
  excerpt: string | null;
  body: string;
  link_url: string | null;
  link_label: string | null;
  event_starts_at: string | null;
  event_location: string | null;
  status: "draft" | "published";
  published_at: string | null;
  period_key: string | null;
}

export async function insertPost(employerId: string, row: PostWrite): Promise<WriteResult<{ id: string; slug: string }>> {
  const db = await cookieDb();
  const { data, error } = await db
    .from("news_posts")
    .insert({ ...row, employer_id: employerId })
    .select("id, slug")
    .single();
  if (error) return fail("insertPost", error);
  return { ok: true, value: data };
}

export async function updatePost(employerId: string, id: string, row: PostWrite): Promise<WriteResult<{ id: string; slug: string }>> {
  const db = await cookieDb();
  const { data, error } = await db
    .from("news_posts")
    .update(row)
    .eq("id", id)
    .eq("employer_id", employerId)
    .neq("status", "hidden")
    .select("id, slug")
    .maybeSingle();
  if (error) return fail("updatePost", error);
  if (!data) return { ok: false, code: "not_found", message: "post not found" };
  return { ok: true, value: data };
}

/** Deletes a draft. Published posts are not deleted from the dashboard (see PROGRESS [CONFIRM]). */
export async function deleteDraftPost(employerId: string, id: string): Promise<WriteResult<null>> {
  const db = await cookieDb();
  const { data, error } = await db
    .from("news_posts")
    .delete()
    .eq("id", id)
    .eq("employer_id", employerId)
    .eq("status", "draft")
    .select("id");
  if (error) return fail("deleteDraftPost", error);
  if (!data || data.length === 0) return { ok: false, code: "not_found", message: "draft not found" };
  return { ok: true, value: null };
}

/** The employers columns employer users may update (grant update in 20261027000400_rls.sql). */
export interface ListingWrite {
  summary: string;
  description: string | null;
  website: string | null;
  careers_url: string | null;
  industry_id: string | null;
  size: "1-49" | "50-249" | "250-999" | "1000+" | null;
  hq_city: string | null;
  cities: string[];
  logo_url?: string | null;
}

export async function updateListing(employerId: string, patch: ListingWrite): Promise<WriteResult<null>> {
  const db = await cookieDb();
  const { data, error } = await db.from("employers").update(patch).eq("id", employerId).select("id");
  if (error) return fail("updateListing", error);
  if (!data || data.length === 0) return { ok: false, code: "denied", message: "no row updated" };
  return { ok: true, value: null };
}

/**
 * Makes the employer's career types exactly `careerTypeIds`: removes the dropped rows first, then
 * adds the new ones, so the max-10 trigger counts the final set. Kept rows keep their notes.
 */
export async function replaceHiringFor(employerId: string, careerTypeIds: readonly string[]): Promise<WriteResult<null>> {
  const db = await cookieDb();
  const current = await db.from("employer_career_types").select("id, career_type_id").eq("employer_id", employerId);
  if (current.error) return fail("replaceHiringFor", current.error);
  const want = new Set(careerTypeIds);
  const have = new Set(current.data.map((r) => r.career_type_id));
  const removeIds = current.data.filter((r) => !want.has(r.career_type_id)).map((r) => r.id);
  const add = careerTypeIds.filter((id) => !have.has(id));
  if (removeIds.length > 0) {
    const del = await db.from("employer_career_types").delete().in("id", removeIds);
    if (del.error) return fail("replaceHiringFor", del.error);
  }
  if (add.length > 0) {
    const ins = await db.from("employer_career_types").insert(add.map((career_type_id) => ({ employer_id: employerId, career_type_id })));
    if (ins.error) return fail("replaceHiringFor", ins.error);
  }
  return { ok: true, value: null };
}

export const LOGO_BUCKET = "employer-logos";

/**
 * Uploads a logo that the calling Server Action has already checked (checkLogo) to
 * employer-logos/<employer id>/ and returns its public URL. A new file name each time, so cached
 * copies of the old logo never show.
 *
 * Employer users cannot write to the bucket themselves (20261028000500_logo_uploads.sql), so a file
 * that skipped checkLogo never lands there. The write uses the service role, and only after the
 * database, asked as the signed-in user, confirms they may edit this listing (can_edit_listing:
 * an accepted employer user, no claim waiting for review). Call only from the listing Server
 * Actions, after their own caller check.
 */
export async function uploadLogo(
  employerId: string,
  bytes: Uint8Array,
  file: { contentType: "image/png" | "image/svg+xml"; extension: "png" | "svg" },
  deps: { userDb?: Db; serviceDb?: Db } = {},
): Promise<WriteResult<{ url: string }>> {
  if (!isUuid(employerId)) return { ok: false, code: "denied", message: "not an employer id" };
  const user = deps.userDb ?? (await cookieDb());
  const allowed = await user.rpc("can_edit_listing", { p_employer_id: employerId });
  if (allowed.error) return fail("uploadLogo", allowed.error);
  if (allowed.data !== true) return { ok: false, code: "denied", message: "the signed-in user cannot edit this listing" };

  const service = deps.serviceDb ?? adminDb();
  const path = `${employerId}/logo-${Date.now()}.${file.extension}`;
  const { error } = await service.storage
    .from(LOGO_BUCKET)
    .upload(path, bytes, { contentType: file.contentType, upsert: false, cacheControl: "31536000" });
  if (error) {
    console.error(`[lib/data/dashboard] uploadLogo: ${error.message}`);
    return { ok: false, code: "failed", message: error.message };
  }
  const { data } = service.storage.from(LOGO_BUCKET).getPublicUrl(path);
  return { ok: true, value: { url: data.publicUrl } };
}

// ---------------------------------------------------------------------------------------------
// Service role: invitations (owner-checked Server Action) and acceptance (route handler)
// ---------------------------------------------------------------------------------------------

function adminDb(): Db {
  return createSupabaseAdminClient() as unknown as Db;
}

/** What the Team invite needs from Supabase Auth: the user's id and a hashed token for our own link. */
export type UserLinkResult =
  | { kind: "ok"; userId: string; tokenHash: string; linkType: "invite" | "magiclink"; isNewUser: boolean }
  | { kind: "error"; message: string };

function accountExists(error: { code?: string; status?: number; message: string }): boolean {
  return error.code === "email_exists" || error.status === 422 || /already (?:been )?registered/i.test(error.message);
}

/**
 * The real dependencies of app/dashboard/_lib/invite.ts. Call only from the Team Server Action,
 * after getEmployerContext has confirmed the caller is the employer's owner.
 */
export function inviteDeps() {
  const admin = adminDb();
  return {
    /**
     * generateLink type "invite" creates the user; for an existing account a "magiclink" link is
     * made instead. Nothing is sent by Supabase: the action emails authCallbackUrl with the token.
     */
    async createUserLink(email: string): Promise<UserLinkResult> {
      const invited = await admin.auth.admin.generateLink({ type: "invite", email });
      if (!invited.error && invited.data.user) {
        return { kind: "ok", userId: invited.data.user.id, tokenHash: invited.data.properties.hashed_token, linkType: "invite", isNewUser: true };
      }
      if (invited.error && !accountExists(invited.error)) {
        console.error(`[lib/data/dashboard] generateLink invite: ${invited.error.message}`);
        return { kind: "error", message: invited.error.message };
      }
      const magic = await admin.auth.admin.generateLink({ type: "magiclink", email });
      if (magic.error || !magic.data.user) {
        console.error(`[lib/data/dashboard] generateLink magiclink: ${magic.error?.message ?? "no user returned"}`);
        return { kind: "error", message: magic.error?.message ?? "no user returned" };
      }
      return { kind: "ok", userId: magic.data.user.id, tokenHash: magic.data.properties.hashed_token, linkType: "magiclink", isNewUser: false };
    },
    async getMember(employerId: string, userId: string): Promise<{ role: "owner" | "editor"; acceptedAt: string | null } | null> {
      const { data, error } = await admin
        .from("employer_users")
        .select("role, accepted_at")
        .eq("employer_id", employerId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw dbError("inviteDeps.getMember", error);
      return data ? { role: data.role, acceptedAt: data.accepted_at } : null;
    },
    async addEditor(employerId: string, userId: string, invitedAt: string): Promise<{ ok: true } | { ok: false; message: string }> {
      const { error } = await admin
        .from("employer_users")
        .insert({ employer_id: employerId, user_id: userId, role: "editor", invited_at: invitedAt, accepted_at: null });
      if (error) {
        console.error(`[lib/data/dashboard] addEditor: ${error.message}`);
        return { ok: false, message: error.message };
      }
      return { ok: true };
    },
    sendEmail,
  };
}

/**
 * Marks the signed-in user's pending invitation to this employer as accepted. Only that user's own
 * editor row changes (user_id is the verified session user): an unaccepted owner row is a purchase
 * held for admin review and is never accepted here. Returns false when there was nothing pending
 * and the user is not already on the team.
 */
export async function acceptInvite(employerId: string, userId: string, now: Date = new Date()): Promise<boolean> {
  if (!isUuid(employerId) || !isUuid(userId)) return false;
  const admin = adminDb();
  const { data, error } = await admin
    .from("employer_users")
    .update({ accepted_at: now.toISOString() })
    .eq("employer_id", employerId)
    .eq("user_id", userId)
    .eq("role", "editor")
    .is("accepted_at", null)
    .select("id");
  if (error) throw dbError("acceptInvite", error);
  if (data.length > 0) return true;
  const existing = await admin
    .from("employer_users")
    .select("id")
    .eq("employer_id", employerId)
    .eq("user_id", userId)
    .not("accepted_at", "is", null)
    .maybeSingle();
  if (existing.error) throw dbError("acceptInvite", existing.error);
  return Boolean(existing.data);
}
