/**
 * Turns validated seed data (lib/data/seed-load.ts) into the domain objects lib/data serves in
 * seed mode, shaped like the database rows the seed script would write:
 *
 * - employers get status basic, region from lib/geo.ts and email_domain from the website (done by
 *   the sweep schema); members.json sets status member (or lapsed for a canceled or lapsed
 *   membership); member-profiles.json fills description, careers_url and logo_url where blank;
 * - featured.json gives featured placements;
 * - ids are deterministic (a hash of table and slug), so keys stay stable across reloads.
 *
 * Pure: no fs. lib/data/seed-store.ts loads the files once and caches the result.
 */
import { createHash } from "node:crypto";
import { employerStatusForMembership, type FeaturedSeed, type SeedIssue } from "./seed-schema";
import type { SeedData } from "./seed-load";
import type { CareerTypeDetail, EmployerPublic, Industry, Institution, PathwayStep } from "./types";

/** A UUID-shaped id derived from the table and slug (stable across loads). */
export function seedId(table: string, key: string): string {
  const hex = createHash("sha1").update(`${table}:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** An employer as the seed store holds it: public fields plus published. Outreach fields are never loaded here. */
export interface StoreEmployer extends EmployerPublic {
  published: boolean;
}

export interface StoreLink {
  employer_slug: string;
  career_type_slug: string;
  note: string | null;
}

export interface SeedStore {
  industries: Industry[];
  institutions: Institution[];
  /** Every valid career type, published or not, sorted by title. */
  careerTypes: CareerTypeDetail[];
  employers: StoreEmployer[];
  employerCareerTypes: StoreLink[];
  featured: FeaturedSeed[];
  issues: SeedIssue[];
  industryBySlug: Map<string, Industry>;
  careerTypeBySlug: Map<string, CareerTypeDetail>;
  employerBySlug: Map<string, StoreEmployer>;
}

export function buildSeedStore(data: SeedData): SeedStore {
  const industries: Industry[] = data.industries
    .map((i) => ({
      id: seedId("industries", i.slug),
      slug: i.slug,
      name: i.name,
      description: i.description,
      icon: i.icon,
      sort_order: i.sort_order,
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));

  const institutions: Institution[] = data.institutions
    .map((i) => ({
      id: seedId("institutions", i.slug),
      slug: i.slug,
      name: i.name,
      type: i.type,
      city: i.city,
      url: i.url,
      source_url: i.source_url,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const institutionBySlug = new Map(institutions.map((i) => [i.slug, i]));

  const careerTypes: CareerTypeDetail[] = data.careerTypes
    .map((ct) => {
      const steps: PathwayStep[] = [...ct.pathway_steps]
        .sort((a, b) => a.position - b.position)
        .map((s) => ({
          position: s.position,
          title: s.title,
          body: s.body,
          duration_text: s.duration_text,
          cost_text: s.cost_text,
          url: s.url,
          source_url: s.source_url,
          institution: s.institution ? (institutionBySlug.get(s.institution) ?? null) : null,
        }));
      return {
        id: seedId("career_types", ct.slug),
        slug: ct.slug,
        title: ct.title,
        industry: ct.industry,
        summary: ct.summary,
        description: ct.description,
        day_in_life: ct.day_in_life,
        skills: ct.skills,
        onet_codes: ct.onet_codes,
        riasec: ct.riasec,
        riasec_source: ct.riasec_source,
        education_level: ct.education_level,
        training_years_min: ct.training_years_min,
        training_years_max: ct.training_years_max,
        paid_training: ct.paid_training,
        setting: ct.setting,
        schedule: ct.schedule,
        median_pay_annual: ct.median_pay_annual,
        entry_pay_annual: ct.entry_pay_annual,
        pay_source: ct.pay_source,
        pay_as_of: ct.pay_as_of,
        openings_annual: ct.openings_annual,
        openings_source: ct.openings_source,
        openings_as_of: ct.openings_as_of,
        in_demand: ct.in_demand,
        in_demand_basis: ct.in_demand_basis,
        related_slugs: ct.related_slugs,
        published: ct.published,
        pathway_steps: steps,
      };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  const membership = new Map(data.members.map((m) => [m.employer_slug, employerStatusForMembership(m.status)]));
  const profiles = new Map(data.memberProfiles.map((p) => [p.employer_slug, p]));

  const employers: StoreEmployer[] = data.employers.map((e) => {
    const status = membership.get(e.slug) ?? "basic";
    const profile = status === "member" ? profiles.get(e.slug) : undefined;
    return {
      id: seedId("employers", e.slug),
      slug: e.slug,
      name: e.name,
      website: e.website,
      careers_url: e.careers_url ?? profile?.careers_url ?? null,
      industry: e.industry,
      sector: e.sector,
      size: e.size,
      hq_city: e.hq_city,
      cities: e.cities,
      region: e.region,
      summary: e.summary,
      description: profile?.description ?? null,
      logo_url: profile?.logo_url ?? null,
      status,
      claimed_at: null,
      source: e.source,
      source_url: e.source_url,
      published: e.published,
    };
  });

  const employerBySlug = new Map(employers.map((e) => [e.slug, e]));
  const careerTypeBySlug = new Map(careerTypes.map((ct) => [ct.slug, ct]));

  return {
    industries,
    institutions,
    careerTypes,
    employers,
    employerCareerTypes: data.employerCareerTypes
      .filter((l) => employerBySlug.has(l.employer_slug) && careerTypeBySlug.has(l.career_type_slug))
      .map((l) => ({ employer_slug: l.employer_slug, career_type_slug: l.career_type_slug, note: l.note })),
    featured: data.featured.filter((f) => employerBySlug.has(f.employer_slug)),
    issues: data.issues,
    industryBySlug: new Map(industries.map((i) => [i.slug, i])),
    careerTypeBySlug,
    employerBySlug,
  };
}
