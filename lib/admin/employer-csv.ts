/**
 * The employers CSV export (SPEC 10.5): every column, outreach included. The first columns are the
 * sweep's (lib/data/sweep.ts SWEEP_COLUMNS) in the sweep's order and format (industry slug, cities
 * separated by ";"), so an export can be edited and imported again through /admin/employers/import;
 * the importer ignores the columns after them. Client-safe.
 */
import { SWEEP_COLUMNS } from "@/lib/data/sweep";
import { csvFilename, toCsv } from "./csv";
import type { AdminEmployer } from "./types";

export const EMPLOYER_EXPORT_COLUMNS = [
  ...SWEEP_COLUMNS,
  "status",
  "published",
  "outreach_status",
  "last_contacted_at",
  "next_followup_at",
  "career_types",
  "claim_pending",
  "claim_requested_email",
  "claimed_at",
  "email_domain",
  "region",
  "industry_name",
  "description",
  "logo_url",
  "id",
  "created_at",
  "updated_at",
] as const;

export type EmployerExportColumn = (typeof EMPLOYER_EXPORT_COLUMNS)[number];

export function employerExportRow(e: AdminEmployer): Record<EmployerExportColumn, unknown> {
  return {
    slug: e.slug,
    name: e.name,
    website: e.website,
    careers_url: e.careers_url,
    industry: e.industry_slug,
    sector: e.sector,
    size: e.size,
    hq_city: e.hq_city,
    cities: e.cities,
    summary: e.summary,
    source: e.source,
    source_url: e.source_url,
    priority: e.priority,
    contact_name: e.contact_name,
    contact_title: e.contact_title,
    contact_email: e.contact_email,
    contact_phone: e.contact_phone,
    outreach_notes: e.outreach_notes,
    status: e.status,
    published: e.published,
    outreach_status: e.outreach_status,
    last_contacted_at: e.last_contacted_at,
    next_followup_at: e.next_followup_at,
    career_types: e.career_type_slugs,
    claim_pending: e.claim_pending,
    claim_requested_email: e.claim_requested_email,
    claimed_at: e.claimed_at,
    email_domain: e.email_domain,
    region: e.region,
    industry_name: e.industry_name,
    description: e.description,
    logo_url: e.logo_url,
    id: e.id,
    created_at: e.created_at,
    updated_at: e.updated_at,
  };
}

export function employersCsv(rows: readonly AdminEmployer[]): string {
  return toCsv(EMPLOYER_EXPORT_COLUMNS, rows.map(employerExportRow));
}

export function employersCsvFilename(at: Date): string {
  return csvFilename("employers", at);
}
