import "server-only";

import { hasSupabase } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { EmployerStatus, MembershipStatus, NewsStatus } from "./database.types";
import { getIndustry, industryLookup } from "./industries";
import { toNewsPost } from "./mappers";
import { emptyPage, paged, pageWindow, startOfCountyDay } from "./shared";
import { getSeedStore } from "./seed-store";
import type { SeedStore } from "./seed-model";
import { dbError, publicDb, serviceDbOrNull, type Db } from "./supabase";
import type { NewsPost, NewsQuery, NewsType, Paged } from "./types";

/**
 * News posts (SPEC 10.3).
 *
 * Public reads use the cookieless anon client. RLS shows only published posts whose published_at
 * has passed, from a published, non-hidden employer with a membership that is active, trialing or
 * inside grace_until, so lapsed members' posts drop out on their own. Seed mode (no Supabase) runs
 * the same rules in TypeScript (isPubliclyVisible) over the seed posts; the seed files have none,
 * so the feed is empty there.
 *
 * The feed adds one rule of its own: events hide after their date (an event stays listed through
 * the Ventura County day it starts on).
 */
const NEWS_COLUMNS =
  "id, slug, type, title, excerpt, body, link_url, link_label, event_starts_at, event_location, published_at, employers_public!inner(slug, name, logo_url, industry_id)";

/** Feed page size (SPEC 10.3: 24 per page). */
export const NEWS_PER_PAGE = 24;

/** "Load more" stops after this many pages (480 posts) so one URL never asks for an unbounded range. */
export const NEWS_MAX_PAGES = 20;

/** Excerpts are under 160 characters (SPEC 7, news_posts.excerpt check). */
export const EXCERPT_MAX_LENGTH = 159;

/** A post is hidden for admin review when its reported_count reaches this (SPEC 10.3). */
export const REPORT_HIDE_THRESHOLD = 3;

// ---------------------------------------------------------------------------------------------
// Pure text helpers (the composer and the feed)
// ---------------------------------------------------------------------------------------------

/**
 * Markdown to one line of plain text: link and image text kept, URLs, markers, HTML and code
 * fences dropped, whitespace collapsed. Covers the composer's limited markdown (paragraphs, lists,
 * links, bold, italic) and degrades safely on anything else.
 */
export function markdownToPlainText(markdown: string): string {
  let s = (markdown ?? "").replace(/\r\n?/g, "\n");
  // Backslash escapes become placeholders first, so an escaped marker is never read as markup.
  s = s.replace(/\\([\\`*_{}[\]()#+\-.!>~|<])/g, (_m, c: string) => `\u0000${c.charCodeAt(0)}\u0000`);
  s = s.replace(/^[ \t]*(?:```|~~~).*$/gm, " ");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(?:mailto:)?((?:https?:\/\/)?[^>\s@]+@[^>\s]+|https?:\/\/[^>\s]+)>/gi, "$1");
  s = s.replace(/<\/?[a-z][^>]*>/gi, " ");
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1");
  s = s.replace(/^[ \t]*\[[^\]]+\]:[ \t]*\S+.*$/gm, " ");
  s = s.replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, " ");
  s = s.replace(/^[ \t]*#{1,6}[ \t]+/gm, "");
  s = s.replace(/^[ \t]*(?:>[ \t]?)+/gm, "");
  s = s.replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/gm, "");
  s = s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2");
  s = s.replace(/\*(?=\S)([^*\n]*?\S)\*/g, "$1");
  s = s.replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, "$1$2");
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1");
  s = s.replace(/`+([^`]*)`+/g, "$1");
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, code: string) => String.fromCharCode(Number(code)));
  return s.replace(/\s+/g, " ").trim();
}

/**
 * The excerpt the composer stores when the employer leaves it blank (SPEC 10.3): the body as plain
 * text, under 160 characters. A longer body is cut at a word boundary and ends with an ellipsis;
 * nothing else is added, because the words are the employer's. Lengths count code points, as
 * Postgres char_length does.
 */
export function excerptFromBody(markdown: string, max: number = EXCERPT_MAX_LENGTH): string {
  const text = markdownToPlainText(markdown);
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const room = Math.max(1, max - 1); // one code point for the ellipsis
  const head = chars.slice(0, room + 1).join("");
  const lastSpace = head.lastIndexOf(" ");
  const cut = lastSpace >= room * 0.6 ? head.slice(0, lastSpace) : chars.slice(0, room).join("");
  return `${cut.replace(/[\s.,;:!?'"(-]+$/u, "")}…`;
}

const COUNTY_TIME_ZONE = "America/Los_Angeles";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The Ventura County calendar day of a date, as YYYY-MM-DD. Date-only strings are taken as written. */
export function countyDateKey(date: Date | string): string {
  if (typeof date === "string" && DATE_ONLY.test(date.trim())) return date.trim();
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date: ${String(date)}`);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: COUNTY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const SLUG_TITLE_MAX = 60;

/**
 * A post slug from its title and publish date: lowercase kebab of the title (accents folded, at
 * most 60 characters, cut at a word) plus the county day, e.g. `now-hiring-cnc-operators-2026-10-28`.
 * Always satisfies public.is_slug. Slugs are unique across all employers; on a collision the
 * caller retries with withSlugSuffix.
 */
export function postSlug(title: string, date: Date | string = new Date()): string {
  const words = (title ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  let head = words;
  if (head.length > SLUG_TITLE_MAX) {
    const cut = head.slice(0, SLUG_TITLE_MAX + 1);
    const lastHyphen = cut.lastIndexOf("-");
    head = (lastHyphen > 0 ? cut.slice(0, lastHyphen) : head.slice(0, SLUG_TITLE_MAX)).replace(/-+$/g, "");
  }
  return `${head || "post"}-${countyDateKey(date)}`;
}

/** `slug-2`, `slug-3`... for a slug that is already taken (n >= 2). */
export function withSlugSuffix(slug: string, n: number): string {
  return n < 2 ? slug : `${slug}-${Math.floor(n)}`;
}

/** The label a post's link Button shows: the employer's label, or one by post type. */
export function postLinkLabel(post: { type: NewsType; link_label: string | null }): string {
  const own = post.link_label?.trim();
  if (own) return own;
  return post.type === "opening" ? "Apply" : post.type === "event" ? "Register" : "Read more";
}

/** The NewsCard link line: Apply or Register when the post links out for that, else Read more. */
export function cardLinkLabel(post: { type: NewsType; link_url: string | null }): "Read more" | "Apply" | "Register" {
  if (!post.link_url) return "Read more";
  return post.type === "opening" ? "Apply" : post.type === "event" ? "Register" : "Read more";
}

/** The excerpt to show: the stored one, or one made from the body for older rows without it. */
export function postExcerpt(post: { excerpt: string | null; body: string }): string {
  return post.excerpt?.trim() || excerptFromBody(post.body);
}

/** What a NewsCard needs (components/ui/NewsCard), built from a post. */
export interface NewsCardData {
  id: string;
  slug: string;
  href: string;
  employer: { name: string; logoUrl: string | null };
  date: string;
  title: string;
  excerpt: string;
  type: NewsType;
  linkLabel: "Read more" | "Apply" | "Register";
}

export function toNewsCardData(post: NewsPost): NewsCardData {
  return {
    id: post.id,
    slug: post.slug,
    href: `/news/${post.slug}`,
    employer: { name: post.employer.name, logoUrl: post.employer.logo_url },
    date: post.published_at,
    title: post.title,
    excerpt: postExcerpt(post),
    type: post.type,
    linkLabel: cardLinkLabel(post),
  };
}

/** The post's link, when it is an http(s) URL; anything else is not rendered. */
export function safePostLink(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Feed rules (pure; mirror RLS for seed mode)
// ---------------------------------------------------------------------------------------------

export interface FeedMembership {
  status: MembershipStatus;
  grace_until: string | null;
}

/** A post with what the visibility rules need: its status, its employer and the employer's memberships. */
export interface FeedCandidate {
  post: Omit<NewsPost, "published_at" | "employer"> & { status: NewsStatus; published_at: string | null };
  /** claimPending: a claim waiting for admin review (employers.claim_pending); absent means none. */
  employer: NewsPost["employer"] & { published: boolean; status: EmployerStatus; claimPending?: boolean };
  memberships: FeedMembership[];
}

export interface FeedFilters {
  type?: NewsType;
  /** Industry slug. */
  industry?: string;
  /** Employer slug. */
  employer?: string;
  /** Leave this post out (the "More from" list on a post page). */
  excludeSlug?: string;
}

/**
 * public.employer_has_active_membership: a membership that is active or trialing, or one that has
 * not lapsed and is still inside grace_until.
 */
export function membershipShowsPosts(memberships: readonly FeedMembership[], now: Date = new Date()): boolean {
  return memberships.some(
    (m) =>
      m.status === "active" ||
      m.status === "trialing" ||
      (m.status !== "lapsed" && m.grace_until !== null && now.getTime() <= new Date(m.grace_until).getTime()),
  );
}

/** The news_posts_select_public policy, in TypeScript. */
export function isPubliclyVisible(c: FeedCandidate, now: Date = new Date()): boolean {
  return (
    c.post.status === "published" &&
    c.post.published_at !== null &&
    new Date(c.post.published_at).getTime() <= now.getTime() &&
    c.employer.published &&
    c.employer.status !== "hidden" &&
    // employer_has_active_membership() also refuses a claim waiting for admin review
    // (20261028000100_billing_claims.sql): an unverified claimant's posts stay off the site.
    !c.employer.claimPending &&
    membershipShowsPosts(c.memberships, now)
  );
}

/** An event whose start date is before today in Ventura County. Events hide from the feed after their date. */
export function eventHasPassed(post: { type: NewsType; event_starts_at: string | null }, now: Date = new Date()): boolean {
  if (post.type !== "event" || !post.event_starts_at) return false;
  return new Date(post.event_starts_at).getTime() < new Date(startOfCountyDay(now)).getTime();
}

/** Newest first; ties by id so pages never overlap. */
export function compareNewest(a: { published_at: string; id: string }, b: { published_at: string; id: string }): number {
  return new Date(b.published_at).getTime() - new Date(a.published_at).getTime() || a.id.localeCompare(b.id);
}

/**
 * The feed in seed mode, and the reference for what Supabase returns: publicly visible posts,
 * events not yet passed, the filters applied, newest first.
 */
export function selectFeed(candidates: readonly FeedCandidate[], filters: FeedFilters = {}, now: Date = new Date()): NewsPost[] {
  return candidates
    .filter((c) => isPubliclyVisible(c, now))
    .filter((c) => !eventHasPassed(c.post, now))
    .filter((c) => !filters.type || c.post.type === filters.type)
    .filter((c) => !filters.industry || c.employer.industry === filters.industry)
    .filter((c) => !filters.employer || c.employer.slug === filters.employer)
    .filter((c) => !filters.excludeSlug || c.post.slug !== filters.excludeSlug)
    .map((c) => toFeedPost(c))
    .sort(compareNewest);
}

function toFeedPost(c: FeedCandidate): NewsPost {
  const { status: _status, ...post } = c.post;
  return {
    ...post,
    published_at: post.published_at ?? "",
    employer: { slug: c.employer.slug, name: c.employer.name, logo_url: c.employer.logo_url, industry: c.employer.industry },
  };
}

/**
 * Seed posts. The seed files in data/ have no news posts (posts are written by members in the
 * dashboard), so this is empty; the feed, post pages and "More from" lists all show their empty
 * states in seed mode. The employer and membership fields would come from the seed store.
 */
export function seedFeedCandidates(_store: SeedStore): FeedCandidate[] {
  return [];
}

function seedCandidates(): FeedCandidate[] {
  return seedFeedCandidates(getSeedStore());
}

// ---------------------------------------------------------------------------------------------
// Public reads
// ---------------------------------------------------------------------------------------------

type NewsRowWithEmployer = Parameters<typeof toNewsPost>[0] & {
  employers_public: { slug: string; name: string; logo_url: string | null; industry_id: string | null };
};

async function toPosts(rows: readonly NewsRowWithEmployer[]): Promise<NewsPost[]> {
  if (rows.length === 0) return [];
  const industries = await industryLookup();
  return rows
    .map((row) => {
      const e = row.employers_public;
      return toNewsPost(row, e, e.industry_id ? (industries.get(e.industry_id)?.slug ?? null) : null);
    })
    .filter((p): p is NewsPost => p !== null);
}

/** Events that start before today in the county drop out (PostgREST filter). */
function eventsNotPassedFilter(now: Date = new Date()): string {
  return `type.neq.event,event_starts_at.is.null,event_starts_at.gte."${startOfCountyDay(now)}"`;
}

interface RangeQuery extends FeedFilters {
  from: number;
  to: number;
}

/** One range of the feed from Supabase, newest first, with the total. */
async function fetchFeedRange(q: RangeQuery, where: string): Promise<{ items: NewsPost[]; total: number }> {
  let industryId: string | null = null;
  if (q.industry) {
    const industry = await getIndustry(q.industry);
    if (!industry) return { items: [], total: 0 };
    industryId = industry.id;
  }

  let query = publicDb()
    .from("news_posts")
    .select(NEWS_COLUMNS, { count: "exact" })
    .eq("status", "published")
    .lte("published_at", new Date().toISOString())
    .or(eventsNotPassedFilter());
  if (q.type) query = query.eq("type", q.type);
  if (q.employer) query = query.eq("employers_public.slug", q.employer);
  if (q.excludeSlug) query = query.neq("slug", q.excludeSlug);
  if (industryId) query = query.eq("employers_public.industry_id", industryId);

  const { data, error, count } = await query
    .order("published_at", { ascending: false })
    .order("id", { ascending: true })
    .range(q.from, q.to);
  if (error) {
    // PGRST103: the range starts past the last row.
    if (error.code === "PGRST103") return { items: [], total: count ?? 0 };
    throw dbError(where, error);
  }
  const items = await toPosts(data as NewsRowWithEmployer[]);
  return { items, total: count ?? items.length };
}

/** The feed: newest first, 24 per page; events hide after their date. */
export async function getNewsPosts(q: NewsQuery = {}): Promise<Paged<NewsPost>> {
  const w = pageWindow(q.page, q.perPage);
  const filters: FeedFilters = { type: q.type, industry: q.industry, employer: q.employer };
  if (!hasSupabase) {
    const all = selectFeed(seedCandidates(), filters);
    return paged(all.slice(w.from, w.to + 1), all.length, w);
  }
  const { items, total } = await fetchFeedRange({ ...filters, from: w.from, to: w.to }, "getNewsPosts");
  return total === 0 ? emptyPage(w) : paged(items, total, w);
}

export interface NewsFeedQuery {
  type?: NewsType;
  /** Industry slug. */
  industry?: string;
  /** How many pages of 24 to show ("Load more" adds one). Clamped to 1..NEWS_MAX_PAGES. */
  pages?: number;
}

export interface NewsFeed {
  /** The first pages * 24 posts, newest first. */
  items: NewsPost[];
  /** Every post that matches the filters. */
  total: number;
  pages: number;
  perPage: number;
  /** More posts exist and another page may be loaded. */
  hasMore: boolean;
}

export function clampFeedPages(pages: number | undefined): number {
  if (pages === undefined || !Number.isFinite(pages)) return 1;
  return Math.min(NEWS_MAX_PAGES, Math.max(1, Math.floor(pages)));
}

/**
 * The /news feed with "Load more": the first `pages` pages in one list, so a "Load more" link
 * (`?page=2`) works without JavaScript and keeps every earlier post on screen.
 */
export async function getNewsFeed(q: NewsFeedQuery = {}): Promise<NewsFeed> {
  const pages = clampFeedPages(q.pages);
  const limit = pages * NEWS_PER_PAGE;
  const filters: FeedFilters = { type: q.type, industry: q.industry };
  let items: NewsPost[];
  let total: number;
  if (!hasSupabase) {
    const all = selectFeed(seedCandidates(), filters);
    items = all.slice(0, limit);
    total = all.length;
  } else {
    ({ items, total } = await fetchFeedRange({ ...filters, from: 0, to: limit - 1 }, "getNewsFeed"));
  }
  return { items, total, pages, perPage: NEWS_PER_PAGE, hasMore: total > items.length && pages < NEWS_MAX_PAGES };
}

/** One visible post by slug, or null. Past events are still returned (their page says so). */
export async function getNewsPost(slug: string): Promise<NewsPost | null> {
  if (!hasSupabase) {
    const now = new Date();
    const hit = seedCandidates().find((c) => c.post.slug === slug && isPubliclyVisible(c, now));
    return hit ? toFeedPost(hit) : null;
  }
  const { data, error } = await publicDb()
    .from("news_posts")
    .select(NEWS_COLUMNS)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw dbError("getNewsPost", error);
  if (!data) return null;
  const [post] = await toPosts([data as NewsRowWithEmployer]);
  return post ?? null;
}

/** The employer's other visible posts, newest first, for "More from {employer}" on a post page. */
export async function getMorePostsFromEmployer(employerSlug: string, excludeSlug: string, limit = 3): Promise<NewsPost[]> {
  const n = Math.max(0, Math.min(24, Math.floor(limit)));
  if (n === 0) return [];
  const filters: FeedFilters = { employer: employerSlug, excludeSlug };
  if (!hasSupabase) return selectFeed(seedCandidates(), filters).slice(0, n);
  const { items } = await fetchFeedRange({ ...filters, from: 0, to: n - 1 }, "getMorePostsFromEmployer");
  return items;
}

// ---------------------------------------------------------------------------------------------
// Dashboard reads (cookie-bound client: RLS news_posts_select_own)
// ---------------------------------------------------------------------------------------------

/** A post as its employer sees it in the dashboard: every status, with the quota and moderation fields. */
export interface EmployerPost {
  id: string;
  slug: string;
  type: NewsType;
  title: string;
  excerpt: string | null;
  body: string;
  link_url: string | null;
  link_label: string | null;
  event_starts_at: string | null;
  event_location: string | null;
  status: NewsStatus;
  published_at: string | null;
  period_key: string | null;
  reported_count: number;
  created_at: string;
  updated_at: string;
}

const EMPLOYER_POST_COLUMNS =
  "id, slug, type, title, excerpt, body, link_url, link_label, event_starts_at, event_location, status, published_at, period_key, reported_count, created_at, updated_at";

async function employerDb(db?: Db): Promise<Db> {
  return db ?? ((await createSupabaseServerClient()) as unknown as Db);
}

/**
 * Every post of one employer (drafts, published, hidden), newest first, read as the signed-in user
 * so RLS limits it to their own employer. Empty without Supabase (demo mode: seed has no posts).
 * `db` is for tests.
 */
export async function getEmployerPosts(employerId: string, db?: Db): Promise<EmployerPost[]> {
  if (!hasSupabase && !db) return [];
  const client = await employerDb(db);
  const { data, error } = await client
    .from("news_posts")
    .select(EMPLOYER_POST_COLUMNS)
    .eq("employer_id", employerId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });
  if (error) throw dbError("getEmployerPosts", error);
  return (data ?? []) as EmployerPost[];
}

/** One of the employer's posts by id (the edit composer), or null. */
export async function getEmployerPost(employerId: string, postId: string, db?: Db): Promise<EmployerPost | null> {
  if (!hasSupabase && !db) return null;
  const client = await employerDb(db);
  const { data, error } = await client
    .from("news_posts")
    .select(EMPLOYER_POST_COLUMNS)
    .eq("employer_id", employerId)
    .eq("id", postId)
    .maybeSingle();
  if (error) throw dbError("getEmployerPost", error);
  return (data as EmployerPost | null) ?? null;
}

// ---------------------------------------------------------------------------------------------
// Reader reports (SPEC 10.3 moderation)
// ---------------------------------------------------------------------------------------------

export interface ReportablePost {
  id: string;
  slug: string;
  title: string;
  status: NewsStatus;
  published_at: string | null;
  reported_count: number;
  employer: { slug: string; name: string };
}

/**
 * Storage for applyReport. write() is a compare-and-set: it writes only while reported_count still
 * equals `expected`, so two readers reporting at once cannot lose a count.
 */
export interface ReportStore {
  read(postId: string): Promise<ReportablePost | null>;
  write(postId: string, expected: number, next: { reported_count: number; status: NewsStatus }): Promise<boolean>;
}

export type ReportOutcome =
  | { ok: true; post: ReportablePost; reportedCount: number; hidden: boolean; newlyHidden: boolean }
  | { ok: false; reason: "not_found" | "conflict" | "unavailable" };

/** The state after one more report: the count goes up, and at the threshold the post is hidden. */
export function nextReportState(
  reportedCount: number,
  threshold: number = REPORT_HIDE_THRESHOLD,
): { reported_count: number; status: NewsStatus } {
  const count = Math.max(0, Math.floor(reportedCount)) + 1;
  return { reported_count: count, status: count >= threshold ? "hidden" : "published" };
}

/**
 * Counts one reader report on a published post. The report that reaches the threshold hides the
 * post (pending admin review); `newlyHidden` is true for that one report only, so the admin is
 * notified once. Drafts, hidden posts and posts not yet published cannot be reported.
 * An admin who restores a post after review should reset reported_count to 0.
 */
export async function applyReport(
  store: ReportStore,
  postId: string,
  { threshold = REPORT_HIDE_THRESHOLD, now = new Date(), attempts = 5 }: { threshold?: number; now?: Date; attempts?: number } = {},
): Promise<ReportOutcome> {
  for (let i = 0; i < attempts; i++) {
    const post = await store.read(postId);
    if (
      !post ||
      post.status !== "published" ||
      !post.published_at ||
      new Date(post.published_at).getTime() > now.getTime()
    ) {
      return { ok: false, reason: "not_found" };
    }
    const next = nextReportState(post.reported_count, threshold);
    if (await store.write(postId, post.reported_count, next)) {
      const hidden = next.status === "hidden";
      return { ok: true, post, reportedCount: next.reported_count, hidden, newlyHidden: hidden };
    }
  }
  return { ok: false, reason: "conflict" };
}

/** ReportStore over supabase-js with the service role (news_posts_guard lets it set status and reported_count). */
export function serviceReportStore(db: Db): ReportStore {
  return {
    async read(postId) {
      const { data, error } = await db
        .from("news_posts")
        .select("id, slug, title, status, published_at, reported_count, employers!inner(slug, name)")
        .eq("id", postId)
        .maybeSingle();
      if (error) throw dbError("recordNewsReport read", error);
      if (!data) return null;
      const e = (data as unknown as { employers: { slug: string; name: string } }).employers;
      return {
        id: data.id,
        slug: data.slug,
        title: data.title,
        status: data.status,
        published_at: data.published_at,
        reported_count: data.reported_count,
        employer: { slug: e.slug, name: e.name },
      };
    },
    async write(postId, expected, next) {
      const { data, error } = await db
        .from("news_posts")
        .update(next)
        .eq("id", postId)
        .eq("reported_count", expected)
        .select("id");
      if (error) throw dbError("recordNewsReport write", error);
      return (data ?? []).length === 1;
    },
  };
}

/**
 * Records a reader report with the service role. Call only from the report Server Action, after its
 * honeypot and rate limit checks. Returns `unavailable` without a service role key (seed mode).
 */
export async function recordNewsReport(postId: string): Promise<ReportOutcome> {
  const db = serviceDbOrNull();
  if (!db) return { ok: false, reason: "unavailable" };
  return applyReport(serviceReportStore(db), postId);
}
