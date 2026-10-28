import "server-only";

import { hasSupabase } from "@/lib/env";
import { toCareerType, toStep } from "./mappers";
import { seedCareerType, seedCareerTypes, seedCareerTypesBySlugs } from "./seed-queries";
import { getSeedStore } from "./seed-store";
import { dbError, publicDb } from "./supabase";
import type { CareerType, CareerTypeDetail } from "./types";

/** Every column the domain CareerType needs, plus the industry slug. */
const CAREER_COLUMNS = `
  id, slug, title, summary, description, day_in_life, skills, onet_codes, riasec, riasec_source,
  education_level, training_years_min, training_years_max, paid_training, setting, schedule,
  median_pay_annual, entry_pay_annual, pay_source, pay_as_of, openings_annual, openings_source,
  openings_as_of, in_demand, in_demand_basis, related_slugs, published,
  industries(slug)`;

/** Published career types, by title (the quiz's output vocabulary). */
export async function getCareerTypes(): Promise<CareerType[]> {
  if (!hasSupabase) return seedCareerTypes(getSeedStore());
  const { data, error } = await publicDb()
    .from("career_types")
    .select(CAREER_COLUMNS)
    .eq("published", true)
    .order("title");
  if (error) throw dbError("getCareerTypes", error);
  return data.map((row) => toCareerType(row, row.industries?.slug ?? null)).filter((ct): ct is CareerType => ct !== null);
}

/** A published career type with its pathway steps in order, each with its institution. */
export async function getCareerType(slug: string): Promise<CareerTypeDetail | null> {
  if (!hasSupabase) return seedCareerType(getSeedStore(), slug);
  const { data, error } = await publicDb()
    .from("career_types")
    .select(
      `${CAREER_COLUMNS},
      pathway_steps(position, title, body, duration_text, cost_text, url, source_url,
        institutions(id, slug, name, type, city, url, source_url))`,
    )
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (error) throw dbError("getCareerType", error);
  if (!data) return null;
  const ct = toCareerType(data, data.industries?.slug ?? null);
  if (!ct) return null;
  const steps = [...data.pathway_steps]
    .sort((a, b) => a.position - b.position)
    .map((s) => toStep(s, s.institutions));
  return { ...ct, pathway_steps: steps };
}

/** Published career types in the order of `slugs` (quiz results); unknown slugs are skipped. */
export async function getCareerTypesBySlugs(slugs: readonly string[]): Promise<CareerType[]> {
  if (!hasSupabase) return seedCareerTypesBySlugs(getSeedStore(), slugs);
  if (slugs.length === 0) return [];
  const { data, error } = await publicDb()
    .from("career_types")
    .select(CAREER_COLUMNS)
    .eq("published", true)
    .in("slug", [...slugs]);
  if (error) throw dbError("getCareerTypesBySlugs", error);
  const bySlug = new Map(
    data
      .map((row) => toCareerType(row, row.industries?.slug ?? null))
      .filter((ct): ct is CareerType => ct !== null)
      .map((ct) => [ct.slug, ct]),
  );
  return slugs.map((s) => bySlug.get(s)).filter((ct): ct is CareerType => Boolean(ct));
}
