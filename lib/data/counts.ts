import "server-only";

import { hasSupabase } from "@/lib/env";
import { seedSiteCounts } from "./seed-queries";
import { getSeedStore } from "./seed-store";
import { dbError, publicDb } from "./supabase";
import type { SiteCounts } from "./types";

/** Live counts for stat tiles (home, /join): listed employers and published career types. */
export async function getSiteCounts(): Promise<SiteCounts> {
  if (!hasSupabase) return seedSiteCounts(getSeedStore());
  const db = publicDb();
  const [employers, careers] = await Promise.all([
    db.from("employers_public").select("id", { count: "exact", head: true }),
    db.from("career_types").select("id", { count: "exact", head: true }).eq("published", true),
  ]);
  if (employers.error) throw dbError("getSiteCounts", employers.error);
  if (careers.error) throw dbError("getSiteCounts", careers.error);
  return { employersListed: employers.count ?? 0, careerTypes: careers.count ?? 0 };
}
