/**
 * The internal record model for City and County careers. Both data modes produce these records:
 * seed mode from data/public/* (buildGovRecords, below), Supabase mode from the gov_* tables
 * (gov-rows.ts recordsFromRows). The pure queries in gov-queries.ts read only records, so both
 * modes answer the same way. scripts/seed-gov.ts writes records to the database.
 *
 * Rules applied here, once, so nothing downstream can get them wrong:
 * - Pay withheld: classes with a single_incumbent or court_position caveat lose their pay, their
 *   raw row and their pay variants (the amount is effectively one person's pay; README rule 6).
 *   single_incumbent is checked again here (modelCaveats), so a class the ingest missed is still
 *   withheld. [CONFIRM: show pay for elected and single-incumbent offices?]
 * - Edges listed in series.json review.edges_to_review are kept but held for review (never shown).
 * - Class slugs are slugify(class key), unique per agency.
 */
import { AGENCIES, type AgencyEntry } from "@/ingest/gov/agencies";
import type { Caveat, ClassesFile, EmploymentType, FlsaStatus, PayUnit } from "@/ingest/gov/contract";
import { normalizeTitle, slugify } from "@/ingest/gov/normalize";
import type { SeriesFile } from "@/ingest/gov/series";
import type { StarterSeriesFile } from "@/ingest/gov/starter-series";
import { GOV_COPY, type GovAccess, type GovAgencyKind, type GovPayStatus } from "./gov-types";

/** Caveats whose classes never carry an amount. */
export const PAY_WITHHELD_CAVEATS: readonly Caveat[] = ["single_incumbent", "court_position"];

export function isPayWithheld(caveats: readonly string[]): boolean {
  return caveats.some((c) => (PAY_WITHHELD_CAVEATS as readonly string[]).includes(c));
}

/**
 * Elected offices and heads of the agency, by normalized title (exact match). The same list as
 * ingest/gov/caveats.ts HEAD_OR_ELECTED plus "public defender", which it misses.
 */
const HEAD_OR_ELECTED_TITLES =
  /^(?:city manager(?: contract employee)?|county executive officer|county counsel|sheriff|district attorney|public defender|assessor|auditor[ -]controller|clerk[ -]recorder|treasurer-tax collector|county supervisor|mayor and council members?|council ?members?|city clerk|(?:city )?treasurer)$/;

/** True when there is at least one pay row and every one is a single rate, to the cent. */
export function isFlatToTheCent(rows: readonly { min: number; max: number }[]): boolean {
  return rows.length > 0 && rows.every((p) => Math.abs(p.max - p.min) < 0.01);
}

type FileClass = ClassesFile["classes"][number];

/**
 * The class's caveats, with single_incumbent added when the ingest missed it (review finding 1,
 * 2026-10-28). ingest/gov/caveats.ts isFlatRate compares min === max exactly and its title list
 * has no "public defender", so the County Public Defender (01427: one rate printed as 13475.51168
 * and 13475.51184) came through with its amount: one person's pay. This applies the same rule with
 * a one-cent tolerance and the missing title until the ingest is fixed and re-run; then it changes
 * nothing. [CONFIRM: show pay for elected and single-incumbent offices? This adds 01427.]
 */
export function modelCaveats(c: Pick<FileClass, "title_normalized" | "caveats" | "pay" | "pay_variants">): Caveat[] {
  const caveats = [...c.caveats];
  if (caveats.includes("single_incumbent") || !HEAD_OR_ELECTED_TITLES.test(c.title_normalized)) return caveats;
  const rows = [...(c.pay ? [c.pay] : []), ...c.pay_variants];
  return isFlatToTheCent(rows) ? [...new Set<Caveat>([...caveats, "single_incumbent"])].sort() : caveats;
}

// ---------------------------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------------------------

export interface GovPayRecord {
  min: number;
  max: number;
  unit: PayUnit;
  hoursPerYear: number;
  annualMin: number;
  annualMax: number;
  annualBasis: "computed" | "published";
  steps: number[] | null;
  effectiveFrom: string | null;
}

export interface GovAgencyRecord {
  slug: string;
  name: string;
  kind: GovAgencyKind;
  /** Resolved by the loader: set only when that employer profile is public. */
  employerSlug: string | null;
  hrUrl: string;
  jobsUrl: string;
  platform: string;
  neogovSlug: string | null;
  classSpecsUrl: string | null;
  paySchedulePageUrl: string;
  access: GovAccess;
  reuseStatus: string;
  showMqText: boolean;
  available: boolean;
  unavailableNote: string | null;
  classCount: number;
  withPayCount: number;
  catalogGeneratedAt: string | null;
  parserName: string | null;
  parserVersion: string | null;
  /** Registry order (County first). */
  sortOrder: number;
}

export interface GovSourceDocumentRecord {
  agencySlug: string;
  id: string;
  kind: string;
  title: string | null;
  url: string;
  accessMethod: string;
  retrievedAt: string;
  sha256: string;
  bytes: number;
  effectiveDate: string | null;
  adoptedDate: string | null;
  adoptionRef: string | null;
  adoptionUrl: string | null;
  status: GovPayStatus;
  notes: string;
}

export interface GovClassRecord {
  agencySlug: string;
  key: string;
  slug: string;
  title: string;
  titleNormalized: string;
  confidential: boolean;
  classCode: string | null;
  rangeCode: string | null;
  bargainingUnit: string | null;
  unionCode: string | null;
  flsaStatus: FlsaStatus | null;
  atWill: boolean | null;
  employmentType: EmploymentType;
  pay: GovPayRecord | null;
  payWithheld: boolean;
  sourceDocumentId: string;
  /** Null when the pay is withheld (the row prints the amount). */
  rawRow: string | null;
  classSpecUrl: string | null;
  openingsUrl: string | null;
  caveats: Caveat[];
  seriesSlug: string | null;
  /** 0-based index in the series' class_keys (lowest pay first). */
  seriesPosition: number | null;
  level: string | null;
  lane: "staff" | "supervisory" | null;
  track: string | null;
  collapsedInto: string | null;
  attachedBy: string | null;
  /** The agency series slug and every starter series slug this class belongs to. */
  seriesSlugs: string[];
}

export interface GovPayVariantRecord {
  agencySlug: string;
  classKey: string;
  position: number;
  label: string;
  bargainingUnit: string | null;
  sourceDocumentId: string;
  pay: GovPayRecord;
  rawRow: string;
}

export interface GovSeriesRecord {
  agencySlug: string;
  slug: string;
  name: string;
  kind: string;
  key: string;
  derivedBy: string;
  /** Lowest pay first. */
  classKeys: string[];
  careerTypes: string[];
}

export interface GovEdgeRecord {
  agencySlug: string;
  fromKey: string;
  toKey: string;
  seriesSlug: string | null;
  relation: string;
  requiredYears: number | null;
  basisSection: string;
  basisText: string;
  derivedBy: string;
  confidence: number;
  /** proposed | approved | rejected. */
  reviewStatus: string;
  reason: string | null;
  /** Listed in review.edges_to_review: never shown until a person clears it. */
  heldForReview: boolean;
  reviewNote: string | null;
  /** Admin can unpublish an edge; the catalog never does. */
  published: boolean;
}

export interface GovCareerTypeLinkRecord {
  agencySlug: string;
  classKey: string;
  careerTypeSlug: string;
  matchBasis: string;
  rule: string | null;
  /** unreviewed | approved | rejected. */
  reviewStatus: string;
}

export interface GovStarterAgencyRecord {
  agency: string;
  classKeys: string[];
  seriesSlugs: string[];
  edges: number;
}

export interface GovStarterRecord {
  slug: string;
  name: string;
  scope: string;
  position: number;
  agencyCount: number;
  ladderAgencyCount: number;
  derivedBy: string;
  agencies: GovStarterAgencyRecord[];
}

export interface GovRecords {
  agencies: GovAgencyRecord[];
  documents: GovSourceDocumentRecord[];
  classes: GovClassRecord[];
  variants: GovPayVariantRecord[];
  series: GovSeriesRecord[];
  edges: GovEdgeRecord[];
  links: GovCareerTypeLinkRecord[];
  starter: GovStarterRecord[];
  /** Problems found while building (left-out items); tests fail on them. */
  issues: string[];
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

export function unavailableNote(access: GovAccess): string {
  switch (access) {
    case "manual_download":
      return GOV_COPY.unavailableManual;
    case "records_request":
      return GOV_COPY.unavailableRecords;
    case "auto":
      return GOV_COPY.unavailableAuto;
  }
}

/** Lower-case ASCII words. */
export function words(s: string): string[] {
  return slugify(s).split("-").filter(Boolean);
}

/** " w1 w2 ... " from the display title and the normalized title: word-prefix matching via " term". */
export function searchText(title: string, titleNormalized: string): string {
  return ` ${[...words(title), ...words(titleNormalized)].join(" ")} `;
}

/** Search terms two ways: the words as typed, and the words of normalizeTitle(q) ("sr" -> "senior", "ii" -> "2"). */
export function searchTermSets(q: string | undefined): string[][] {
  const raw = (q ?? "").trim();
  if (!raw) return [];
  const typed = words(raw);
  const normalized = words(normalizeTitle(raw));
  const sets = [typed, normalized].filter((s) => s.length > 0);
  const seen = new Set<string>();
  return sets.filter((s) => {
    const k = s.join(" ");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** True when every term of any one set starts a word in the haystack. */
export function matchesTerms(haystack: string, sets: readonly (readonly string[])[]): boolean {
  if (sets.length === 0) return true;
  return sets.some((terms) => terms.every((t) => haystack.includes(` ${t}`)));
}

function payRecord(p: NonNullable<ClassesFile["classes"][number]["pay"]>): GovPayRecord {
  return {
    min: p.min,
    max: p.max,
    unit: p.unit,
    hoursPerYear: p.hours_per_year,
    annualMin: p.annual_min,
    annualMax: p.annual_max,
    annualBasis: p.annual_basis,
    steps: p.steps ? [...p.steps] : null,
    effectiveFrom: p.effective_from,
  };
}

/** slugify(key), made unique within the agency (a numeric suffix on a clash; none today). */
export function classSlugs(keys: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const key of keys) {
    const base = slugify(key) || "class";
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    out.set(key, slug);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Files -> records
// ---------------------------------------------------------------------------------------------

export interface AgencyFiles {
  classes: ClassesFile;
  series: SeriesFile | null;
}

export interface BuildGovRecordsInput {
  /** Default: every agency in ingest/gov/agencies.ts. */
  registry?: readonly AgencyEntry[];
  /** Per agency slug; agencies without files are listed as not available. */
  files: ReadonlyMap<string, AgencyFiles>;
  starter: StarterSeriesFile | null;
  /** Is our employer profile for this slug public? Default: no. */
  employerIsPublic?: (slug: string) => boolean;
  /** Problems found while loading the files (validation errors); carried into records.issues. */
  issues?: readonly string[];
}

export function buildGovRecords(input: BuildGovRecordsInput): GovRecords {
  const registry = input.registry ?? AGENCIES;
  const employerIsPublic = input.employerIsPublic ?? (() => false);
  const out: GovRecords = {
    agencies: [],
    documents: [],
    classes: [],
    variants: [],
    series: [],
    edges: [],
    links: [],
    starter: [],
    issues: [...(input.issues ?? [])],
  };

  registry.forEach((entry, sortOrder) => {
    const files = input.files.get(entry.slug) ?? null;
    const agency = files?.classes.agency ?? entry;
    const employerSlug = agency.employer_slug && employerIsPublic(agency.employer_slug) ? agency.employer_slug : null;
    out.agencies.push({
      slug: entry.slug,
      name: agency.name,
      kind: agency.kind,
      employerSlug,
      hrUrl: agency.hr_url,
      jobsUrl: agency.jobs_url,
      platform: agency.platform,
      neogovSlug: agency.neogov_slug,
      classSpecsUrl: agency.class_specs_url,
      paySchedulePageUrl: agency.pay_schedule_page_url,
      access: agency.access,
      reuseStatus: agency.reuse_status,
      // README rule 4: official spec text only where we have the right to republish it. None yet.
      showMqText: false,
      available: files !== null,
      unavailableNote: files ? null : unavailableNote(agency.access),
      classCount: files?.classes.classes.length ?? 0,
      withPayCount: files?.classes.counts.with_pay ?? 0,
      catalogGeneratedAt: files?.classes.generated_at ?? null,
      parserName: files?.classes.parser.name ?? null,
      parserVersion: files?.classes.parser.version ?? null,
      sortOrder,
    });
    if (files) addAgencyFiles(out, entry, files);
  });

  if (input.starter) addStarter(out, input.starter);
  return out;
}

function addAgencyFiles(out: GovRecords, entry: AgencyEntry, files: AgencyFiles): void {
  const slug = entry.slug;
  const { classes: file, series } = files;

  const docIds = new Set<string>();
  for (const d of file.source_documents) {
    docIds.add(d.id);
    out.documents.push({
      agencySlug: slug,
      id: d.id,
      kind: d.kind,
      title: entry.documents.find((x) => x.id === d.id)?.title ?? null,
      url: d.url,
      accessMethod: d.access_method,
      retrievedAt: new Date(d.retrieved_at).toISOString(),
      sha256: d.sha256,
      bytes: d.bytes,
      effectiveDate: d.effective_date,
      adoptedDate: d.adopted_date,
      adoptionRef: d.adoption_ref,
      adoptionUrl: d.adoption_url,
      status: d.status,
      notes: d.notes,
    });
  }

  const slugs = classSlugs(file.classes.map((c) => c.key));
  const byKey = new Map<string, GovClassRecord>();
  for (const c of file.classes) {
    const caveats = modelCaveats(c);
    const withheld = isPayWithheld(caveats);
    const rec: GovClassRecord = {
      agencySlug: slug,
      key: c.key,
      slug: slugs.get(c.key) ?? slugify(c.key),
      title: c.title,
      titleNormalized: c.title_normalized,
      confidential: c.confidential,
      classCode: c.class_code,
      rangeCode: c.range_code,
      bargainingUnit: c.bargaining_unit,
      unionCode: c.union_code,
      flsaStatus: c.flsa_status,
      atWill: c.at_will,
      employmentType: c.employment_type,
      pay: withheld || !c.pay ? null : payRecord(c.pay),
      payWithheld: withheld,
      sourceDocumentId: c.source_document_id,
      rawRow: withheld ? null : c.raw_row,
      classSpecUrl: c.class_spec_url,
      openingsUrl: c.openings_url,
      caveats,
      seriesSlug: null,
      seriesPosition: null,
      level: null,
      lane: null,
      track: null,
      collapsedInto: null,
      attachedBy: null,
      seriesSlugs: [],
    };
    byKey.set(c.key, rec);
    out.classes.push(rec);
    if (!withheld) {
      c.pay_variants.forEach((v, position) => {
        out.variants.push({
          agencySlug: slug,
          classKey: c.key,
          position,
          label: v.label,
          bargainingUnit: v.bargaining_unit,
          sourceDocumentId: v.source_document_id,
          pay: payRecord(v),
          rawRow: v.raw_row,
        });
      });
    }
  }

  if (!series) return;
  if (series.agency !== slug) {
    out.issues.push(`${slug}/series.json is for agency ${series.agency}; series left out`);
    return;
  }

  for (const s of series.series) {
    const keys = s.class_keys.filter((k) => byKey.has(k));
    if (keys.length !== s.class_keys.length) out.issues.push(`${slug} series ${s.slug}: unknown class keys left out`);
    out.series.push({
      agencySlug: slug,
      slug: s.slug,
      name: s.name,
      kind: s.kind,
      key: s.key,
      derivedBy: series.derived_by,
      classKeys: keys,
      careerTypes: [...new Set(s.career_types.map((ct) => ct.career_type))],
    });
    keys.forEach((k, position) => {
      const cls = byKey.get(k);
      const member = s.members.find((m) => m.key === k);
      if (!cls) return;
      cls.seriesSlug = s.slug;
      cls.seriesPosition = position;
      cls.level = member?.level ?? null;
      cls.lane = member?.lane ?? null;
      cls.track = member?.track ?? null;
      cls.collapsedInto = member?.collapsed_into ?? null;
      cls.attachedBy = member?.attached_by ?? null;
      cls.seriesSlugs = [s.slug];
    });
  }

  const held = new Map(
    series.review.edges_to_review.map((e) => [`${e.from_key}>${e.to_key}`, e] as const),
  );
  for (const e of series.edges) {
    if (!byKey.has(e.from_key) || !byKey.has(e.to_key)) {
      out.issues.push(`${slug} edge ${e.from_key} -> ${e.to_key}: unknown class; left out`);
      continue;
    }
    const review = held.get(`${e.from_key}>${e.to_key}`);
    out.edges.push({
      agencySlug: slug,
      fromKey: e.from_key,
      toKey: e.to_key,
      seriesSlug: e.series_slug,
      relation: e.relation,
      requiredYears: e.required_years,
      basisSection: e.basis_section,
      basisText: e.basis_text,
      derivedBy: e.derived_by,
      confidence: e.confidence,
      reviewStatus: e.review_status,
      reason: e.reason,
      heldForReview: review !== undefined,
      reviewNote: review ? `${review.action}: ${review.note}` : null,
      published: true,
    });
  }

  for (const l of series.class_career_types) {
    if (!byKey.has(l.class_key)) {
      out.issues.push(`${slug} career type link ${l.class_key} -> ${l.career_type}: unknown class; left out`);
      continue;
    }
    out.links.push({
      agencySlug: slug,
      classKey: l.class_key,
      careerTypeSlug: l.career_type,
      matchBasis: l.match_basis,
      rule: l.rule,
      reviewStatus: l.reviewed ? "approved" : "unreviewed",
    });
  }
}

function addStarter(out: GovRecords, file: StarterSeriesFile): void {
  const classIndex = new Map(out.classes.map((c) => [`${c.agencySlug}/${c.key}`, c] as const));
  file.starter_series.forEach((s, position) => {
    const agencies: GovStarterAgencyRecord[] = [];
    for (const a of s.agencies) {
      const keys = a.class_keys.filter((k) => classIndex.has(`${a.agency}/${k}`));
      if (keys.length !== a.class_keys.length) out.issues.push(`starter ${s.slug}: unknown ${a.agency} class keys left out`);
      for (const k of keys) {
        const cls = classIndex.get(`${a.agency}/${k}`);
        if (cls && !cls.seriesSlugs.includes(s.slug)) cls.seriesSlugs.push(s.slug);
      }
      if (keys.length > 0) agencies.push({ agency: a.agency, classKeys: keys, seriesSlugs: [...a.series_slugs], edges: a.edges });
    }
    out.starter.push({
      slug: s.slug,
      name: s.name,
      scope: s.scope,
      position,
      agencyCount: s.agency_count,
      ladderAgencyCount: s.ladder_agency_count,
      derivedBy: file.derived_by,
      agencies,
    });
  });
}
