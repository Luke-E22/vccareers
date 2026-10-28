import "server-only";

import { hasSupabase } from "@/lib/env";
import { toIndustry } from "./mappers";
import { seedIndustries, seedIndustry } from "./seed-queries";
import { getSeedStore } from "./seed-store";
import { dbError, publicDb } from "./supabase";
import type { Industry } from "./types";

const COLUMNS = "id, slug, name, description, icon, sort_order";

/** Every industry, in sort_order. */
export async function getIndustries(): Promise<Industry[]> {
  if (!hasSupabase) return seedIndustries(getSeedStore());
  const { data, error } = await publicDb().from("industries").select(COLUMNS).order("sort_order").order("name");
  if (error) throw dbError("getIndustries", error);
  return data.map(toIndustry);
}

export async function getIndustry(slug: string): Promise<Industry | null> {
  if (!hasSupabase) return seedIndustry(getSeedStore(), slug);
  const { data, error } = await publicDb().from("industries").select(COLUMNS).eq("slug", slug).maybeSingle();
  if (error) throw dbError("getIndustry", error);
  return data ? toIndustry(data) : null;
}

/** id -> slug and id -> name for every industry (Supabase rows carry industry_id). */
export async function industryLookup(): Promise<Map<string, Industry>> {
  return new Map((await getIndustries()).map((i) => [i.id, i]));
}
