/**
 * The seed plan: validated seed data (lib/data/seed-load.ts) -> row batches in foreign-key order.
 * Pure. Foreign keys are slugs here; scripts/lib/run.ts resolves them to ids as it writes.
 *
 * Order: industries, institutions, career types, pathway steps, employers (the sweep importer),
 * employer_career_types, member profiles, memberships, featured placements.
 */
import type { SeedData } from "@/lib/data/seed-load";
import { employerStatusForMembership } from "@/lib/data/seed-schema";
import type { Enums } from "@/lib/data/database.types";
import type { Riasec } from "@/lib/data/types";

export interface PlanIndustry {
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  sort_order: number;
}

export interface PlanInstitution {
  slug: string;
  name: string;
  type: Enums<"institution_type">;
  city: string | null;
  url: string | null;
  source_url: string | null;
}

export interface PlanCareerType {
  slug: string;
  title: string;
  industry_slug: string;
  summary: string;
  description: string | null;
  day_in_life: string[];
  skills: string[];
  onet_codes: string[];
  riasec: Riasec | null;
  riasec_source: string | null;
  education_level: Enums<"education_level">;
  training_years_min: number | null;
  training_years_max: number | null;
  paid_training: boolean;
  setting: Enums<"career_setting">;
  schedule: Enums<"career_schedule">;
  median_pay_annual: number | null;
  entry_pay_annual: number | null;
  pay_source: string | null;
  pay_as_of: string | null;
  openings_annual: number | null;
  openings_source: string | null;
  openings_as_of: string | null;
  in_demand: boolean;
  in_demand_basis: string | null;
  related_slugs: string[];
  published: boolean;
}

export interface PlanStep {
  position: number;
  title: string;
  body: string | null;
  duration_text: string | null;
  cost_text: string | null;
  institution_slug: string | null;
  url: string | null;
  source_url: string | null;
}

export interface PlanSteps {
  career_type_slug: string;
  steps: PlanStep[];
}

/** Admin-only outreach columns: filled when blank, never overwritten (admin edits win). */
export interface PlanOutreach {
  priority: number | null;
  contact_name: string | null;
  contact_title: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  outreach_notes: string | null;
}

export interface PlanEmployer {
  slug: string;
  name: string;
  website: string | null;
  careers_url: string | null;
  industry_slug: string | null;
  sector: Enums<"employer_sector"> | null;
  size: Enums<"size_band"> | null;
  hq_city: string | null;
  cities: string[];
  summary: string | null;
  email_domain: string | null;
  source: string;
  source_url: string;
  published: boolean;
  /** basic from the sweep; members.json makes it member (or lapsed). */
  status: "basic" | "member" | "lapsed";
  outreach: PlanOutreach;
}

export interface PlanEmployerCareerType {
  employer_slug: string;
  career_type_slug: string;
  note: string | null;
  source_url: string | null;
}

export interface PlanMemberProfile {
  employer_slug: string;
  description: string | null;
  careers_url: string | null;
  logo_url: string | null;
}

export interface PlanMembership {
  employer_slug: string;
  tier: Enums<"membership_tier">;
  status: Enums<"membership_status">;
}

export interface PlanFeatured {
  employer_slug: string;
  status: Enums<"featured_status">;
  weight: number;
  notes: string | null;
}

export interface SeedPlan {
  industries: PlanIndustry[];
  institutions: PlanInstitution[];
  careerTypes: PlanCareerType[];
  pathwaySteps: PlanSteps[];
  employers: PlanEmployer[];
  employerCareerTypes: PlanEmployerCareerType[];
  memberProfiles: PlanMemberProfile[];
  memberships: PlanMembership[];
  featured: PlanFeatured[];
}

export function buildSeedPlan(data: SeedData): SeedPlan {
  const memberStatus = new Map(data.members.map((m) => [m.employer_slug, employerStatusForMembership(m.status)]));
  const employerSlugs = new Set(data.employers.map((e) => e.slug));

  return {
    industries: data.industries.map((i) => ({
      slug: i.slug,
      name: i.name,
      description: i.description,
      icon: i.icon,
      sort_order: i.sort_order,
    })),
    institutions: data.institutions.map((i) => ({
      slug: i.slug,
      name: i.name,
      type: i.type,
      city: i.city,
      url: i.url,
      source_url: i.source_url,
    })),
    careerTypes: data.careerTypes.map((ct) => ({
      slug: ct.slug,
      title: ct.title,
      industry_slug: ct.industry,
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
    })),
    pathwaySteps: data.careerTypes.map((ct) => ({
      career_type_slug: ct.slug,
      steps: [...ct.pathway_steps]
        .sort((a, b) => a.position - b.position)
        .map((s) => ({
          position: s.position,
          title: s.title,
          body: s.body,
          duration_text: s.duration_text,
          cost_text: s.cost_text,
          institution_slug: s.institution,
          url: s.url,
          source_url: s.source_url,
        })),
    })),
    employers: data.employers.map((e) => ({
      slug: e.slug,
      name: e.name,
      website: e.website,
      careers_url: e.careers_url,
      industry_slug: e.industry,
      sector: e.sector,
      size: e.size,
      hq_city: e.hq_city,
      cities: e.cities,
      summary: e.summary,
      email_domain: e.email_domain,
      source: e.source,
      source_url: e.source_url,
      published: e.published,
      status: memberStatus.get(e.slug) ?? "basic",
      outreach: {
        priority: e.priority,
        contact_name: e.contact_name,
        contact_title: e.contact_title,
        contact_email: e.contact_email,
        contact_phone: e.contact_phone,
        outreach_notes: e.outreach_notes,
      },
    })),
    employerCareerTypes: data.employerCareerTypes.map((l) => ({
      employer_slug: l.employer_slug,
      career_type_slug: l.career_type_slug,
      note: l.note,
      source_url: l.source_url,
    })),
    memberProfiles: data.memberProfiles
      .filter((p) => employerSlugs.has(p.employer_slug))
      .map((p) => ({
        employer_slug: p.employer_slug,
        description: p.description,
        careers_url: p.careers_url,
        logo_url: p.logo_url,
      })),
    memberships: data.members
      .filter((m) => employerSlugs.has(m.employer_slug))
      .map((m) => ({ employer_slug: m.employer_slug, tier: m.tier, status: m.status })),
    featured: data.featured
      .filter((f) => employerSlugs.has(f.employer_slug))
      .map((f) => ({ employer_slug: f.employer_slug, status: f.status, weight: f.weight, notes: f.notes })),
  };
}

/** Rows per step, in the order the seed writes them (for --dry-run). */
export function planCounts(plan: SeedPlan): { step: string; rows: number }[] {
  return [
    { step: "industries", rows: plan.industries.length },
    { step: "institutions", rows: plan.institutions.length },
    { step: "career_types", rows: plan.careerTypes.length },
    { step: "pathway_steps", rows: plan.pathwaySteps.reduce((n, p) => n + p.steps.length, 0) },
    { step: "employers", rows: plan.employers.length },
    { step: "employer_career_types", rows: plan.employerCareerTypes.length },
    { step: "member_profiles", rows: plan.memberProfiles.length },
    { step: "memberships", rows: plan.memberships.length },
    { step: "featured_placements", rows: plan.featured.length },
  ];
}
