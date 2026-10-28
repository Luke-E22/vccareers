/**
 * Records (gov-model.ts) <-> gov_* table rows (supabase/migrations/20261028002000_gov.sql).
 *
 * - scripts/seed-gov.ts writes `*Row` values built here (foreign keys resolved to ids).
 * - Supabase mode reads rows with the `*_COLUMNS` lists and turns them back into records with
 *   recordsFromRows, then answers with the same pure queries as seed mode.
 *
 * PostgREST returns numeric as JSON numbers and dates as strings; PGlite (tests) returns numeric
 * as strings and dates as Date objects. The readers below accept both.
 */
import type { Caveat, EmploymentType, FlsaStatus, PayUnit } from "@/ingest/gov/contract";
import type {
  GovAgencyRecord,
  GovCareerTypeLinkRecord,
  GovClassRecord,
  GovEdgeRecord,
  GovPayRecord,
  GovPayVariantRecord,
  GovRecords,
  GovSeriesRecord,
  GovSourceDocumentRecord,
  GovStarterAgencyRecord,
  GovStarterRecord,
} from "./gov-model";
import type { GovAccess, GovAgencyKind, GovPayStatus } from "./gov-types";

export type GovTable =
  | "gov_agencies"
  | "gov_source_documents"
  | "gov_series"
  | "gov_job_classes"
  | "gov_class_pay"
  | "gov_class_career_types"
  | "gov_ladder_edges"
  | "gov_starter_series"
  | "gov_openings";

/** jsonb columns (the SQL writer serializes these; every other array is text[]). */
export const GOV_JSONB_COLUMNS: ReadonlySet<string> = new Set(["pay_steps", "members"]);

export type GovValue = string | number | boolean | null | readonly string[] | readonly number[] | readonly Record<string, unknown>[];
export type GovRow = Record<string, GovValue>;
export type DbRow = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------
// Value readers (PGlite and PostgREST)
// ---------------------------------------------------------------------------------------------

function str(v: unknown): string {
  if (typeof v !== "string") throw new Error(`expected text, got ${typeof v}`);
  return v;
}
function strOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : str(v);
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : Number.NaN;
  if (!Number.isFinite(n)) throw new Error(`expected a number, got ${String(v)}`);
  return n;
}
function numOrNull(v: unknown): number | null {
  return v === null || v === undefined ? null : num(v);
}
function bool(v: unknown): boolean {
  return v === true;
}
function boolOrNull(v: unknown): boolean | null {
  return v === null || v === undefined ? null : v === true;
}
function dateOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return str(v).slice(0, 10);
}
function instant(v: unknown): string {
  return new Date(v instanceof Date ? v : str(v)).toISOString();
}
function instantOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : instant(v);
}
function texts(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str) : [];
}
function numbersOrNull(v: unknown): number[] | null {
  const parsed = typeof v === "string" ? (JSON.parse(v) as unknown) : v;
  return Array.isArray(parsed) ? parsed.map(num) : null;
}

// ---------------------------------------------------------------------------------------------
// Records -> rows (the seed)
// ---------------------------------------------------------------------------------------------

function payColumns(p: GovPayRecord | null): GovRow {
  return {
    pay_min: p?.min ?? null,
    pay_max: p?.max ?? null,
    pay_unit: p?.unit ?? null,
    hours_per_year: p?.hoursPerYear ?? null,
    annual_min: p?.annualMin ?? null,
    annual_max: p?.annualMax ?? null,
    annual_basis: p?.annualBasis ?? null,
    pay_steps: p?.steps ?? null,
  };
}

export function agencyRow(a: GovAgencyRecord, employerId: string | null): GovRow {
  return {
    slug: a.slug,
    name: a.name,
    kind: a.kind,
    employer_id: employerId,
    hr_url: a.hrUrl,
    jobs_url: a.jobsUrl,
    platform: a.platform,
    neogov_slug: a.neogovSlug,
    class_specs_url: a.classSpecsUrl,
    pay_schedule_page_url: a.paySchedulePageUrl,
    access: a.access,
    reuse_status: a.reuseStatus,
    available: a.available,
    unavailable_note: a.unavailableNote,
    class_count: a.classCount,
    with_pay_count: a.withPayCount,
    catalog_generated_at: a.catalogGeneratedAt,
    parser_name: a.parserName,
    parser_version: a.parserVersion,
    sort_order: a.sortOrder,
  };
}

export function documentRow(d: GovSourceDocumentRecord, agencyId: string): GovRow {
  return {
    agency_id: agencyId,
    doc_key: d.id,
    kind: d.kind,
    title: d.title,
    url: d.url,
    access_method: d.accessMethod,
    retrieved_at: d.retrievedAt,
    sha256: d.sha256,
    bytes: d.bytes,
    effective_date: d.effectiveDate,
    adopted_date: d.adoptedDate,
    adoption_ref: d.adoptionRef,
    adoption_url: d.adoptionUrl,
    status: d.status,
    notes: d.notes,
  };
}

export function seriesRow(s: GovSeriesRecord, agencyId: string): GovRow {
  return {
    agency_id: agencyId,
    slug: s.slug,
    name: s.name,
    kind: s.kind,
    series_key: s.key,
    derived_by: s.derivedBy,
    career_type_slugs: s.careerTypes,
  };
}

export function classRow(c: GovClassRecord, ids: { agencyId: string; documentId: string; seriesId: string | null }): GovRow {
  return {
    agency_id: ids.agencyId,
    class_key: c.key,
    slug: c.slug,
    title: c.title,
    title_normalized: c.titleNormalized,
    confidential: c.confidential,
    class_code: c.classCode,
    range_code: c.rangeCode,
    bargaining_unit: c.bargainingUnit,
    union_code: c.unionCode,
    flsa_status: c.flsaStatus,
    at_will: c.atWill,
    employment_type: c.employmentType,
    pay_withheld: c.payWithheld,
    ...payColumns(c.payWithheld ? null : c.pay),
    pay_effective_from: c.payWithheld ? null : (c.pay?.effectiveFrom ?? null),
    source_document_id: ids.documentId,
    raw_row: c.payWithheld ? null : c.rawRow,
    class_spec_url: c.classSpecUrl,
    openings_url: c.openingsUrl,
    caveats: c.caveats,
    series_id: ids.seriesId,
    series_position: c.seriesPosition,
    level: c.level,
    lane: c.lane,
    track: c.track,
    collapsed_into_key: c.collapsedInto,
    attached_by: c.attachedBy,
    series_slugs: c.seriesSlugs,
    lifecycle: "active",
  };
}

export function variantRow(v: GovPayVariantRecord, ids: { agencyId: string; classId: string; documentId: string }): GovRow {
  return {
    agency_id: ids.agencyId,
    class_id: ids.classId,
    position: v.position,
    label: v.label,
    bargaining_unit: v.bargainingUnit,
    source_document_id: ids.documentId,
    ...payColumns(v.pay),
    effective_from: v.pay.effectiveFrom,
    raw_row: v.rawRow,
  };
}

/** Seed-owned columns only; review_status is written on insert (linkInsertExtras) and then left to admin. */
export function linkRow(l: GovCareerTypeLinkRecord, ids: { agencyId: string; classId: string; careerTypeId: string | null }): GovRow {
  return {
    agency_id: ids.agencyId,
    class_id: ids.classId,
    career_type_slug: l.careerTypeSlug,
    career_type_id: ids.careerTypeId,
    match_basis: l.matchBasis,
    rule: l.rule,
  };
}

/** Seed-owned columns only; review_status and published are written on insert and then left to admin. */
export function edgeRow(e: GovEdgeRecord, ids: { agencyId: string; fromId: string; toId: string; seriesId: string | null }): GovRow {
  return {
    agency_id: ids.agencyId,
    from_class_id: ids.fromId,
    to_class_id: ids.toId,
    series_id: ids.seriesId,
    relation: e.relation,
    required_years: e.requiredYears,
    basis_section: e.basisSection,
    basis_text: e.basisText,
    source_document_id: null,
    derived_by: e.derivedBy,
    confidence: e.confidence,
    reason: e.reason,
    held_for_review: e.heldForReview,
    review_note: e.reviewNote,
  };
}

export function starterRow(s: GovStarterRecord): GovRow {
  return {
    slug: s.slug,
    name: s.name,
    scope: s.scope,
    position: s.position,
    agency_count: s.agencyCount,
    ladder_agency_count: s.ladderAgencyCount,
    derived_by: s.derivedBy,
    members: s.agencies.map((a) => ({ agency: a.agency, class_keys: a.classKeys, series_slugs: a.seriesSlugs, edges: a.edges })),
  };
}

// ---------------------------------------------------------------------------------------------
// Rows -> records (Supabase mode)
// ---------------------------------------------------------------------------------------------

/** Columns lib/data reads, per table (never raw_row or source_hash: pages do not need them). */
export const GOV_READ_COLUMNS = {
  gov_agencies:
    "id, slug, name, kind, employer_id, hr_url, jobs_url, platform, neogov_slug, class_specs_url, pay_schedule_page_url, access, reuse_status, show_mq_text, available, unavailable_note, class_count, with_pay_count, catalog_generated_at, parser_name, parser_version, sort_order",
  gov_source_documents:
    "id, agency_id, doc_key, kind, title, url, access_method, retrieved_at, sha256, bytes, effective_date, adopted_date, adoption_ref, adoption_url, status, notes",
  gov_series: "id, agency_id, slug, name, kind, series_key, derived_by, career_type_slugs",
  gov_job_classes:
    "id, agency_id, class_key, slug, title, title_normalized, confidential, class_code, range_code, bargaining_unit, union_code, flsa_status, at_will, employment_type, pay_withheld, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, pay_steps, pay_effective_from, source_document_id, class_spec_url, openings_url, caveats, series_id, series_position, level, lane, track, collapsed_into_key, attached_by, series_slugs, lifecycle",
  gov_class_pay:
    "id, agency_id, class_id, position, label, bargaining_unit, source_document_id, pay_min, pay_max, pay_unit, hours_per_year, annual_min, annual_max, annual_basis, pay_steps, effective_from",
  gov_class_career_types: "id, agency_id, class_id, career_type_slug, match_basis, rule, review_status",
  gov_ladder_edges:
    "id, agency_id, from_class_id, to_class_id, series_id, relation, required_years, basis_section, basis_text, derived_by, confidence, review_status, reason, held_for_review, review_note, published",
  gov_starter_series: "id, slug, name, scope, position, agency_count, ladder_agency_count, derived_by, members",
} as const satisfies Partial<Record<GovTable, string>>;

export interface GovTableRows {
  agencies: DbRow[];
  documents: DbRow[];
  series: DbRow[];
  classes: DbRow[];
  variants: DbRow[];
  links: DbRow[];
  edges: DbRow[];
  starter: DbRow[];
}

function rowPay(r: DbRow, effective: unknown): GovPayRecord | null {
  if (r.pay_min === null || r.pay_min === undefined) return null;
  return {
    min: num(r.pay_min),
    max: num(r.pay_max),
    unit: str(r.pay_unit) as PayUnit,
    hoursPerYear: num(r.hours_per_year),
    annualMin: num(r.annual_min),
    annualMax: num(r.annual_max),
    annualBasis: str(r.annual_basis) as GovPayRecord["annualBasis"],
    steps: numbersOrNull(r.pay_steps),
    effectiveFrom: dateOrNull(effective),
  };
}

/**
 * Rebuilds records from rows the anon role can read (RLS already dropped unpublished rows).
 * `employerSlugs` maps employer ids to the slugs of public employer profiles.
 */
export function recordsFromRows(rows: GovTableRows, employerSlugs: ReadonlyMap<string, string> = new Map()): GovRecords {
  const issues: string[] = [];
  const agencySlug = new Map<string, string>();
  const agencies: GovAgencyRecord[] = rows.agencies.map((r) => {
    agencySlug.set(str(r.id), str(r.slug));
    const employerId = strOrNull(r.employer_id);
    return {
      slug: str(r.slug),
      name: str(r.name),
      kind: str(r.kind) as GovAgencyKind,
      employerSlug: employerId ? (employerSlugs.get(employerId) ?? null) : null,
      hrUrl: str(r.hr_url),
      jobsUrl: str(r.jobs_url),
      platform: str(r.platform),
      neogovSlug: strOrNull(r.neogov_slug),
      classSpecsUrl: strOrNull(r.class_specs_url),
      paySchedulePageUrl: str(r.pay_schedule_page_url),
      access: str(r.access) as GovAccess,
      reuseStatus: str(r.reuse_status),
      showMqText: bool(r.show_mq_text),
      available: bool(r.available),
      unavailableNote: strOrNull(r.unavailable_note),
      classCount: num(r.class_count),
      withPayCount: num(r.with_pay_count),
      catalogGeneratedAt: instantOrNull(r.catalog_generated_at),
      parserName: strOrNull(r.parser_name),
      parserVersion: strOrNull(r.parser_version),
      sortOrder: num(r.sort_order),
    };
  });

  const docKey = new Map<string, string>();
  const documents: GovSourceDocumentRecord[] = [];
  for (const r of rows.documents) {
    const agency = agencySlug.get(str(r.agency_id));
    if (!agency) continue;
    docKey.set(str(r.id), str(r.doc_key));
    documents.push({
      agencySlug: agency,
      id: str(r.doc_key),
      kind: str(r.kind),
      title: strOrNull(r.title),
      url: str(r.url),
      accessMethod: str(r.access_method),
      retrievedAt: instant(r.retrieved_at),
      sha256: str(r.sha256),
      bytes: num(r.bytes),
      effectiveDate: dateOrNull(r.effective_date),
      adoptedDate: dateOrNull(r.adopted_date),
      adoptionRef: strOrNull(r.adoption_ref),
      adoptionUrl: strOrNull(r.adoption_url),
      status: str(r.status) as GovPayStatus,
      notes: typeof r.notes === "string" ? r.notes : "",
    });
  }

  const seriesSlug = new Map<string, string>();
  const seriesRows: { rec: GovSeriesRecord; id: string }[] = [];
  for (const r of rows.series) {
    const agency = agencySlug.get(str(r.agency_id));
    if (!agency) continue;
    seriesSlug.set(str(r.id), str(r.slug));
    seriesRows.push({
      id: str(r.id),
      rec: {
        agencySlug: agency,
        slug: str(r.slug),
        name: str(r.name),
        kind: str(r.kind),
        key: str(r.series_key),
        derivedBy: str(r.derived_by),
        classKeys: [],
        careerTypes: texts(r.career_type_slugs),
      },
    });
  }

  const classKey = new Map<string, { agency: string; key: string }>();
  const classes: GovClassRecord[] = [];
  const members = new Map<string, { position: number; key: string }[]>();
  for (const r of rows.classes) {
    const agency = agencySlug.get(str(r.agency_id));
    const doc = docKey.get(str(r.source_document_id));
    if (!agency || !doc || r.lifecycle === "retired") continue;
    const key = str(r.class_key);
    classKey.set(str(r.id), { agency, key });
    const withheld = bool(r.pay_withheld);
    const seriesId = strOrNull(r.series_id);
    const position = numOrNull(r.series_position);
    const sSlug = seriesId ? (seriesSlug.get(seriesId) ?? null) : null;
    if (seriesId && sSlug && position !== null) {
      const list = members.get(seriesId) ?? [];
      list.push({ position, key });
      members.set(seriesId, list);
    }
    classes.push({
      agencySlug: agency,
      key,
      slug: str(r.slug),
      title: str(r.title),
      titleNormalized: str(r.title_normalized),
      confidential: bool(r.confidential),
      classCode: strOrNull(r.class_code),
      rangeCode: strOrNull(r.range_code),
      bargainingUnit: strOrNull(r.bargaining_unit),
      unionCode: strOrNull(r.union_code),
      flsaStatus: strOrNull(r.flsa_status) as FlsaStatus | null,
      atWill: boolOrNull(r.at_will),
      employmentType: str(r.employment_type) as EmploymentType,
      pay: withheld ? null : rowPay(r, r.pay_effective_from),
      payWithheld: withheld,
      sourceDocumentId: doc,
      rawRow: null,
      classSpecUrl: strOrNull(r.class_spec_url),
      openingsUrl: strOrNull(r.openings_url),
      caveats: texts(r.caveats) as Caveat[],
      seriesSlug: sSlug,
      seriesPosition: sSlug ? position : null,
      level: strOrNull(r.level),
      lane: strOrNull(r.lane) as GovClassRecord["lane"],
      track: strOrNull(r.track),
      collapsedInto: strOrNull(r.collapsed_into_key),
      attachedBy: strOrNull(r.attached_by),
      seriesSlugs: texts(r.series_slugs),
    });
  }
  const series: GovSeriesRecord[] = seriesRows.map(({ rec, id }) => ({
    ...rec,
    classKeys: (members.get(id) ?? []).sort((a, b) => a.position - b.position).map((m) => m.key),
  }));

  const variants: GovPayVariantRecord[] = [];
  for (const r of rows.variants) {
    const cls = classKey.get(str(r.class_id));
    const doc = docKey.get(str(r.source_document_id));
    const pay = rowPay(r, r.effective_from);
    if (!cls || !doc || !pay) continue;
    variants.push({
      agencySlug: cls.agency,
      classKey: cls.key,
      position: num(r.position),
      label: str(r.label),
      bargainingUnit: strOrNull(r.bargaining_unit),
      sourceDocumentId: doc,
      pay,
      rawRow: "",
    });
  }

  const links: GovCareerTypeLinkRecord[] = [];
  for (const r of rows.links) {
    const cls = classKey.get(str(r.class_id));
    if (!cls) continue;
    links.push({
      agencySlug: cls.agency,
      classKey: cls.key,
      careerTypeSlug: str(r.career_type_slug),
      matchBasis: str(r.match_basis),
      rule: strOrNull(r.rule),
      reviewStatus: str(r.review_status),
    });
  }

  const edges: GovEdgeRecord[] = [];
  for (const r of rows.edges) {
    const from = classKey.get(str(r.from_class_id));
    const to = classKey.get(str(r.to_class_id));
    if (!from || !to || from.agency !== to.agency) continue;
    const sId = strOrNull(r.series_id);
    edges.push({
      agencySlug: from.agency,
      fromKey: from.key,
      toKey: to.key,
      seriesSlug: sId ? (seriesSlug.get(sId) ?? null) : null,
      relation: str(r.relation),
      requiredYears: numOrNull(r.required_years),
      basisSection: str(r.basis_section),
      basisText: str(r.basis_text),
      derivedBy: str(r.derived_by),
      confidence: num(r.confidence),
      reviewStatus: str(r.review_status),
      reason: strOrNull(r.reason),
      heldForReview: bool(r.held_for_review),
      reviewNote: strOrNull(r.review_note),
      published: r.published === undefined ? true : bool(r.published),
    });
  }

  const starter: GovStarterRecord[] = rows.starter.map((r) => {
    const raw = typeof r.members === "string" ? (JSON.parse(r.members) as unknown) : r.members;
    const list: GovStarterAgencyRecord[] = Array.isArray(raw)
      ? raw.map((m: Record<string, unknown>) => ({
          agency: str(m.agency),
          classKeys: texts(m.class_keys),
          seriesSlugs: texts(m.series_slugs),
          edges: num(m.edges),
        }))
      : [];
    return {
      slug: str(r.slug),
      name: str(r.name),
      scope: str(r.scope),
      position: num(r.position),
      agencyCount: num(r.agency_count),
      ladderAgencyCount: num(r.ladder_agency_count),
      derivedBy: str(r.derived_by),
      agencies: list,
    };
  });

  return { agencies, documents, classes, variants, series, edges, links, starter, issues };
}
