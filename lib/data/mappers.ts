/**
 * Database rows (lib/data/database.types.ts) to domain objects (lib/data/types.ts). Pure.
 * A row that cannot become a valid domain object (for example a published career type missing a
 * field the quiz needs) maps to null and is left out, with a warning.
 */
import { riasecSchema } from "./seed-schema";
import { publicView } from "./shared";
import type { Tables } from "./database.types";
import type { CareerType, EmployerPublic, Industry, Institution, NewsPost, PathwayStep } from "./types";

type IndustryRow = Pick<Tables<"industries">, "id" | "slug" | "name" | "description" | "icon" | "sort_order">;
type InstitutionRow = Pick<Tables<"institutions">, "id" | "slug" | "name" | "type" | "city" | "url" | "source_url">;
type CareerTypeRow = Omit<Tables<"career_types">, "created_at" | "updated_at" | "industry_id">;
type StepRow = Pick<
  Tables<"pathway_steps">,
  "position" | "title" | "body" | "duration_text" | "cost_text" | "url" | "source_url"
>;
type EmployerRow = Pick<
  Tables<"employers_public">,
  | "id"
  | "slug"
  | "name"
  | "website"
  | "careers_url"
  | "sector"
  | "size"
  | "hq_city"
  | "cities"
  | "region"
  | "summary"
  | "description"
  | "logo_url"
  | "status"
  | "claimed_at"
  | "source"
  | "source_url"
>;

export function toIndustry(row: IndustryRow): Industry {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    icon: row.icon,
    sort_order: row.sort_order,
  };
}

export function toInstitution(row: InstitutionRow): Institution {
  return { id: row.id, slug: row.slug, name: row.name, type: row.type, city: row.city, url: row.url, source_url: row.source_url };
}

export function toStep(row: StepRow, institution: InstitutionRow | null): PathwayStep {
  return {
    position: row.position,
    title: row.title,
    body: row.body,
    duration_text: row.duration_text,
    cost_text: row.cost_text,
    url: row.url,
    source_url: row.source_url,
    institution: institution ? toInstitution(institution) : null,
  };
}

export function toCareerType(row: CareerTypeRow, industrySlug: string | null): CareerType | null {
  const riasec = row.riasec === null ? null : riasecSchema.safeParse(row.riasec);
  if (
    !industrySlug ||
    !row.summary ||
    !row.education_level ||
    !row.setting ||
    !row.schedule ||
    (riasec !== null && !riasec.success)
  ) {
    console.warn(`[lib/data] career type ${row.slug} is missing quiz fields or has an invalid riasec; left out`);
    return null;
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    industry: industrySlug,
    summary: row.summary,
    description: row.description,
    day_in_life: row.day_in_life,
    skills: row.skills,
    onet_codes: row.onet_codes,
    riasec: riasec?.success ? riasec.data : null,
    riasec_source: row.riasec_source,
    education_level: row.education_level,
    training_years_min: row.training_years_min === null ? null : Number(row.training_years_min),
    training_years_max: row.training_years_max === null ? null : Number(row.training_years_max),
    paid_training: row.paid_training,
    setting: row.setting,
    schedule: row.schedule,
    median_pay_annual: row.median_pay_annual,
    entry_pay_annual: row.entry_pay_annual,
    pay_source: row.pay_source,
    pay_as_of: row.pay_as_of,
    openings_annual: row.openings_annual,
    openings_source: row.openings_source,
    openings_as_of: row.openings_as_of,
    in_demand: row.in_demand,
    in_demand_basis: row.in_demand_basis,
    related_slugs: row.related_slugs,
    published: row.published,
  };
}

export function toEmployerPublic(row: EmployerRow, industrySlug: string | null): EmployerPublic {
  return publicView({
    id: row.id,
    slug: row.slug,
    name: row.name,
    website: row.website,
    careers_url: row.careers_url,
    industry: industrySlug,
    sector: row.sector,
    size: row.size,
    hq_city: row.hq_city,
    cities: row.cities,
    region: row.region,
    summary: row.summary,
    description: row.description,
    logo_url: row.logo_url,
    status: row.status,
    claimed_at: row.claimed_at,
    source: row.source,
    source_url: row.source_url,
  });
}

type NewsRow = Pick<
  Tables<"news_posts">,
  | "id"
  | "slug"
  | "type"
  | "title"
  | "excerpt"
  | "body"
  | "link_url"
  | "link_label"
  | "event_starts_at"
  | "event_location"
  | "published_at"
>;

export function toNewsPost(
  row: NewsRow,
  employer: { slug: string; name: string; logo_url: string | null },
  industrySlug: string | null,
): NewsPost | null {
  if (!row.published_at) return null;
  return {
    id: row.id,
    slug: row.slug,
    type: row.type,
    title: row.title,
    excerpt: row.excerpt,
    body: row.body,
    link_url: row.link_url,
    link_label: row.link_label,
    event_starts_at: row.event_starts_at,
    event_location: row.event_location,
    published_at: row.published_at,
    employer: { slug: employer.slug, name: employer.name, logo_url: employer.logo_url, industry: industrySlug },
  };
}
