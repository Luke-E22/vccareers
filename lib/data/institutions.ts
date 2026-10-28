import "server-only";

import { hasSupabase } from "@/lib/env";
import { toInstitution } from "./mappers";
import { seedInstitutions } from "./seed-queries";
import { getSeedStore } from "./seed-store";
import { dbError, publicDb } from "./supabase";
import type { Institution } from "./types";

/** Every institution (colleges, apprenticeships, training providers), by name. */
export async function getInstitutions(): Promise<Institution[]> {
  if (!hasSupabase) return seedInstitutions(getSeedStore());
  const { data, error } = await publicDb()
    .from("institutions")
    .select("id, slug, name, type, city, url, source_url")
    .order("name");
  if (error) throw dbError("getInstitutions", error);
  return data.map(toInstitution);
}
