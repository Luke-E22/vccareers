/**
 * Public types and shared copy for City and County careers (docs/public-careers/README.md).
 * No server-only import: components may import the types and the copy constants. The data
 * itself comes from lib/data/gov.ts (server-only).
 *
 * Rules these shapes carry (README "Rules"):
 * - Pay comes only from the agency's own schedule, with its source document, effective date and
 *   status (adopted, proposed, hr_report). Every pay figure here has a `source` next to it.
 * - Classes flagged single_incumbent or court_position never carry an amount: `pay` is null and
 *   `payWithheld` is true. [CONFIRM: show pay for elected and single-incumbent offices?]
 * - Annual figures for hourly part-time, seasonal, per diem, temporary or volunteer classes are
 *   full-time equivalents (`pay.fullTimeEquivalent`); pages lead with the hourly rate.
 * - Every ladder step says how it was derived. Today every edge is inferred from titles and pay.
 */
import type { Caveat, DocumentStatus, EmploymentType, FlsaStatus, PayUnit } from "@/ingest/gov/contract";

export type { Caveat, DocumentStatus, EmploymentType, FlsaStatus, PayUnit };

export type GovPayStatus = DocumentStatus;
export type GovAccess = "auto" | "manual_download" | "records_request";
export type GovAgencyKind = "county" | "city";
/** What a pay date is: the date the pay takes effect, or (when none is printed) the adoption date. */
export type GovPayDateKind = "effective" | "adopted";

/** Where each page lives. */
export const GOV_BASE_PATH = "/directory/government";

export function govAgencyHref(agencySlug: string): string {
  return `${GOV_BASE_PATH}/${agencySlug}`;
}

export function govClassHref(agencySlug: string, classSlug: string): string {
  return `${GOV_BASE_PATH}/${agencySlug}/${classSlug}`;
}

// ---------------------------------------------------------------------------------------------
// Copy (sentence case, plain words, no exclamation points). Pages use these so every page says
// the same thing about the same rule.
// ---------------------------------------------------------------------------------------------

export const GOV_COPY = {
  /** Label on every ladder step whose edge was inferred (basis_section "title_pattern"). */
  ladderInferred: "Typical progression, inferred from job titles and pay",
  /** Label for an approved edge taken from the official minimum qualifications (Phase C). */
  ladderOfficial: "From the official minimum qualifications",
  /** Label for an edge read from official text that no one has reviewed yet (Phase C). */
  ladderPendingReview: "Read from the official job description, not yet reviewed by our team",
  /** One line under every inferred ladder, next to the class spec link. */
  ladderCheckSpec: "Check the official job description for the real requirements.",
  /** In place of the amount for single_incumbent and court_position classes. */
  payWithheld: "Pay for this office is set separately; see the official schedule.",
  /** Extra line for court_position classes. */
  courtPosition: "This is a Superior Court job. The County's salary listing includes it, but the court is part of the state.",
  /** Tag text for pay from a proposed schedule. */
  proposedTag: "Proposed",
  proposedNote: "The agency marks this pay schedule as proposed. It is not adopted yet, so the pay may change.",
  hrReportCounty: "This is the County's payroll salary listing. It is not a Board-adopted pay schedule.",
  // Review finding 8: we do not know whether a council action adopted these tables, so the copy says
  // only what the document is. [CONFIRM: Port Hueneme: council-approved MOA schedules, under which resolutions?]
  hrReportCity: "This is a salary table compiled by the City's HR office. It does not say which council action adopted these rates.",
  /** Label next to an annual figure computed from an hourly rate. */
  fullTimeEquivalent: "full-time equivalent",
  fullTimeEquivalentNote:
    "This job is paid by the hour. The yearly amount assumes full-time hours, so it is not what someone in this job earns in a year.",
  /** In place of the full-time-equivalent note for volunteer classes (hourly rate only, never a yearly figure). */
  volunteerNote:
    "This is a volunteer position. The schedule lists an hourly rate, which may be a stipend, so ask the agency what it pays.",
  belowMinimumWage:
    "The lowest rate listed is below the California minimum wage, so this part of the schedule may be out of date.",
  unavailableManual:
    "This city's website blocks automated downloads, so its pay schedule has to be added by hand. It is not in our catalog yet.",
  unavailableRecords:
    "This city does not post its pay schedule where we can use it, so it has to come through a public records request. It is not in our catalog yet.",
  unavailableAuto: "We do not have this agency's pay schedule in our catalog yet.",
} as const;

/** The plain sentence that goes with a pay status, or null for an adopted schedule. */
export function payStatusNote(status: GovPayStatus, agencyKind: GovAgencyKind): string | null {
  switch (status) {
    case "adopted":
      return null;
    case "proposed":
      return GOV_COPY.proposedNote;
    case "hr_report":
      return agencyKind === "county" ? GOV_COPY.hrReportCounty : GOV_COPY.hrReportCity;
  }
}

// ---------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------

export interface GovSourceDocument {
  /** Unique within the agency (classes.json source_documents[].id). */
  id: string;
  kind: string;
  /** Title as the agency links or prints it (from ingest/gov/agencies.ts), when known. */
  title: string | null;
  /** The agency's own document. Never fetched by the site. */
  url: string;
  accessMethod: string;
  /** When we downloaded it (ISO instant). */
  retrievedAt: string;
  effectiveDate: string | null;
  adoptedDate: string | null;
  adoptionRef: string | null;
  adoptionUrl: string | null;
  status: GovPayStatus;
  /** payStatusNote(status, agency kind). */
  statusNote: string | null;
  sha256: string;
}

export interface GovAgency {
  slug: string;
  name: string;
  kind: GovAgencyKind;
  href: string;
  /** Classes in the catalog (0 when not available). */
  classCount: number;
  /** Classes with a current pay row, as the catalog counts them. */
  withPayCount: number;
  /**
   * Effective date of the main pay schedule (or the one date every class's pay carries), else its
   * adoption date, else null. payAsOfKind says which; null when the dates vary by section.
   */
  payAsOf: string | null;
  payAsOfKind: GovPayDateKind | null;
  /** True when the schedule prints a different effective date per section (Port Hueneme). */
  payDatesVary: boolean;
  /** Earliest and latest effective date of current pay across the classes when the dates vary; else null. */
  payDatesFrom: string | null;
  payDatesTo: string | null;
  /** Status of the main pay schedule; null when the agency is not in the catalog yet. */
  payStatus: GovPayStatus | null;
  payStatusNote: string | null;
  /** The main pay schedule (the document most classes' pay comes from); null when not available. */
  sourceUrl: string | null;
  sourceDocuments: GovSourceDocument[];
  jobsUrl: string;
  classSpecsUrl: string | null;
  hrUrl: string;
  paySchedulePageUrl: string;
  /** Our employer profile for this agency, when one is published. */
  employerSlug: string | null;
  access: GovAccess;
  /** True when the agency's classes are in the catalog. */
  available: boolean;
  /** Plain note: why the agency is not available yet; null when it is. */
  note: string | null;
  seriesCount: number;
}

export interface GovPay {
  /** Lowest and highest amounts in `unit`, exactly as the schedule prints them. */
  min: number;
  max: number;
  unit: PayUnit;
  hoursPerYear: number;
  annualMin: number;
  annualMax: number;
  /** "published": the schedule prints the annual figures; "computed": rate x hours (or x 26, x 12). */
  annualBasis: "computed" | "published";
  steps: number[] | null;
  effectiveFrom: string | null;
  /** The annual figures are rate x hours, not anyone's salary: lead with the hourly rate. */
  fullTimeEquivalent: boolean;
}

export interface GovPayVariant {
  label: string;
  bargainingUnit: string | null;
  pay: GovPay;
  /** The schedule this row comes from (another unit, a future-dated or a prior-year schedule). */
  source: GovSourceDocument;
}

export interface GovClassFlags {
  belowStateMinimumWage: boolean;
  annualIsFullTimeEquivalent: boolean;
  singleIncumbent: boolean;
  courtPosition: boolean;
}

export interface GovRatesOnFile {
  /** How many rates the schedule lists for the class in place of one current rate. */
  count: number;
  /** The earliest date any of them starts, when printed. */
  earliestFrom: string | null;
  /** Every one starts after the date the schedule was read: a future-dated schedule only. */
  futureOnly: boolean;
}

export interface GovClassSummary {
  agencySlug: string;
  agencyName: string;
  /** classes.json key (class code or normalized title). */
  key: string;
  /** slugify(key), unique per agency; the class page URL segment. */
  slug: string;
  href: string;
  title: string;
  classCode: string | null;
  employmentType: EmploymentType;
  confidential: boolean;
  /** Current pay; null when not published or withheld. */
  pay: GovPay | null;
  /** True for single_incumbent and court_position classes: the amount is never returned. */
  payWithheld: boolean;
  /** GOV_COPY.payWithheld when withheld, else null. */
  payWithheldNote: string | null;
  payStatus: GovPayStatus;
  payStatusNote: string | null;
  agencyKind: GovAgencyKind;
  /** pay.effectiveFrom, else the source document's effective date, else its adoption date. */
  payAsOf: string | null;
  /** "effective" for the first two, "adopted" for the adoption date; null with no date. */
  payAsOfKind: GovPayDateKind | null;
  /**
   * When there is no current pay (and it is not withheld) but the schedule lists rates as variants:
   * a future-dated schedule only (Port Hueneme management, from 1/2/2027), or the class listed twice.
   */
  ratesOnFile: GovRatesOnFile | null;
  /** The source document's URL (always shown with the pay). */
  sourceUrl: string;
  caveats: Caveat[];
  flags: GovClassFlags;
  seriesSlug: string | null;
  seriesName: string | null;
  level: string | null;
}

export interface GovLadderEdge {
  fromSlug: string;
  toSlug: string;
  relation: string;
  /** "inferred" for title-and-pay edges; "official" only for approved edges from the minimum qualifications. */
  basis: "inferred" | "official";
  /** GOV_COPY.ladderInferred or GOV_COPY.ladderOfficial. */
  basisLabel: string;
  /** The catalog's basis text, as written by the series builder. */
  basisText: string;
  /** 0..1, how clean the title pattern is. */
  confidence: number;
  /** "proposed" until a person reviews it; never "official" unless "approved". */
  reviewStatus: string;
  official: boolean;
  /** Which pattern produced it, e.g. "level I to II". */
  reason: string | null;
}

export interface GovLadderStep {
  class: GovClassSummary;
  /** 1 = directly before or after this class. */
  depth: number;
  edge: GovLadderEdge;
}

export interface GovLadder {
  /** Lower classes that lead here, nearest first. */
  below: GovLadderStep[];
  /** Higher classes this one leads to, nearest first. */
  above: GovLadderStep[];
  /** True when any step is inferred: show GOV_COPY.ladderCheckSpec with the class spec link. */
  hasInferred: boolean;
}

export interface GovCareerTypeLink {
  careerTypeSlug: string;
  matchBasis: string;
  /** "unreviewed" for every keyword link today. */
  reviewStatus: string;
}

export interface GovJobClass extends GovClassSummary {
  agency: GovAgency;
  rangeCode: string | null;
  bargainingUnit: string | null;
  unionCode: string | null;
  flsaStatus: FlsaStatus | null;
  atWill: boolean | null;
  payVariants: GovPayVariant[];
  source: GovSourceDocument;
  /** Official class spec (a plain link; never fetched). Null when the agency publishes none. */
  classSpecUrl: string | null;
  /** Openings search on the agency's job board (a plain link; never fetched). */
  openingsUrl: string | null;
  careerTypes: GovCareerTypeLink[];
  ladder: GovLadder;
  /** Plain sentences the page must show for this class's caveats, in order. */
  notes: string[];
}

export interface GovSeriesClass extends GovClassSummary {
  lane: "staff" | "supervisory" | null;
  track: string | null;
  /** The class this confidential or FLSA duplicate was merged into, when it is one. */
  collapsedInto: string | null;
}

export interface GovSeries {
  agencySlug: string;
  slug: string;
  name: string;
  kind: string;
  /** Lowest pay first (the catalog order); classes without comparable pay last. */
  classes: GovSeriesClass[];
  /** Visible edges inside the series. */
  edges: GovLadderEdge[];
  careerTypes: string[];
}

export interface GovPayRange {
  annualMin: number;
  annualMax: number;
  /** Some member classes are hourly full-time equivalents. */
  includesFullTimeEquivalent: boolean;
}

export interface GovStarterAgency {
  agencySlug: string;
  agencyName: string;
  classes: GovClassSummary[];
  seriesSlugs: string[];
  edgeCount: number;
  /** Over member classes with visible pay; null when none has any. */
  payRange: GovPayRange | null;
}

export interface GovStarterSeries {
  slug: string;
  name: string;
  scope: string;
  agencyCount: number;
  ladderAgencyCount: number;
  agencies: GovStarterAgency[];
}

export interface GovSearchParams {
  q?: string;
  /** Agency slug. */
  agency?: string;
  /** Annual pay: classes whose top of range reaches this. Withheld and unpaid classes never match. */
  minPay?: number;
  /** An agency series slug or a starter series slug (a class matches either). */
  series?: string;
  /**
   * One of `agency`'s own series (job families) only, in the family's order, lowest pay first: the
   * agency page links each family here. Ignored without `agency`. Unlike `series`, a starter series
   * with the same slug never matches.
   */
  family?: string;
  page?: number;
  perPage?: number;
}

export interface GovSearchResult {
  items: GovClassSummary[];
  total: number;
  page: number;
  perPage: number;
}
