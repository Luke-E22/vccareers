/**
 * Runs a seed plan (scripts/lib/plan.ts) through a SeedExecutor, idempotently:
 *
 * - industries, institutions, career types: upsert by slug; rows that already match are left
 *   alone, so a second run writes nothing.
 * - pathway steps: upsert on (career_type_id, position), then delete steps past the new count.
 * - employers (the sweep importer): insert new slugs; refresh existing rows only while they are
 *   basic and unclaimed. A member, lapsed or hidden employer (or a claimed one) is never touched:
 *   not its status, claimed_at or any profile field. Outreach fields are filled only where blank,
 *   so admin edits win.
 * - employer_career_types: insert missing links and update notes, only for employers the sweep
 *   still owns (new or basic at the start of the run); never more than 10 per employer.
 * - member profiles (member-profiles.json): fill description, careers_url and logo_url where
 *   blank; never overwrite what a member wrote.
 * - memberships and featured placements: insert when the employer has none. After that they
 *   belong to Stripe webhooks and admin, so the seed never changes them.
 */
import { MAX_CAREER_TYPES_PER_EMPLOYER } from "@/lib/data/seed-schema";
import type { DbRow, InFilter, Row, SeedExecutor, SeedTable, SqlValue } from "./executor";
import type { PlanEmployer, PlanEmployerCareerType, SeedPlan } from "./plan";

export interface StepReport {
  step: string;
  inserted: number;
  updated: number;
  unchanged: number;
  /** Rows the seed is not allowed to change (protected employers, existing memberships...). */
  skipped: number;
  deleted: number;
  notes: string[];
}

export interface SeedReport {
  steps: StepReport[];
}

function step(name: string): StepReport {
  return { step: name, inserted: 0, updated: 0, unchanged: 0, skipped: 0, deleted: 0, notes: [] };
}

// ---------------------------------------------------------------------------------------------
// Comparing plan values with database values
// ---------------------------------------------------------------------------------------------

/** True when a plan value equals what the database returned (PGlite and PostgREST type dates and numerics differently). */
export function sameValue(planValue: SqlValue | undefined, dbValue: unknown): boolean {
  if (planValue === null || planValue === undefined) return dbValue === null || dbValue === undefined;
  if (dbValue === null || dbValue === undefined) return false;
  if (typeof planValue === "number") {
    const n = typeof dbValue === "number" ? dbValue : typeof dbValue === "string" ? Number(dbValue) : NaN;
    return n === planValue;
  }
  if (typeof planValue === "string") {
    if (dbValue instanceof Date) {
      return /^\d{4}-\d{2}-\d{2}$/.test(planValue)
        ? dbValue.toISOString().slice(0, 10) === planValue
        : dbValue.getTime() === Date.parse(planValue);
    }
    return dbValue === planValue;
  }
  if (typeof planValue === "boolean") return dbValue === planValue;
  if (Array.isArray(planValue)) {
    return Array.isArray(dbValue) && dbValue.length === planValue.length && planValue.every((v, i) => sameValue(v, dbValue[i]));
  }
  if (typeof dbValue !== "object" || Array.isArray(dbValue)) return false;
  const a = planValue as Record<string, SqlValue>;
  const b = dbValue as Record<string, unknown>;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => sameValue(a[k], b[k]));
}

function rowMatches(row: Row, current: DbRow, columns: readonly string[]): boolean {
  return columns.every((c) => sameValue(row[c], current[c]));
}

// ---------------------------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------------------------

/** Upserts rows on `key`, writing only rows that are new or differ from the database. */
async function syncRows(
  ex: SeedExecutor,
  table: SeedTable,
  rows: readonly Row[],
  key: readonly string[],
  filter: InFilter,
  report: StepReport,
): Promise<void> {
  const first = rows[0];
  if (!first) return;
  const columns = Object.keys(first);
  const existing = await ex.select(table, ["id", ...columns], filter);
  const keyOf = (r: Readonly<Record<string, unknown>>) => key.map((k) => String(r[k])).join("\u0000");
  const byKey = new Map(existing.map((r) => [keyOf(r), r]));
  const changed: Row[] = [];
  for (const row of rows) {
    const current = byKey.get(keyOf(row));
    if (!current) {
      report.inserted++;
      changed.push(row);
    } else if (rowMatches(row, current, columns)) {
      report.unchanged++;
    } else {
      report.updated++;
      changed.push(row);
    }
  }
  if (changed.length > 0) await ex.upsert(table, changed, key);
}

/** slug -> id for the given slugs. */
async function idsBySlug(ex: SeedExecutor, table: SeedTable, slugs: Iterable<string>): Promise<Map<string, string>> {
  const unique = [...new Set(slugs)];
  const rows = await ex.select(table, ["id", "slug"], { column: "slug", in: unique });
  return new Map(rows.map((r) => [String(r.slug), String(r.id)]));
}

function need(ids: Map<string, string>, slug: string, what: string): string {
  const id = ids.get(slug);
  if (!id) throw new Error(`${what} "${slug}" is not in the database. Run npm run seed (industries and career types come first).`);
  return id;
}

const isBlank = (v: unknown) => v === null || v === undefined || v === "";

// ---------------------------------------------------------------------------------------------
// Employers (the sweep importer)
// ---------------------------------------------------------------------------------------------

/** Columns the sweep owns while an employer is basic and unclaimed. region is derived by trigger. */
const EMPLOYER_SWEEP_COLUMNS = [
  "slug",
  "name",
  "website",
  "careers_url",
  "industry_id",
  "sector",
  "size",
  "hq_city",
  "cities",
  "summary",
  "email_domain",
  "source",
  "source_url",
  "published",
  "status",
] as const;

const OUTREACH_COLUMNS = ["priority", "contact_name", "contact_title", "contact_email", "contact_phone", "outreach_notes"] as const;

export interface EmployerImport {
  report: StepReport;
  /** slug -> id for every employer in the plan. */
  ids: Map<string, string>;
  /** Employers that were member, lapsed, hidden or claimed before this run: the seed left them alone. */
  protectedSlugs: Set<string>;
}

function employerRow(e: PlanEmployer, industryIds: Map<string, string>): Row {
  return {
    slug: e.slug,
    name: e.name,
    website: e.website,
    careers_url: e.careers_url,
    industry_id: e.industry_slug ? need(industryIds, e.industry_slug, "industry") : null,
    sector: e.sector,
    size: e.size,
    hq_city: e.hq_city,
    cities: e.cities,
    summary: e.summary,
    email_domain: e.email_domain,
    source: e.source,
    source_url: e.source_url,
    published: e.published,
    status: e.status,
  };
}

/** Upserts sweep employers by slug without ever downgrading a member, lapsed, hidden or claimed employer. */
export async function importEmployers(
  employers: readonly PlanEmployer[],
  ex: SeedExecutor,
  industryIds?: Map<string, string>,
): Promise<EmployerImport> {
  const report = step("employers");
  const industries =
    industryIds ?? (await idsBySlug(ex, "industries", employers.map((e) => e.industry_slug).filter((s): s is string => Boolean(s))));
  const slugs = employers.map((e) => e.slug);
  const existing = await ex.select("employers", ["id", "claimed_at", ...EMPLOYER_SWEEP_COLUMNS, ...OUTREACH_COLUMNS], {
    column: "slug",
    in: slugs,
  });
  const bySlug = new Map(existing.map((r) => [String(r.slug), r]));
  const protectedSlugs = new Set<string>();
  const inserts: Row[] = [];
  const refreshes: Row[] = [];
  const fills: { id: string; values: Row }[] = [];

  for (const e of employers) {
    const row = employerRow(e, industries);
    const current = bySlug.get(e.slug);
    if (!current) {
      inserts.push({ ...row, ...e.outreach });
      report.inserted++;
      continue;
    }
    if (current.status !== "basic" || !isBlank(current.claimed_at)) {
      protectedSlugs.add(e.slug);
      report.skipped++;
      continue;
    }
    if (rowMatches(row, current, EMPLOYER_SWEEP_COLUMNS)) report.unchanged++;
    else {
      refreshes.push(row);
      report.updated++;
    }
    const fill: Record<string, SqlValue> = {};
    for (const c of OUTREACH_COLUMNS) {
      if (isBlank(current[c]) && !isBlank(e.outreach[c])) fill[c] = e.outreach[c];
    }
    if (Object.keys(fill).length > 0) fills.push({ id: String(current.id), values: fill });
  }

  if (inserts.length > 0) await ex.insert("employers", inserts);
  if (refreshes.length > 0) {
    // A Stripe webhook (or an admin) can make a listing a member or claim it between the read above
    // and this write, and the upsert sets status back to basic. Read those rows again right before
    // writing and leave alone any that are no longer the sweep's. This narrows the window to one
    // round trip; it does not close it (that would need a row lock in one transaction).
    const again = await ex.select("employers", ["id", "slug", "status", "claimed_at"], {
      column: "slug",
      in: refreshes.map((r) => String(r.slug)),
    });
    const changed = new Map(
      again.filter((r) => r.status !== "basic" || !isBlank(r.claimed_at)).map((r) => [String(r.slug), String(r.id)]),
    );
    if (changed.size > 0) {
      for (let i = refreshes.length - 1; i >= 0; i--) {
        if (!changed.has(String(refreshes[i]!.slug))) continue;
        refreshes.splice(i, 1);
        report.updated--;
        report.skipped++;
      }
      const changedIds = new Set(changed.values());
      for (let i = fills.length - 1; i >= 0; i--) if (changedIds.has(fills[i]!.id)) fills.splice(i, 1);
      for (const slug of changed.keys()) protectedSlugs.add(slug);
    }
    if (refreshes.length > 0) await ex.upsert("employers", refreshes, ["slug"]);
  }
  for (const f of fills) await ex.update("employers", f.id, f.values);
  if (fills.length > 0) report.notes.push(`filled blank outreach fields on ${fills.length} employer(s)`);
  if (protectedSlugs.size > 0) {
    report.notes.push(`left alone (member, lapsed, hidden or claimed): ${[...protectedSlugs].sort().join(", ")}`);
  }
  return { report, ids: await idsBySlug(ex, "employers", slugs), protectedSlugs };
}

/** Inserts missing employer_career_types and updates notes for employers the sweep still owns. */
export async function importEmployerCareerTypes(
  links: readonly PlanEmployerCareerType[],
  ex: SeedExecutor,
  employers: Pick<EmployerImport, "ids" | "protectedSlugs">,
  careerTypeIds?: Map<string, string>,
  /** Featured employers (featured.json) may exceed the SPEC 7 cap: admin-curated, SPEC 9.3. */
  capExempt: ReadonlySet<string> = new Set(),
): Promise<StepReport> {
  const report = step("employer_career_types");
  const owned = links.filter((l) => {
    if (employers.protectedSlugs.has(l.employer_slug)) {
      report.skipped++;
      return false;
    }
    return true;
  });
  if (report.skipped > 0) report.notes.push(`${report.skipped} link(s) of protected employers left to the employer and admin`);
  if (owned.length === 0) return report;

  const careerTypes = careerTypeIds ?? (await idsBySlug(ex, "career_types", owned.map((l) => l.career_type_slug)));
  const employerIds = [...new Set(owned.map((l) => need(employers.ids, l.employer_slug, "employer")))];
  const existing = await ex.select("employer_career_types", ["id", "employer_id", "career_type_id", "note", "source_url"], {
    column: "employer_id",
    in: employerIds,
  });
  const key = (employerId: string, careerTypeId: string) => `${employerId}\u0000${careerTypeId}`;
  const byKey = new Map(existing.map((r) => [key(String(r.employer_id), String(r.career_type_id)), r]));
  const countByEmployer = new Map<string, number>();
  for (const r of existing) countByEmployer.set(String(r.employer_id), (countByEmployer.get(String(r.employer_id)) ?? 0) + 1);

  const inserts: Row[] = [];
  for (const l of owned) {
    const employerId = need(employers.ids, l.employer_slug, "employer");
    const careerTypeId = need(careerTypes, l.career_type_slug, "career type");
    const current = byKey.get(key(employerId, careerTypeId));
    if (current) {
      // Update, never upsert: the max-10 trigger runs before insert even when the row exists.
      if (sameValue(l.note, current.note) && sameValue(l.source_url, current.source_url)) report.unchanged++;
      else {
        await ex.update("employer_career_types", String(current.id), { note: l.note, source_url: l.source_url });
        report.updated++;
      }
      continue;
    }
    const count = countByEmployer.get(employerId) ?? 0;
    if (count >= MAX_CAREER_TYPES_PER_EMPLOYER && !capExempt.has(l.employer_slug)) {
      report.skipped++;
      report.notes.push(`${l.employer_slug} already lists ${MAX_CAREER_TYPES_PER_EMPLOYER} career types; ${l.career_type_slug} not added`);
      continue;
    }
    countByEmployer.set(employerId, count + 1);
    inserts.push({ employer_id: employerId, career_type_id: careerTypeId, note: l.note, source_url: l.source_url });
    report.inserted++;
  }
  if (inserts.length > 0) await ex.insert("employer_career_types", inserts);
  return report;
}

// ---------------------------------------------------------------------------------------------
// The whole seed
// ---------------------------------------------------------------------------------------------

export async function runSeed(plan: SeedPlan, ex: SeedExecutor): Promise<SeedReport> {
  const steps: StepReport[] = [];

  // industries
  const industries = step("industries");
  await syncRows(ex, "industries", plan.industries.map((i) => ({ ...i })), ["slug"], { column: "slug", in: plan.industries.map((i) => i.slug) }, industries);
  steps.push(industries);
  const industryIds = await idsBySlug(ex, "industries", [
    ...plan.industries.map((i) => i.slug),
    ...plan.careerTypes.map((c) => c.industry_slug),
    ...plan.employers.map((e) => e.industry_slug).filter((s): s is string => Boolean(s)),
  ]);

  // institutions
  const institutions = step("institutions");
  await syncRows(ex, "institutions", plan.institutions.map((i) => ({ ...i })), ["slug"], { column: "slug", in: plan.institutions.map((i) => i.slug) }, institutions);
  steps.push(institutions);
  const institutionIds = await idsBySlug(ex, "institutions", [
    ...plan.institutions.map((i) => i.slug),
    ...plan.pathwaySteps.flatMap((p) => p.steps.map((s) => s.institution_slug).filter((s): s is string => Boolean(s))),
  ]);

  // career_types
  const careerTypes = step("career_types");
  const ctRows: Row[] = plan.careerTypes.map(({ industry_slug, ...ct }) => ({
    ...ct,
    industry_id: need(industryIds, industry_slug, "industry"),
  }));
  await syncRows(ex, "career_types", ctRows, ["slug"], { column: "slug", in: plan.careerTypes.map((c) => c.slug) }, careerTypes);
  steps.push(careerTypes);
  const careerTypeIds = await idsBySlug(ex, "career_types", [
    ...plan.careerTypes.map((c) => c.slug),
    ...plan.employerCareerTypes.map((l) => l.career_type_slug),
  ]);

  // pathway_steps
  const pathway = step("pathway_steps");
  const stepRows: Row[] = plan.pathwaySteps.flatMap((p) => {
    const careerTypeId = need(careerTypeIds, p.career_type_slug, "career type");
    return p.steps.map(({ institution_slug, ...s }) => ({
      career_type_id: careerTypeId,
      ...s,
      institution_id: institution_slug ? need(institutionIds, institution_slug, "institution") : null,
    }));
  });
  const ctIds = plan.pathwaySteps.map((p) => need(careerTypeIds, p.career_type_slug, "career type"));
  await syncRows(ex, "pathway_steps", stepRows, ["career_type_id", "position"], { column: "career_type_id", in: ctIds }, pathway);
  const allSteps = await ex.select("pathway_steps", ["career_type_id", "position"], { column: "career_type_id", in: ctIds });
  for (const p of plan.pathwaySteps) {
    const careerTypeId = need(careerTypeIds, p.career_type_slug, "career type");
    const stale = allSteps.some((s) => String(s.career_type_id) === careerTypeId && Number(s.position) > p.steps.length);
    if (stale) {
      pathway.deleted += await ex.delete("pathway_steps", {
        eq: { career_type_id: careerTypeId },
        gt: { column: "position", value: p.steps.length },
      });
    }
  }
  steps.push(pathway);

  // employers and employer_career_types (the sweep importer)
  const employers = await importEmployers(plan.employers, ex, industryIds);
  steps.push(employers.report);
  steps.push(
    await importEmployerCareerTypes(
      plan.employerCareerTypes,
      ex,
      employers,
      careerTypeIds,
      new Set(plan.featured.map((f) => f.employer_slug)),
    ),
  );

  // member profiles: fill blanks only
  const profiles = step("member_profiles");
  if (plan.memberProfiles.length > 0) {
    const current = await ex.select("employers", ["id", "slug", "description", "careers_url", "logo_url"], {
      column: "slug",
      in: plan.memberProfiles.map((p) => p.employer_slug),
    });
    const bySlug = new Map(current.map((r) => [String(r.slug), r]));
    for (const p of plan.memberProfiles) {
      const row = bySlug.get(p.employer_slug);
      if (!row) continue;
      const fill: Record<string, SqlValue> = {};
      for (const c of ["description", "careers_url", "logo_url"] as const) {
        if (isBlank(row[c]) && !isBlank(p[c])) fill[c] = p[c];
      }
      if (Object.keys(fill).length > 0) {
        await ex.update("employers", String(row.id), fill);
        profiles.updated++;
      } else profiles.unchanged++;
    }
  }
  steps.push(profiles);

  // memberships and featured placements: insert when missing
  for (const [name, table, rows] of [
    ["memberships", "memberships", plan.memberships.map((m) => ({ employer_slug: m.employer_slug, values: { tier: m.tier, status: m.status } as Row }))],
    [
      "featured_placements",
      "featured_placements",
      plan.featured.map((f) => ({ employer_slug: f.employer_slug, values: { status: f.status, weight: f.weight, notes: f.notes } as Row })),
    ],
  ] as const) {
    const report = step(name);
    if (rows.length > 0) {
      const ids = rows.map((r) => need(employers.ids, r.employer_slug, "employer"));
      const existing = new Set((await ex.select(table, ["employer_id"], { column: "employer_id", in: ids })).map((r) => String(r.employer_id)));
      const inserts: Row[] = [];
      for (const r of rows) {
        const employerId = need(employers.ids, r.employer_slug, "employer");
        if (existing.has(employerId)) report.skipped++;
        else {
          inserts.push({ employer_id: employerId, ...r.values });
          report.inserted++;
        }
      }
      if (inserts.length > 0) await ex.insert(table, inserts);
      if (report.skipped > 0) report.notes.push(`${report.skipped} kept as they are (Stripe webhooks and admin own them after the first seed)`);
    }
    steps.push(report);
  }

  return { steps };
}

/** Runs only the sweep: employers and employer_career_types (scripts/import-sweep.ts). */
export async function runSweepImport(
  plan: Pick<SeedPlan, "employers" | "employerCareerTypes"> & Partial<Pick<SeedPlan, "featured">>,
  ex: SeedExecutor,
): Promise<SeedReport> {
  const employers = await importEmployers(plan.employers, ex);
  const exempt = new Set((plan.featured ?? []).map((f) => f.employer_slug));
  const links = await importEmployerCareerTypes(plan.employerCareerTypes, ex, employers, undefined, exempt);
  return { steps: [employers.report, links] };
}

export function formatReport(report: SeedReport): string {
  return report.steps
    .map((s) => {
      const parts = [`${s.inserted} inserted`, `${s.updated} updated`, `${s.unchanged} unchanged`];
      if (s.skipped) parts.push(`${s.skipped} skipped`);
      if (s.deleted) parts.push(`${s.deleted} deleted`);
      const notes = s.notes.map((n) => `\n    ${n}`).join("");
      return `  ${s.step.padEnd(22)} ${parts.join(", ")}${notes}`;
    })
    .join("\n");
}
