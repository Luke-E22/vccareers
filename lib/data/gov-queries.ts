/**
 * Pure queries over City and County career records (gov-model.ts). lib/data/gov.ts calls these
 * in both modes: on records built from data/public/* (seed mode) and on records read from the
 * gov_* tables (Supabase mode), so pages see the same answers either way.
 */
import { pageWindow } from "./shared";
import {
  matchesTerms,
  searchTermSets,
  searchText,
  words,
  type GovAgencyRecord,
  type GovCareerTypeLinkRecord,
  type GovClassRecord,
  type GovEdgeRecord,
  type GovPayRecord,
  type GovPayVariantRecord,
  type GovRecords,
  type GovSeriesRecord,
  type GovSourceDocumentRecord,
} from "./gov-model";
import {
  GOV_COPY,
  govAgencyHref,
  govClassHref,
  payStatusNote,
  type Caveat,
  type GovAgency,
  type GovCareerTypeLink,
  type GovClassSummary,
  type GovJobClass,
  type GovLadder,
  type GovLadderEdge,
  type GovLadderStep,
  type GovPay,
  type GovPayDateKind,
  type GovPayRange,
  type GovRatesOnFile,
  type GovSearchParams,
  type GovSearchResult,
  type GovSeries,
  type GovSeriesClass,
  type GovSourceDocument,
  type GovStarterSeries,
} from "./gov-types";

/** Same shape as PublicJobMatch in gov.ts (kept there, unchanged, for Phase 3 pages). */
export interface PublicJobRow {
  agencySlug: string;
  agencyName: string;
  classKey: string;
  title: string;
  annualMin: number | null;
  annualMax: number | null;
  payAsOf: string | null;
  href: string;
  careerTypeSlug: string;
}

export const DEFAULT_PUBLIC_JOBS_LIMIT = 8;
export const MAX_PUBLIC_JOBS_LIMIT = 50;
/** How far a ladder walks from a class, each way. */
export const LADDER_MAX_DEPTH = 6;
export const LADDER_MAX_STEPS = 10;

// ---------------------------------------------------------------------------------------------
// Index
// ---------------------------------------------------------------------------------------------

export interface GovCatalog {
  records: GovRecords;
  agencies: GovAgencyRecord[];
  agencyBySlug: Map<string, GovAgencyRecord>;
  docByKey: Map<string, GovSourceDocumentRecord>;
  docsByAgency: Map<string, GovSourceDocumentRecord[]>;
  classByKey: Map<string, GovClassRecord>;
  classBySlug: Map<string, GovClassRecord>;
  classesByAgency: Map<string, GovClassRecord[]>;
  /** Every class, in search order. */
  sortedClasses: GovClassRecord[];
  haystack: Map<GovClassRecord, string>;
  variantsByClass: Map<string, GovPayVariantRecord[]>;
  seriesByAgency: Map<string, GovSeriesRecord[]>;
  seriesByKey: Map<string, GovSeriesRecord>;
  /** Visible edges only, by the class key on each end. */
  edgesFrom: Map<string, GovEdgeRecord[]>;
  edgesTo: Map<string, GovEdgeRecord[]>;
  linksByClass: Map<string, GovCareerTypeLinkRecord[]>;
  linksByCareerType: Map<string, GovCareerTypeLinkRecord[]>;
}

const k = (agency: string, id: string) => `${agency}/${id}`;

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** An edge is shown only when it is published, not held for review and not rejected. */
export function isVisibleEdge(e: Pick<GovEdgeRecord, "published" | "heldForReview" | "reviewStatus">): boolean {
  return e.published && !e.heldForReview && e.reviewStatus !== "rejected";
}

export function isVisibleLink(l: Pick<GovCareerTypeLinkRecord, "reviewStatus">): boolean {
  return l.reviewStatus !== "rejected";
}

export function indexGovRecords(records: GovRecords): GovCatalog {
  const agencies = [...records.agencies].sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  const cat: GovCatalog = {
    records,
    agencies,
    agencyBySlug: new Map(agencies.map((a) => [a.slug, a])),
    docByKey: new Map(),
    docsByAgency: new Map(),
    classByKey: new Map(),
    classBySlug: new Map(),
    classesByAgency: new Map(),
    sortedClasses: [],
    haystack: new Map(),
    variantsByClass: new Map(),
    seriesByAgency: new Map(),
    seriesByKey: new Map(),
    edgesFrom: new Map(),
    edgesTo: new Map(),
    linksByClass: new Map(),
    linksByCareerType: new Map(),
  };
  // Canonical orders throughout, so records from the files and from the database (row order by
  // uuid) give identical answers.
  const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const d of [...records.documents].sort((a, b) => byText(a.agencySlug, b.agencySlug) || byText(a.id, b.id))) {
    cat.docByKey.set(k(d.agencySlug, d.id), d);
    push(cat.docsByAgency, d.agencySlug, d);
  }
  const order = new Map(agencies.map((a) => [a.slug, a.sortOrder]));
  const sortKey = new Map<GovClassRecord, string>();
  for (const c of records.classes) {
    if (!cat.agencyBySlug.has(c.agencySlug)) continue;
    cat.classByKey.set(k(c.agencySlug, c.key), c);
    cat.classBySlug.set(k(c.agencySlug, c.slug), c);
    push(cat.classesByAgency, c.agencySlug, c);
    cat.haystack.set(c, searchText(c.title, c.titleNormalized));
    sortKey.set(c, words(c.title).join(" "));
    cat.sortedClasses.push(c);
  }
  cat.sortedClasses.sort((a, b) => {
    const ta = sortKey.get(a) ?? "";
    const tb = sortKey.get(b) ?? "";
    if (ta !== tb) return ta < tb ? -1 : 1;
    const oa = order.get(a.agencySlug) ?? 0;
    const ob = order.get(b.agencySlug) ?? 0;
    if (oa !== ob) return oa - ob;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });
  for (const v of [...records.variants].sort((a, b) => a.position - b.position)) push(cat.variantsByClass, k(v.agencySlug, v.classKey), v);
  for (const s of records.series) {
    push(cat.seriesByAgency, s.agencySlug, s);
    cat.seriesByKey.set(k(s.agencySlug, s.slug), s);
  }
  for (const list of cat.seriesByAgency.values()) list.sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  const edges = [...records.edges].sort(
    (a, b) => byText(a.agencySlug, b.agencySlug) || byText(a.fromKey, b.fromKey) || byText(a.toKey, b.toKey),
  );
  for (const e of edges) {
    if (!isVisibleEdge(e)) continue;
    if (!cat.classByKey.has(k(e.agencySlug, e.fromKey)) || !cat.classByKey.has(k(e.agencySlug, e.toKey))) continue;
    push(cat.edgesFrom, k(e.agencySlug, e.fromKey), e);
    push(cat.edgesTo, k(e.agencySlug, e.toKey), e);
  }
  const links = [...records.links].sort(
    (a, b) => byText(a.agencySlug, b.agencySlug) || byText(a.classKey, b.classKey) || byText(a.careerTypeSlug, b.careerTypeSlug),
  );
  for (const l of links) {
    if (!isVisibleLink(l) || !cat.classByKey.has(k(l.agencySlug, l.classKey))) continue;
    push(cat.linksByClass, k(l.agencySlug, l.classKey), l);
    push(cat.linksByCareerType, l.careerTypeSlug, l);
  }
  return cat;
}

// ---------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------

function toSourceDocument(d: GovSourceDocumentRecord, agency: GovAgencyRecord | undefined): GovSourceDocument {
  return {
    id: d.id,
    kind: d.kind,
    title: d.title,
    url: d.url,
    accessMethod: d.accessMethod,
    retrievedAt: d.retrievedAt,
    effectiveDate: d.effectiveDate,
    adoptedDate: d.adoptedDate,
    adoptionRef: d.adoptionRef,
    adoptionUrl: d.adoptionUrl,
    status: d.status,
    statusNote: payStatusNote(d.status, agency?.kind ?? "city"),
    sha256: d.sha256,
  };
}

/** The document most of the agency's classes take their pay from (first listed on a tie). */
function mainDocument(cat: GovCatalog, agencySlug: string): GovSourceDocumentRecord | null {
  const docs = cat.docsByAgency.get(agencySlug) ?? [];
  if (docs.length === 0) return null;
  const counts = new Map<string, number>();
  for (const c of cat.classesByAgency.get(agencySlug) ?? []) counts.set(c.sourceDocumentId, (counts.get(c.sourceDocumentId) ?? 0) + 1);
  let best = docs[0]!;
  for (const d of docs) if ((counts.get(d.id) ?? 0) > (counts.get(best.id) ?? 0)) best = d;
  return best;
}

interface AgencyPayDates {
  asOf: string | null;
  kind: GovPayDateKind | null;
  vary: boolean;
  from: string | null;
  to: string | null;
}

/**
 * The main schedule's date: its printed effective date; else the one effective date every class's
 * current pay carries; else, when the classes carry several (Port Hueneme prints one per section),
 * "dates vary" with the earliest and latest; else the adoption date (Moorpark); else none.
 */
function agencyPayDates(cat: GovCatalog, agencySlug: string, doc: GovSourceDocumentRecord): AgencyPayDates {
  const none: AgencyPayDates = { asOf: null, kind: null, vary: false, from: null, to: null };
  if (doc.effectiveDate) return { ...none, asOf: doc.effectiveDate, kind: "effective" };
  const dates = [
    ...new Set(
      (cat.classesByAgency.get(agencySlug) ?? [])
        .filter((c) => c.sourceDocumentId === doc.id && c.pay?.effectiveFrom)
        .map((c) => c.pay!.effectiveFrom!),
    ),
  ].sort();
  if (dates.length > 1) return { ...none, vary: true, from: dates[0]!, to: dates[dates.length - 1]! };
  if (dates.length === 1) return { ...none, asOf: dates[0]!, kind: "effective" };
  if (doc.adoptedDate) return { ...none, asOf: doc.adoptedDate, kind: "adopted" };
  return none;
}

export function toAgency(cat: GovCatalog, a: GovAgencyRecord): GovAgency {
  const doc = a.available ? mainDocument(cat, a.slug) : null;
  const dates = doc ? agencyPayDates(cat, a.slug, doc) : null;
  return {
    slug: a.slug,
    name: a.name,
    kind: a.kind,
    href: govAgencyHref(a.slug),
    classCount: a.available ? a.classCount : 0,
    withPayCount: a.available ? a.withPayCount : 0,
    payAsOf: dates?.asOf ?? null,
    payAsOfKind: dates?.kind ?? null,
    payDatesVary: dates?.vary ?? false,
    payDatesFrom: dates?.from ?? null,
    payDatesTo: dates?.to ?? null,
    payStatus: doc?.status ?? null,
    payStatusNote: doc ? payStatusNote(doc.status, a.kind) : null,
    sourceUrl: doc?.url ?? null,
    sourceDocuments: a.available ? (cat.docsByAgency.get(a.slug) ?? []).map((d) => toSourceDocument(d, a)) : [],
    jobsUrl: a.jobsUrl,
    classSpecsUrl: a.classSpecsUrl,
    hrUrl: a.hrUrl,
    paySchedulePageUrl: a.paySchedulePageUrl,
    employerSlug: a.employerSlug,
    access: a.access,
    available: a.available,
    note: a.available ? null : a.unavailableNote,
    seriesCount: a.available ? (cat.seriesByAgency.get(a.slug) ?? []).length : 0,
  };
}

function toPay(p: GovPayRecord, caveats: readonly Caveat[]): GovPay {
  return {
    min: p.min,
    max: p.max,
    unit: p.unit,
    hoursPerYear: p.hoursPerYear,
    annualMin: p.annualMin,
    annualMax: p.annualMax,
    annualBasis: p.annualBasis,
    steps: p.steps ? [...p.steps] : null,
    effectiveFrom: p.effectiveFrom,
    fullTimeEquivalent: caveats.includes("annual_is_full_time_equivalent"),
  };
}

function docOf(cat: GovCatalog, c: Pick<GovClassRecord, "agencySlug" | "sourceDocumentId">): GovSourceDocumentRecord | undefined {
  return cat.docByKey.get(k(c.agencySlug, c.sourceDocumentId));
}

function classPayAsOf(c: GovClassRecord, doc: GovSourceDocumentRecord | undefined): string | null {
  return c.pay?.effectiveFrom ?? doc?.effectiveDate ?? doc?.adoptedDate ?? null;
}

function classPayAsOfKind(c: GovClassRecord, doc: GovSourceDocumentRecord | undefined): GovPayDateKind | null {
  if (c.pay?.effectiveFrom ?? doc?.effectiveDate) return "effective";
  return doc?.adoptedDate ? "adopted" : null;
}

/** Rates the schedule lists for a class with no current pay (never for a withheld class). */
function ratesOnFile(cat: GovCatalog, c: GovClassRecord, doc: GovSourceDocumentRecord | undefined): GovRatesOnFile | null {
  if (c.payWithheld || c.pay) return null;
  const variants = cat.variantsByClass.get(k(c.agencySlug, c.key)) ?? [];
  if (variants.length === 0) return null;
  const dates = variants.map((v) => v.pay.effectiveFrom).filter((d): d is string => d !== null).sort();
  const readOn = doc ? doc.retrievedAt.slice(0, 10) : null;
  const futureOnly = readOn !== null && dates.length === variants.length && dates.every((d) => d > readOn);
  return { count: variants.length, earliestFrom: dates[0] ?? null, futureOnly };
}

export function toClassSummary(cat: GovCatalog, c: GovClassRecord): GovClassSummary {
  const agency = cat.agencyBySlug.get(c.agencySlug);
  const doc = docOf(cat, c);
  const series = c.seriesSlug ? cat.seriesByKey.get(k(c.agencySlug, c.seriesSlug)) : undefined;
  const status = doc?.status ?? "hr_report";
  return {
    agencySlug: c.agencySlug,
    agencyName: agency?.name ?? c.agencySlug,
    key: c.key,
    slug: c.slug,
    href: govClassHref(c.agencySlug, c.slug),
    title: c.title,
    classCode: c.classCode,
    employmentType: c.employmentType,
    confidential: c.confidential,
    pay: c.payWithheld || !c.pay ? null : toPay(c.pay, c.caveats),
    payWithheld: c.payWithheld,
    payWithheldNote: c.payWithheld ? GOV_COPY.payWithheld : null,
    payStatus: status,
    payStatusNote: payStatusNote(status, agency?.kind ?? "city"),
    agencyKind: agency?.kind ?? "city",
    payAsOf: classPayAsOf(c, doc),
    payAsOfKind: classPayAsOfKind(c, doc),
    ratesOnFile: ratesOnFile(cat, c, doc),
    sourceUrl: doc?.url ?? agency?.paySchedulePageUrl ?? "",
    caveats: [...c.caveats],
    flags: {
      belowStateMinimumWage: c.caveats.includes("below_state_minimum_wage"),
      annualIsFullTimeEquivalent: c.caveats.includes("annual_is_full_time_equivalent"),
      singleIncumbent: c.caveats.includes("single_incumbent"),
      courtPosition: c.caveats.includes("court_position"),
    },
    seriesSlug: c.seriesSlug,
    seriesName: series?.name ?? null,
    level: c.level,
  };
}

export function toLadderEdge(cat: GovCatalog, e: GovEdgeRecord): GovLadderEdge {
  const from = cat.classByKey.get(k(e.agencySlug, e.fromKey));
  const to = cat.classByKey.get(k(e.agencySlug, e.toKey));
  const inferred = e.basisSection === "title_pattern";
  const official = !inferred && e.reviewStatus === "approved";
  return {
    fromSlug: from?.slug ?? e.fromKey,
    toSlug: to?.slug ?? e.toKey,
    relation: e.relation,
    basis: official ? "official" : "inferred",
    basisLabel: inferred ? GOV_COPY.ladderInferred : official ? GOV_COPY.ladderOfficial : GOV_COPY.ladderPendingReview,
    basisText: e.basisText,
    confidence: e.confidence,
    reviewStatus: e.reviewStatus,
    official,
    reason: e.reason,
  };
}

function payOrder(c: GovClassRecord): number {
  return c.pay && !c.payWithheld ? c.pay.annualMax : Number.POSITIVE_INFINITY;
}

/** Breadth-first from a class: depth 1 first; within a depth, the closest pay first. */
function walk(cat: GovCatalog, start: GovClassRecord, dir: "below" | "above"): GovLadderStep[] {
  const seen = new Set<string>([k(start.agencySlug, start.key)]);
  const steps: GovLadderStep[] = [];
  let frontier: GovClassRecord[] = [start];
  for (let depth = 1; depth <= LADDER_MAX_DEPTH && frontier.length > 0; depth++) {
    const layer: { cls: GovClassRecord; edge: GovEdgeRecord }[] = [];
    for (const node of frontier) {
      const edges = (dir === "above" ? cat.edgesFrom : cat.edgesTo).get(k(node.agencySlug, node.key)) ?? [];
      for (const e of edges) {
        const other = cat.classByKey.get(k(e.agencySlug, dir === "above" ? e.toKey : e.fromKey));
        if (!other) continue;
        const id = k(other.agencySlug, other.key);
        if (seen.has(id)) continue;
        seen.add(id);
        layer.push({ cls: other, edge: e });
      }
    }
    layer.sort((a, b) => {
      const pa = payOrder(a.cls);
      const pb = payOrder(b.cls);
      if (pa !== pb) {
        if (!Number.isFinite(pa)) return 1;
        if (!Number.isFinite(pb)) return -1;
        return dir === "above" ? pa - pb : pb - pa;
      }
      return a.cls.key < b.cls.key ? -1 : 1;
    });
    for (const { cls, edge } of layer) steps.push({ class: toClassSummary(cat, cls), depth, edge: toLadderEdge(cat, edge) });
    frontier = layer.map((x) => x.cls);
  }
  return steps.slice(0, LADDER_MAX_STEPS);
}

export function ladderFor(cat: GovCatalog, c: GovClassRecord): GovLadder {
  const below = walk(cat, c, "below");
  const above = walk(cat, c, "above");
  return { below, above, hasInferred: [...below, ...above].some((s) => !s.edge.official) };
}

function classNotes(c: GovClassRecord, doc: GovSourceDocumentRecord | undefined, agency: GovAgencyRecord | undefined): string[] {
  const notes: string[] = [];
  if (c.payWithheld) notes.push(GOV_COPY.payWithheld);
  if (c.caveats.includes("court_position")) notes.push(GOV_COPY.courtPosition);
  const status = doc ? payStatusNote(doc.status, agency?.kind ?? "city") : null;
  if (status) notes.push(status);
  // A volunteer class shows its hourly rate only (no yearly figure), so it gets its own note.
  if (!c.payWithheld && c.employmentType === "volunteer" && c.pay) notes.push(GOV_COPY.volunteerNote);
  else if (!c.payWithheld && c.caveats.includes("annual_is_full_time_equivalent")) notes.push(GOV_COPY.fullTimeEquivalentNote);
  if (!c.payWithheld && c.caveats.includes("below_state_minimum_wage")) notes.push(GOV_COPY.belowMinimumWage);
  return notes;
}

// ---------------------------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------------------------

export function queryAgencies(cat: GovCatalog): GovAgency[] {
  return cat.agencies.map((a) => toAgency(cat, a));
}

export function queryAgency(cat: GovCatalog, slug: string): GovAgency | null {
  const a = cat.agencyBySlug.get(slug);
  return a ? toAgency(cat, a) : null;
}

export function querySeries(cat: GovCatalog, agencySlug: string): GovSeries[] {
  const agency = cat.agencyBySlug.get(agencySlug);
  if (!agency?.available) return [];
  return (cat.seriesByAgency.get(agencySlug) ?? []).map((s) => {
    const members = new Set(s.classKeys);
    const classes: GovSeriesClass[] = s.classKeys
      .map((key) => cat.classByKey.get(k(agencySlug, key)))
      .filter((c): c is GovClassRecord => c !== undefined)
      .map((c) => ({ ...toClassSummary(cat, c), lane: c.lane, track: c.track, collapsedInto: c.collapsedInto }));
    const edges = s.classKeys
      .flatMap((key) => cat.edgesFrom.get(k(agencySlug, key)) ?? [])
      .filter((e) => members.has(e.toKey))
      .map((e) => toLadderEdge(cat, e));
    return { agencySlug, slug: s.slug, name: s.name, kind: s.kind, classes, edges, careerTypes: [...s.careerTypes] };
  });
}

function payRange(classes: readonly GovClassSummary[]): GovPayRange | null {
  const paid = classes.filter((c) => c.pay !== null);
  if (paid.length === 0) return null;
  return {
    annualMin: Math.min(...paid.map((c) => c.pay!.annualMin)),
    annualMax: Math.max(...paid.map((c) => c.pay!.annualMax)),
    includesFullTimeEquivalent: paid.some((c) => c.pay!.fullTimeEquivalent),
  };
}

export function queryStarterSeries(cat: GovCatalog): GovStarterSeries[] {
  return [...cat.records.starter]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      slug: s.slug,
      name: s.name,
      scope: s.scope,
      agencyCount: s.agencyCount,
      ladderAgencyCount: s.ladderAgencyCount,
      agencies: s.agencies
        .filter((a) => cat.agencyBySlug.get(a.agency)?.available)
        .sort((a, b) => (cat.agencyBySlug.get(a.agency)?.sortOrder ?? 0) - (cat.agencyBySlug.get(b.agency)?.sortOrder ?? 0))
        .map((a) => {
          const classes = a.classKeys
            .map((key) => cat.classByKey.get(k(a.agency, key)))
            .filter((c): c is GovClassRecord => c !== undefined)
            .map((c) => toClassSummary(cat, c));
          return {
            agencySlug: a.agency,
            agencyName: cat.agencyBySlug.get(a.agency)?.name ?? a.agency,
            classes,
            seriesSlugs: [...a.seriesSlugs],
            edgeCount: a.edges,
            payRange: payRange(classes),
          };
        }),
    }));
}

export function queryJobClass(cat: GovCatalog, agencySlug: string, classSlug: string): GovJobClass | null {
  const agency = cat.agencyBySlug.get(agencySlug);
  const c = cat.classBySlug.get(k(agencySlug, classSlug));
  if (!agency?.available || !c) return null;
  const doc = docOf(cat, c);
  if (!doc) return null;
  const summary = toClassSummary(cat, c);
  const variants = c.payWithheld ? [] : (cat.variantsByClass.get(k(agencySlug, c.key)) ?? []);
  const careerTypes: GovCareerTypeLink[] = (cat.linksByClass.get(k(agencySlug, c.key)) ?? []).map((l) => ({
    careerTypeSlug: l.careerTypeSlug,
    matchBasis: l.matchBasis,
    reviewStatus: l.reviewStatus,
  }));
  return {
    ...summary,
    agency: toAgency(cat, agency),
    rangeCode: c.rangeCode,
    bargainingUnit: c.bargainingUnit,
    unionCode: c.unionCode,
    flsaStatus: c.flsaStatus,
    atWill: c.atWill,
    payVariants: variants
      .map((v) => {
        const vdoc = cat.docByKey.get(k(agencySlug, v.sourceDocumentId));
        return vdoc
          ? { label: v.label, bargainingUnit: v.bargainingUnit, pay: toPay(v.pay, c.caveats), source: toSourceDocument(vdoc, agency) }
          : null;
      })
      .filter((v): v is NonNullable<typeof v> => v !== null),
    source: toSourceDocument(doc, agency),
    classSpecUrl: c.classSpecUrl,
    openingsUrl: c.openingsUrl,
    careerTypes,
    ladder: ladderFor(cat, c),
    notes: classNotes(c, doc, agency),
  };
}

/** Every class at one available agency, A to Z (the search order); [] for an unknown or unavailable agency. */
export function queryAgencyClasses(cat: GovCatalog, agencySlug: string): GovClassSummary[] {
  if (!cat.agencyBySlug.get(agencySlug)?.available) return [];
  return cat.sortedClasses.filter((c) => c.agencySlug === agencySlug).map((c) => toClassSummary(cat, c));
}

export function searchClasses(cat: GovCatalog, params: GovSearchParams = {}): GovSearchResult {
  const w = pageWindow(params.page, params.perPage);
  const sets = searchTermSets(params.q);
  const minPay = typeof params.minPay === "number" && Number.isFinite(params.minPay) && params.minPay > 0 ? params.minPay : null;
  const agency = params.agency?.trim() || null;
  const series = params.series?.trim() || null;
  const family = (agency && params.family?.trim()) || null;
  const hits = cat.sortedClasses.filter((c) => {
    if (agency && c.agencySlug !== agency) return false;
    if (!cat.agencyBySlug.get(c.agencySlug)?.available) return false;
    if (series && !c.seriesSlugs.includes(series)) return false;
    if (family && c.seriesSlug !== family) return false;
    if (minPay !== null && (c.payWithheld || !c.pay || c.pay.annualMax < minPay)) return false;
    return matchesTerms(cat.haystack.get(c) ?? "", sets);
  });
  // One agency's own job family (the agency page links each family here): the family's order,
  // lowest pay first, like the ladder.
  if (family) hits.sort((a, b) => (a.seriesPosition ?? 0) - (b.seriesPosition ?? 0));
  return {
    items: hits.slice(w.from, w.to + 1).map((c) => toClassSummary(cat, c)),
    total: hits.length,
    page: w.page,
    perPage: w.perPage,
  };
}

// ---------------------------------------------------------------------------------------------
// Public jobs for career types (career type pages, quiz results)
// ---------------------------------------------------------------------------------------------

/**
 * Classes that can be summarized in one PublicJobMatch row. PublicJobMatch has no field for a
 * pay label, so classes whose pay needs one on every display are left out here (they still show
 * on their own class pages, with the label):
 * - single_incumbent, court_position: the amount is withheld (rule).
 * - annual_is_full_time_equivalent: the annual figure is not a salary without its label.
 * - below_state_minimum_wage: needs its caveat.
 * - pay from a proposed schedule: needs the "Proposed" label.
 * - no current pay (Port Hueneme's management classes, whose only rate starts 1/2/2027): a row
 *   would say "Pay not published", which the class page explains better (review finding 12).
 */
export function isPublicJobEligible(cat: GovCatalog, c: GovClassRecord): boolean {
  if (c.payWithheld || !c.pay) return false;
  if (c.caveats.some((x) => x === "single_incumbent" || x === "court_position" || x === "annual_is_full_time_equivalent" || x === "below_state_minimum_wage")) {
    return false;
  }
  return docOf(cat, c)?.status !== "proposed";
}

/**
 * Entry points first: classes with pay, real classes before confidential or FLSA duplicates, the
 * lowest level in its series, the longer ladder (a larger series), then lower pay.
 */
function entryRank(cat: GovCatalog, c: GovClassRecord): [number, number, number, number, number] {
  const seriesSize = c.seriesSlug ? (cat.seriesByKey.get(k(c.agencySlug, c.seriesSlug))?.classKeys.length ?? 0) : 0;
  return [
    c.pay ? 0 : 1,
    c.collapsedInto || c.confidential ? 1 : 0,
    c.seriesPosition ?? 0,
    -seriesSize,
    c.pay?.annualMin ?? Number.POSITIVE_INFINITY,
  ];
}

function compareRank(cat: GovCatalog, a: GovClassRecord, b: GovClassRecord): number {
  const ra = entryRank(cat, a);
  const rb = entryRank(cat, b);
  for (let i = 0; i < ra.length; i++) {
    const d = (ra[i] ?? 0) - (rb[i] ?? 0);
    if (d !== 0 && !Number.isNaN(d)) return d;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

export function publicJobsForCareerTypes(
  cat: GovCatalog,
  careerTypeSlugs: readonly string[],
  opts: { limit?: number } = {},
): PublicJobRow[] {
  const slugs = [...new Set(careerTypeSlugs.map((s) => s.trim()).filter(Boolean))];
  if (slugs.length === 0) return [];
  const raw = opts.limit ?? DEFAULT_PUBLIC_JOBS_LIMIT;
  const limit = Math.min(MAX_PUBLIC_JOBS_LIMIT, Math.max(1, Number.isFinite(raw) ? Math.floor(raw) : DEFAULT_PUBLIC_JOBS_LIMIT));

  // Per career type, per agency (registry order): eligible classes, best entry point first.
  const groups: { careerType: string; byAgency: GovClassRecord[][] }[] = slugs.map((careerType) => {
    const byAgency = new Map<string, GovClassRecord[]>();
    for (const l of cat.linksByCareerType.get(careerType) ?? []) {
      const c = cat.classByKey.get(k(l.agencySlug, l.classKey));
      if (!c || !cat.agencyBySlug.get(c.agencySlug)?.available || !isPublicJobEligible(cat, c)) continue;
      push(byAgency, c.agencySlug, c);
    }
    const lists = cat.agencies
      .map((a) => byAgency.get(a.slug))
      .filter((l): l is GovClassRecord[] => l !== undefined)
      .map((l) => [...l].sort((a, b) => compareRank(cat, a, b)));
    return { careerType, byAgency: lists };
  });

  // Each career type's queue is a round robin over agencies: the best entry point at each agency,
  // then the second best, and so on. The queues are then interleaved one row per career type in
  // turn, so on a quiz result with three career types the first one does not take every row
  // (review finding 13).
  const queues = groups.map((g) => {
    const queue: GovClassRecord[] = [];
    const deepest = Math.max(0, ...g.byAgency.map((l) => l.length));
    for (let round = 0; round < deepest; round++) {
      for (const list of g.byAgency) {
        const c = list[round];
        if (c) queue.push(c);
      }
    }
    return { careerType: g.careerType, queue, next: 0 };
  });

  const out: PublicJobRow[] = [];
  const used = new Set<string>();
  while (out.length < limit) {
    let added = false;
    for (const q of queues) {
      if (out.length >= limit) break;
      while (q.next < q.queue.length) {
        const c = q.queue[q.next++]!;
        const id = k(c.agencySlug, c.key);
        if (used.has(id)) continue;
        used.add(id);
        const doc = docOf(cat, c);
        out.push({
          agencySlug: c.agencySlug,
          agencyName: cat.agencyBySlug.get(c.agencySlug)?.name ?? c.agencySlug,
          classKey: c.key,
          title: c.title,
          annualMin: c.pay?.annualMin ?? null,
          annualMax: c.pay?.annualMax ?? null,
          payAsOf: c.pay ? classPayAsOf(c, doc) : null,
          href: govClassHref(c.agencySlug, c.slug),
          careerTypeSlug: q.careerType,
        });
        added = true;
        break;
      }
    }
    if (!added) break;
  }
  return out;
}
