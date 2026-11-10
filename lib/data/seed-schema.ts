/**
 * zod schemas for every file in data/ (the data contract in data/README.md) and the rules the
 * seed must hold before anything reaches a page or the database:
 *
 * - slugs are lowercase kebab and unique; a career type file is named after its slug;
 * - summaries are under 160 characters; enums take only the database values;
 * - a number is null or carries a source and an as-of date (CLAUDE.md): pay needs pay_source and
 *   pay_as_of, openings need openings_source and openings_as_of, riasec needs riasec_source;
 * - a published career type has riasec, a summary and 3 or more pathway steps (SPEC Phase 2);
 * - every referenced industry, institution, career type and employer slug exists.
 *
 * Schemas that check references take a context of the slugs that exist. Errors exclude the item
 * they are in (lib/data/seed-load.ts); warnings are reported and never exclude anything.
 * This module is pure (no fs) so scripts, tests and the seed store share it.
 */
import { z } from "zod";
import { Constants } from "./database.types";
import {
  emailDomainFromWebsite,
  isCountyPlace,
  missingForPublish,
  parseCities,
  regionsFor,
  slugify,
  withScheme,
  type PublishRequirement,
} from "./sweep";
import type { Region, Riasec } from "./types";

const ENUMS = Constants.public.Enums;

// ---------------------------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------------------------

export type IssueLevel = "error" | "warning";

export interface SeedIssue {
  level: IssueLevel;
  /** Path relative to data/, e.g. "career-types/electrician.json". */
  file: string;
  /** Where in the file: "pathway_steps[2].title", "line 14", "[0].employer_slug". */
  path: string;
  message: string;
}

export function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else out += out ? `.${String(part)}` : String(part);
  }
  return out;
}

function joinPath(base: string, rest: string): string {
  if (!base) return rest;
  if (!rest) return base;
  return rest.startsWith("[") ? `${base}${rest}` : `${base}.${rest}`;
}

export function issuesFromZod(error: z.ZodError, file: string, basePath = ""): SeedIssue[] {
  return error.issues.map((issue) => ({
    level: "error" as const,
    file,
    path: joinPath(basePath, formatPath(issue.path)),
    message: issue.message,
  }));
}

export function formatIssue(issue: SeedIssue): string {
  const where = issue.path ? `${issue.file} ${issue.path}` : issue.file;
  return `${issue.level === "error" ? "ERROR" : "warning"} ${where}: ${issue.message}`;
}

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** "Under 160 characters" (SPEC 7): the database checks char_length(summary) < 160. */
export const SUMMARY_MAX_LENGTH = 159;
export const MIN_PUBLISHED_STEPS = 3;
/** SPEC 7: at most 10 career types per employer (enforced by a trigger in the database). */
export const MAX_CAREER_TYPES_PER_EMPLOYER = 10;

export const slugSchema = z.string().regex(SLUG_PATTERN, "must be a lowercase kebab-case slug");
const text = z.string().trim().min(1, "must not be empty");
export const httpUrlSchema = z.url({ protocol: /^https?$/, message: "must be an http(s) URL" });
export const isoDateSchema = z.iso.date({ message: "must be an ISO date (YYYY-MM-DD)" });
export const summarySchema = z
  .string()
  .trim()
  .min(1, "must not be empty")
  .max(SUMMARY_MAX_LENGTH, "must be under 160 characters");

/** A nullable field that may also be left out of the JSON. */
function nullish<T extends z.ZodType>(schema: T) {
  return schema.nullish().transform((v) => v ?? null);
}

function enumOf<const T extends readonly [string, ...string[]]>(values: T) {
  return z.enum(values);
}

export const riasecSchema = z.strictObject({
  r: z.number().min(0).max(7),
  i: z.number().min(0).max(7),
  a: z.number().min(0).max(7),
  s: z.number().min(0).max(7),
  e: z.number().min(0).max(7),
  c: z.number().min(0).max(7),
}) satisfies z.ZodType<Riasec>;

/** One entry of a file's `sources` list. */
export const sourceRefSchema = z.object({
  field: text,
  label: text,
  url: httpUrlSchema,
  accessed: isoDateSchema,
});

function confirmList() {
  return z.array(z.string().trim().min(1)).default([]);
}

/** Keys of `raw` the schema does not know: almost always a typo, so they are reported. */
export function unknownKeys(raw: unknown, known: readonly string[]): string[] {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return [];
  return Object.keys(raw).filter((k) => !known.includes(k));
}

// ---------------------------------------------------------------------------------------------
// industries.json
// ---------------------------------------------------------------------------------------------

export const industrySchema = z.object({
  slug: slugSchema,
  name: text,
  description: nullish(text),
  icon: nullish(text),
  sort_order: z.number().int(),
});
export type IndustrySeed = z.output<typeof industrySchema>;

// ---------------------------------------------------------------------------------------------
// institutions.json (and career type files' new_institutions)
// ---------------------------------------------------------------------------------------------

export const institutionSchema = z.object({
  slug: slugSchema,
  name: text,
  type: enumOf(ENUMS.institution_type),
  city: nullish(text),
  url: nullish(httpUrlSchema),
  /** Where the name and type were verified. Required: program and school names are never typed from memory. */
  source_url: httpUrlSchema,
});
export type InstitutionSeed = z.output<typeof institutionSchema>;

// ---------------------------------------------------------------------------------------------
// career-types.plan.json
// ---------------------------------------------------------------------------------------------

export const planEntrySchema = z.object({
  slug: slugSchema,
  title: text,
  industry: slugSchema,
  soc_hint: z.array(z.string()).default([]),
  curri: z.boolean().default(false),
  /** Built but kept off the site until its employers land: its file stays `published: false`. */
  hold: z.boolean().default(false),
});
export const careerTypesPlanSchema = z.object({
  note: z.string().optional(),
  career_types: z.array(planEntrySchema),
});
export type PlanEntry = z.output<typeof planEntrySchema>;

// ---------------------------------------------------------------------------------------------
// career-types/<slug>.json
// ---------------------------------------------------------------------------------------------

export const pathwayStepSchema = z
  .object({
    position: z.number().int().min(1),
    title: text,
    body: nullish(text),
    duration_text: nullish(text),
    cost_text: nullish(text),
    institution: nullish(slugSchema),
    url: nullish(httpUrlSchema),
    source_url: nullish(httpUrlSchema),
  })
  .superRefine((step, ctx) => {
    if ((step.duration_text || step.cost_text) && !step.url && !step.source_url) {
      ctx.addIssue({
        code: "custom",
        path: ["source_url"],
        message: "duration_text and cost_text must be sourced: give url or source_url",
      });
    }
  });
export type PathwayStepSeed = z.output<typeof pathwayStepSchema>;

const careerTypeShape = {
  slug: slugSchema,
  title: text,
  industry: slugSchema,
  summary: summarySchema,
  description: nullish(text),
  day_in_life: z.array(text).default([]),
  skills: z.array(text).default([]),
  onet_codes: z.array(z.string().regex(/^\d{2}-\d{4}\.\d{2}$/, "must be an O*NET-SOC code like 29-1141.00")).default([]),
  riasec: nullish(riasecSchema),
  riasec_source: nullish(text),
  education_level: enumOf(ENUMS.education_level),
  training_years_min: nullish(z.number().min(0).max(99)),
  training_years_max: nullish(z.number().min(0).max(99)),
  paid_training: z.boolean(),
  setting: enumOf(ENUMS.career_setting),
  schedule: enumOf(ENUMS.career_schedule),
  median_pay_annual: nullish(z.number().int().positive()),
  entry_pay_annual: nullish(z.number().int().positive()),
  pay_source: nullish(text),
  pay_as_of: nullish(isoDateSchema),
  openings_annual: nullish(z.number().int().min(0)),
  openings_source: nullish(text),
  openings_as_of: nullish(isoDateSchema),
  in_demand: z.boolean(),
  in_demand_basis: nullish(text),
  related_slugs: z.array(slugSchema).default([]),
  published: z.boolean(),
  pathway_steps: z.array(pathwayStepSchema).default([]),
  new_institutions: z.array(institutionSchema).default([]),
  sources: z.array(sourceRefSchema).default([]),
  confirm: confirmList(),
};
export const CAREER_TYPE_KEYS = Object.keys(careerTypeShape);

export interface CareerTypeContext {
  industries: ReadonlySet<string>;
  /** institutions.json plus every file's new_institutions. */
  institutions: ReadonlySet<string>;
  /** Slugs a related_slugs entry may name: the plan plus every career type file. */
  careerTypes: ReadonlySet<string>;
}

export function careerTypeFileSchema(refs: CareerTypeContext) {
  return z.object(careerTypeShape).superRefine((ct, ctx) => {
    const add = (path: PropertyKey[], message: string) => ctx.addIssue({ code: "custom", path, message });

    // A number carries a source and an as-of date or is null.
    if (ct.median_pay_annual !== null || ct.entry_pay_annual !== null) {
      if (!ct.pay_source) add(["pay_source"], "pay figures need pay_source");
      if (!ct.pay_as_of) add(["pay_as_of"], "pay figures need pay_as_of");
    }
    if (ct.openings_annual !== null) {
      if (!ct.openings_source) add(["openings_source"], "openings_annual needs openings_source");
      if (!ct.openings_as_of) add(["openings_as_of"], "openings_annual needs openings_as_of");
    }
    if (ct.riasec !== null && !ct.riasec_source) add(["riasec_source"], "riasec needs riasec_source");
    if (ct.in_demand && !ct.in_demand_basis) add(["in_demand_basis"], "in_demand needs in_demand_basis (the numbers behind it)");
    if (
      ct.training_years_min !== null &&
      ct.training_years_max !== null &&
      ct.training_years_min > ct.training_years_max
    ) {
      add(["training_years_min"], "training_years_min is more than training_years_max");
    }

    // Published career types are what the quiz scores (SPEC 8.3, Phase 2 seed tests).
    if (ct.published) {
      if (ct.riasec === null) add(["riasec"], "a published career type needs riasec");
      if (ct.pathway_steps.length < MIN_PUBLISHED_STEPS) {
        add(["pathway_steps"], `a published career type needs ${MIN_PUBLISHED_STEPS} or more pathway steps`);
      }
    }

    // Steps are numbered 1..n with no gaps or repeats (unique (career_type_id, position)).
    const positions = ct.pathway_steps.map((s) => s.position).sort((a, b) => a - b);
    if (positions.some((p, i) => p !== i + 1)) {
      add(["pathway_steps"], `positions must be 1 to ${positions.length} with no gaps or repeats (got ${positions.join(", ")})`);
    }

    // References.
    if (!refs.industries.has(ct.industry)) add(["industry"], `unknown industry "${ct.industry}"`);
    ct.pathway_steps.forEach((step, i) => {
      if (step.institution && !refs.institutions.has(step.institution)) {
        add(["pathway_steps", i, "institution"], `unknown institution "${step.institution}" (add it to institutions.json or new_institutions)`);
      }
    });
    ct.related_slugs.forEach((slug, i) => {
      if (slug === ct.slug) add(["related_slugs", i], "a career type cannot be related to itself");
      else if (!refs.careerTypes.has(slug)) add(["related_slugs", i], `unknown career type "${slug}"`);
    });
  });
}
export type CareerTypeSeed = z.output<ReturnType<typeof careerTypeFileSchema>>;

/** Checks that are stricter than data/README.md states, or that need the plan. Never exclude. */
export function careerTypeWarnings(raw: unknown, ct: CareerTypeSeed, plan: readonly PlanEntry[]): Omit<SeedIssue, "file">[] {
  const out: Omit<SeedIssue, "file">[] = [];
  const warn = (path: string, message: string) => out.push({ level: "warning", path, message });
  for (const key of unknownKeys(raw, CAREER_TYPE_KEYS)) warn(key, "unknown key (typo?)");
  const planned = plan.find((p) => p.slug === ct.slug);
  if (plan.length > 0 && !planned) warn("slug", "not in career-types.plan.json");
  if (planned && planned.industry !== ct.industry) warn("industry", `plan says "${planned.industry}"`);
  if (ct.published) {
    if (ct.day_in_life.length < 3 || ct.day_in_life.length > 5) warn("day_in_life", "data/README.md asks for 3 to 5 lines");
    if (ct.skills.length < 3 || ct.skills.length > 6) warn("skills", "data/README.md asks for 3 to 6 skills");
    if (!ct.description) warn("description", "a published career type should have a description");
  }
  if (ct.median_pay_annual !== null && ct.entry_pay_annual !== null && ct.entry_pay_annual > ct.median_pay_annual) {
    warn("entry_pay_annual", "entry pay (25th percentile) is above the median");
  }
  for (const field of ["training_years_min", "training_years_max"] as const) {
    if (ct[field] !== null && !ct.sources.some((s) => s.field.startsWith("training_years"))) {
      warn(field, "no sources entry for training_years");
    }
  }
  ct.confirm.forEach((c, i) => {
    if (!c.startsWith("[CONFIRM:")) warn(`confirm[${i}]`, 'should read "[CONFIRM: question]"');
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// employers-sweep.csv
// ---------------------------------------------------------------------------------------------

/** A CSV cell: trimmed, blank becomes null. */
function cell<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => {
    if (v === undefined || v === null) return null;
    if (typeof v !== "string") return v;
    const t = v.trim();
    return t === "" ? null : t;
  }, schema.nullable());
}

function urlCell() {
  return z.preprocess((v) => {
    if (typeof v !== "string" || v.trim() === "") return null;
    return withScheme(v);
  }, httpUrlSchema.nullable());
}

/** A sweep row ready for public.employers (outreach fields included; they never reach pages). */
export interface SweepEmployer {
  slug: string;
  name: string;
  website: string | null;
  careers_url: string | null;
  /** Industry slug. */
  industry: string | null;
  sector: (typeof ENUMS.employer_sector)[number] | null;
  size: (typeof ENUMS.size_band)[number] | null;
  hq_city: string | null;
  cities: string[];
  region: Region[];
  summary: string | null;
  email_domain: string | null;
  source: string;
  source_url: string;
  published: boolean;
  /** Why the row is not published (SPEC 11). */
  missing: PublishRequirement[];
  priority: number | null;
  contact_name: string | null;
  contact_title: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  outreach_notes: string | null;
}

export interface SweepContext {
  industries: ReadonlySet<string>;
}

export function sweepRowSchema(refs: SweepContext) {
  return z
    .object({
      slug: cell(slugSchema),
      name: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), text),
      website: urlCell(),
      careers_url: urlCell(),
      industry: cell(slugSchema),
      sector: cell(enumOf(ENUMS.employer_sector)),
      size: cell(enumOf(ENUMS.size_band)),
      hq_city: cell(text),
      cities: z.preprocess((v) => parseCities(typeof v === "string" ? v : ""), z.array(z.string())),
      summary: cell(summarySchema),
      source: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), text),
      source_url: urlCell().refine((v) => v !== null, "source_url is required on every row"),
      priority: z.preprocess((v) => {
        if (typeof v !== "string" || v.trim() === "") return null;
        return Number(v.trim());
      }, z.number().int().min(1).max(3).nullable()),
      contact_name: cell(text),
      contact_title: cell(text),
      contact_email: cell(z.email({ message: "must be an email address" })),
      contact_phone: cell(text),
      outreach_notes: cell(text),
    })
    .superRefine((row, ctx) => {
      if (row.industry && !refs.industries.has(row.industry)) {
        ctx.addIssue({ code: "custom", path: ["industry"], message: `unknown industry "${row.industry}"` });
      }
      if (!row.slug && !slugify(row.name)) {
        ctx.addIssue({ code: "custom", path: ["slug"], message: "no slug, and none can be made from the name" });
      }
    })
    .transform((row): SweepEmployer => {
      const missing = missingForPublish(row);
      return {
        slug: row.slug ?? slugify(row.name),
        name: row.name,
        website: row.website,
        careers_url: row.careers_url,
        industry: row.industry,
        sector: row.sector,
        size: row.size,
        hq_city: row.hq_city,
        cities: row.cities,
        region: regionsFor(row.cities),
        summary: row.summary,
        email_domain: emailDomainFromWebsite(row.website),
        source: row.source,
        source_url: row.source_url ?? "",
        published: missing.length === 0,
        missing,
        priority: row.priority,
        contact_name: row.contact_name,
        contact_title: row.contact_title,
        contact_email: row.contact_email,
        contact_phone: row.contact_phone,
        outreach_notes: row.outreach_notes,
      };
    });
}

export function sweepRowWarnings(row: SweepEmployer): Omit<SeedIssue, "file">[] {
  const out: Omit<SeedIssue, "file">[] = [];
  for (const city of row.cities) {
    if (!isCountyPlace(city)) {
      out.push({ level: "warning", path: "cities", message: `"${city}" is not a Ventura County place in lib/geo.ts (no region)` });
    }
  }
  if (!row.industry) out.push({ level: "warning", path: "industry", message: "no industry" });
  if (!row.summary) out.push({ level: "warning", path: "summary", message: "no summary" });
  return out;
}

// ---------------------------------------------------------------------------------------------
// employer-career-types.csv
// ---------------------------------------------------------------------------------------------

export interface LinkContext {
  /** Sweep slugs; null when employers-sweep.csv does not exist yet (employer refs not checked). */
  employers: ReadonlySet<string> | null;
  /** Career type files that passed validation. */
  careerTypes: ReadonlySet<string>;
}

export function employerCareerTypeRowSchema(refs: LinkContext) {
  return z
    .object({
      employer_slug: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), slugSchema),
      career_type_slug: z.preprocess((v) => (typeof v === "string" ? v.trim() : v), slugSchema),
      note: cell(text),
      source_url: urlCell(),
    })
    .superRefine((row, ctx) => {
      if (refs.employers && !refs.employers.has(row.employer_slug)) {
        ctx.addIssue({ code: "custom", path: ["employer_slug"], message: `unknown employer "${row.employer_slug}" (not in employers-sweep.csv)` });
      }
      if (!refs.careerTypes.has(row.career_type_slug)) {
        ctx.addIssue({ code: "custom", path: ["career_type_slug"], message: `unknown career type "${row.career_type_slug}"` });
      }
    });
}
export type EmployerCareerTypeSeed = z.output<ReturnType<typeof employerCareerTypeRowSchema>>;

// ---------------------------------------------------------------------------------------------
// members.json, featured.json, member-profiles.json
// ---------------------------------------------------------------------------------------------

export interface EmployerRefContext {
  /** Sweep slugs; null when employers-sweep.csv does not exist yet. */
  employers: ReadonlySet<string> | null;
}

function employerRef(refs: EmployerRefContext) {
  return slugSchema.refine(
    (slug) => !refs.employers || refs.employers.has(slug),
    { message: "unknown employer (not in employers-sweep.csv)" },
  );
}

export function memberSchema(refs: EmployerRefContext) {
  return z.object({
    employer_slug: employerRef(refs),
    tier: enumOf(ENUMS.membership_tier),
    status: enumOf(ENUMS.membership_status),
    confirm: confirmList(),
  });
}
export type MemberSeed = z.output<ReturnType<typeof memberSchema>>;

export function featuredSchema(refs: EmployerRefContext) {
  return z.object({
    employer_slug: employerRef(refs),
    status: enumOf(ENUMS.featured_status),
    weight: z.number().int().min(1).default(1),
    notes: nullish(text),
    confirm: confirmList(),
  });
}
export type FeaturedSeed = z.output<ReturnType<typeof featuredSchema>>;

const profileSourceSchema = z.union([
  httpUrlSchema,
  z.object({
    field: z.string().optional(),
    label: z.string().optional(),
    url: httpUrlSchema,
    accessed: isoDateSchema.optional(),
  }),
]);

export interface ProfileContext {
  /** Employer slugs in members.json. */
  members: ReadonlySet<string>;
}

export function memberProfileSchema(refs: ProfileContext, employerSlug: string) {
  return z
    .object({
      description: nullish(text),
      careers_url: nullish(httpUrlSchema),
      logo_url: nullish(httpUrlSchema),
      sources: z.array(profileSourceSchema).default([]),
      confirm: confirmList(),
    })
    .superRefine((p, ctx) => {
      if (!refs.members.has(employerSlug)) {
        ctx.addIssue({ code: "custom", path: [], message: `"${employerSlug}" is not in members.json; profiles are for members only` });
      }
      if ((p.description || p.careers_url || p.logo_url) && p.sources.length === 0) {
        ctx.addIssue({ code: "custom", path: ["sources"], message: "employer facts need at least one source" });
      }
    });
}
export type MemberProfileSeed = z.output<ReturnType<typeof memberProfileSchema>> & { employer_slug: string };

/** Employer status implied by a seeded membership (SPEC 10.2 step 5). */
export function employerStatusForMembership(status: MemberSeed["status"]): "member" | "lapsed" {
  return status === "canceled" || status === "lapsed" ? "lapsed" : "member";
}

// ---------------------------------------------------------------------------------------------
// [CONFIRM] items
// ---------------------------------------------------------------------------------------------

const CONFIRM_PATTERN = /\[CONFIRM:(?:[^[\]]|\[[^\]]*\])*\]/g;

/** Every "[CONFIRM: ...]" in a string, including ones inside longer text. */
export function confirmsIn(value: string): string[] {
  return value.match(CONFIRM_PATTERN) ?? [];
}

/** Walks parsed JSON and collects every [CONFIRM] string. */
export function collectConfirms(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(...confirmsIn(value));
  else if (Array.isArray(value)) value.forEach((v) => collectConfirms(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectConfirms(v, out));
  return out;
}
