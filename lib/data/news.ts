import "server-only";

import { hasSupabase } from "@/lib/env";
import { getIndustry, industryLookup } from "./industries";
import { toNewsPost } from "./mappers";
import { emptyPage, paged, pageWindow, startOfCountyDay } from "./shared";
import { dbError, publicDb } from "./supabase";
import type { NewsPost, NewsQuery, Paged } from "./types";

/**
 * News posts (SPEC 10.3). RLS shows only published posts of employers with an active membership
 * (or one inside grace_until), so lapsed members' posts drop out on their own. Seed data has no
 * posts: in seed mode the feed is empty.
 */
const NEWS_COLUMNS =
  "id, slug, type, title, excerpt, body, link_url, link_label, event_starts_at, event_location, published_at, employers_public!inner(slug, name, logo_url, industry_id)";

/** The feed: newest first, 24 per page; events hide after their date. */
export async function getNewsPosts(q: NewsQuery = {}): Promise<Paged<NewsPost>> {
  const w = pageWindow(q.page, q.perPage);
  if (!hasSupabase) return emptyPage(w);

  let industryId: string | null = null;
  if (q.industry) {
    const industry = await getIndustry(q.industry);
    if (!industry) return emptyPage(w);
    industryId = industry.id;
  }

  let query = publicDb()
    .from("news_posts")
    .select(NEWS_COLUMNS, { count: "exact" })
    .eq("status", "published")
    .or(`type.neq.event,event_starts_at.is.null,event_starts_at.gte."${startOfCountyDay()}"`);
  if (q.type) query = query.eq("type", q.type);
  if (q.employer) query = query.eq("employers_public.slug", q.employer);
  if (industryId) query = query.eq("employers_public.industry_id", industryId);

  const { data, error, count } = await query.order("published_at", { ascending: false }).range(w.from, w.to);
  if (error) {
    if (error.code === "PGRST103") return emptyPage(w);
    throw dbError("getNewsPosts", error);
  }
  const industries = await industryLookup();
  const items = data
    .map((row) => {
      const e = row.employers_public;
      return toNewsPost(row, e, e.industry_id ? (industries.get(e.industry_id)?.slug ?? null) : null);
    })
    .filter((p): p is NewsPost => p !== null);
  return paged(items, count ?? items.length, w);
}

/** One visible post by slug, or null. */
export async function getNewsPost(slug: string): Promise<NewsPost | null> {
  if (!hasSupabase) return null;
  const { data, error } = await publicDb()
    .from("news_posts")
    .select(NEWS_COLUMNS)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw dbError("getNewsPost", error);
  if (!data) return null;
  const e = data.employers_public;
  const industries = await industryLookup();
  return toNewsPost(data, e, e.industry_id ? (industries.get(e.industry_id)?.slug ?? null) : null);
}
