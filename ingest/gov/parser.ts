/**
 * The interface every agency parser implements, plus builders that keep parsers short and honest.
 *
 * A parser lives in ingest/gov/parsers/<agency>.ts, exports a GovParser, and is listed in
 * ingest/gov/parsers/index.ts. run.ts gives it a ParserContext, validates what it returns against
 * contract.ts and writes data/public/<agency>/classes.json.
 */
import { classSpecUrl, getDocument, openingsUrl, type AgencyEntry } from "./agencies";
import type { Caveat, DocumentStatus, EmploymentType, FlsaStatus, GovClass, Pay, PayVariant, SourceDocument } from "./contract";
import type { FetchedSource, InboxFile } from "./fetch";
import { parseTitle, slugify } from "./normalize";

export interface ParserContext {
  agency: AgencyEntry;
  /** Run time; use for anything time-stamped so a run is consistent. */
  now: Date;
  /** --refresh was passed: fetch() downloads again instead of using the cache. */
  refresh: boolean;
  /** fetchSource bound to this agency (registry `auto` documents only). */
  fetch(url: string): Promise<FetchedSource>;
  /** Files in data/public/inbox/<agency>/ (manual downloads). */
  inbox(): Promise<InboxFile[]>;
  log(message: string): void;
}

export interface ParseResult {
  source_documents: SourceDocument[];
  classes: GovClass[];
  /** Source rows seen but not turned into a class (headers and footers excluded). */
  skipped: number;
  /** Questions for a human; every skipped row and every null value should have one. */
  confirm: string[];
}

export interface GovParser {
  /** Agency slug from agencies.ts. */
  agency: string;
  /** For example "county-of-ventura-classsalary". */
  name: string;
  /** Semver; bump when output changes. */
  version: string;
  parse(ctx: ParserContext): Promise<ParseResult>;
}

/** Thrown when a manual-download or records-request agency has nothing in its inbox yet. */
export class MissingInputError extends Error {
  constructor(
    readonly agency: string,
    message: string,
  ) {
    super(message);
    this.name = "MissingInputError";
  }
}

// ---------------------------------------------------------------------------
// Source documents
// ---------------------------------------------------------------------------

export interface DocumentFacts {
  /** As printed in the document (ISO date), else null. */
  effective_date: string | null;
  adopted_date: string | null;
  adoption_ref: string | null;
  adoption_url: string | null;
  status: DocumentStatus;
  notes: string;
}

/**
 * A SourceDocument for a registry document, from what was actually retrieved: a FetchedSource
 * (auto) or an InboxFile (manual upload; retrieved_at is the file's modification time). The facts
 * must come from the document's own text.
 */
export function sourceDocument(agency: AgencyEntry, documentId: string, retrieved: FetchedSource | InboxFile, facts: DocumentFacts): SourceDocument {
  const spec = getDocument(agency, documentId);
  if (!spec.url) throw new Error(`${agency.slug}/${documentId} has no URL in the registry; add the URL the file came from first`);
  const isFetched = "retrieved_at" in retrieved;
  return {
    id: spec.id,
    kind: spec.kind,
    url: spec.url,
    access_method: isFetched ? "auto" : spec.access_method === "records_request" ? "records_request" : "manual_upload",
    retrieved_at: isFetched ? retrieved.retrieved_at : retrieved.modified_at,
    sha256: retrieved.sha256,
    bytes: retrieved.bytes,
    ...facts,
  };
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export interface ClassInput {
  /** The title exactly as the source prints it. */
  title: string;
  class_code?: string | null;
  range_code?: string | null;
  bargaining_unit?: string | null;
  union_code?: string | null;
  flsa_status?: FlsaStatus | null;
  at_will?: boolean | null;
  employment_type?: EmploymentType;
  /** Disambiguates two rows with the same code or title (another unit): appended as "--<suffix>". */
  key_suffix?: string | null;
  pay: Pay | null;
  pay_variants?: PayVariant[];
  source_document_id: string;
  raw_row: string;
  /** Extra acronyms to keep upper case when title-casing an ALL CAPS title. */
  extra_acronyms?: Iterable<string>;
  /** Caveats only the parser can know (an "HOURLY RATED POSITIONS" heading, an elected office); caveats.ts adds the rest. */
  caveats?: Iterable<Caveat>;
}

/** Sorted, unique caveats (the contract requires that order). */
export function sortCaveats(list: Iterable<Caveat>): Caveat[] {
  return [...new Set(list)].sort();
}

/**
 * The stable class key: the class code when there is one, else the normalized title; "--c" for a
 * confidential duplicate keyed by title; "--<suffix>" for unit variants.
 */
export function classKey(input: { class_code?: string | null; title_normalized: string; confidential?: boolean; key_suffix?: string | null }): string {
  const code = input.class_code ? slugify(input.class_code) : "";
  let key = code || slugify(input.title_normalized);
  if (!key) throw new Error(`cannot build a key from code "${input.class_code ?? ""}" and title "${input.title_normalized}"`);
  if (!code && input.confidential) key += "--c";
  if (input.key_suffix) key += `--${slugify(input.key_suffix)}`;
  return key;
}

/** Build a GovClass: display and normalized title, confidential flag, key and links filled in. */
export function makeClass(agency: AgencyEntry, input: ClassInput): GovClass {
  const t = parseTitle(input.title, { extraAcronyms: input.extra_acronyms });
  const nullIfBlank = (v: string | null | undefined) => (v === undefined || v === null || v.trim() === "" ? null : v.trim());
  return {
    key: classKey({ class_code: nullIfBlank(input.class_code), title_normalized: t.normalized, confidential: t.confidential, key_suffix: input.key_suffix }),
    title: t.display,
    title_normalized: t.normalized,
    confidential: t.confidential,
    class_code: nullIfBlank(input.class_code),
    range_code: nullIfBlank(input.range_code),
    bargaining_unit: nullIfBlank(input.bargaining_unit),
    union_code: nullIfBlank(input.union_code),
    flsa_status: input.flsa_status ?? null,
    at_will: input.at_will ?? null,
    employment_type: input.employment_type ?? "unknown",
    pay: input.pay,
    pay_variants: input.pay_variants ?? [],
    source_document_id: input.source_document_id,
    // Whitespace collapsed within each source line; line breaks kept (Oxnard prints a class on three lines).
    raw_row: input.raw_row
      .split(/\r?\n|\r/)
      .map((l) => l.replace(/[ \t ]+/g, " ").trim())
      .filter((l) => l !== "")
      .join("\n"),
    class_spec_url: classSpecUrl(agency, t.display),
    openings_url: openingsUrl(agency, t.display),
    caveats: sortCaveats(input.caveats ?? []),
  };
}
