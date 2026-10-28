/**
 * Reads and validates the seed files in data/ (data/README.md). Used by the seed store (seed mode
 * pages), scripts/seed.ts, scripts/import-sweep.ts and the seed tests, so all four see the same
 * data with the same rules.
 *
 * Rule: an error excludes the item it is in (a file, a CSV row, a list entry) and is reported;
 * a warning is reported only. A file that does not exist yet is listed in missingFiles, and
 * references into it are not checked (they cannot be seeded until it lands).
 *
 * readSeedFiles does the fs reads; parseSeedFiles is pure, so tests can feed it fixture files.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import {
  MAX_CAREER_TYPES_PER_EMPLOYER,
  careerTypeFileSchema,
  careerTypeWarnings,
  careerTypesPlanSchema,
  collectConfirms,
  confirmsIn,
  employerCareerTypeRowSchema,
  featuredSchema,
  industrySchema,
  institutionSchema,
  issuesFromZod,
  memberProfileSchema,
  memberSchema,
  sweepRowSchema,
  sweepRowWarnings,
  type CareerTypeSeed,
  type EmployerCareerTypeSeed,
  type FeaturedSeed,
  type IndustrySeed,
  type InstitutionSeed,
  type MemberProfileSeed,
  type MemberSeed,
  type PlanEntry,
  type SeedIssue,
  type SweepEmployer,
} from "./seed-schema";
import {
  EMPLOYER_CAREER_TYPE_COLUMNS,
  EMPLOYER_CAREER_TYPE_OPTIONAL_COLUMNS,
  SWEEP_COLUMNS,
  SWEEP_OPTIONAL_COLUMNS,
} from "./sweep";

export const SEED_FILES = {
  industries: "industries.json",
  institutions: "institutions.json",
  plan: "career-types.plan.json",
  careerTypesDir: "career-types",
  sourcesDir: "sources",
  sweep: "employers-sweep.csv",
  employerCareerTypes: "employer-career-types.csv",
  members: "members.json",
  featured: "featured.json",
  memberProfiles: "member-profiles.json",
} as const;

export interface RawFile {
  /** Path relative to data/. */
  name: string;
  text: string;
}

export interface RawSeedFiles {
  industries: RawFile | null;
  institutions: RawFile | null;
  plan: RawFile | null;
  careerTypes: RawFile[];
  sweep: RawFile | null;
  employerCareerTypes: RawFile | null;
  members: RawFile | null;
  featured: RawFile | null;
  memberProfiles: RawFile | null;
  /**
   * data/sources/*.json and *.md: dataset extracts and their README. Not seeded; read only so
   * their [CONFIRM] items are listed with the rest.
   */
  sources?: RawFile[];
}

export interface SweepRowRef {
  /** 1-based line in the CSV. */
  line: number;
  slug: string | null;
  name: string | null;
}

export interface SeedEmployer extends SweepEmployer {
  line: number;
}

export interface RejectedRow extends SweepRowRef {
  reasons: string[];
}

export interface ConfirmItem {
  file: string;
  text: string;
}

export interface SeedData {
  industries: IndustrySeed[];
  institutions: InstitutionSeed[];
  plan: PlanEntry[];
  /** Valid career type files, sorted by slug. */
  careerTypes: CareerTypeSeed[];
  /** Valid sweep rows, in file order. */
  employers: SeedEmployer[];
  employerCareerTypes: EmployerCareerTypeSeed[];
  members: MemberSeed[];
  featured: FeaturedSeed[];
  memberProfiles: MemberProfileSeed[];
  issues: SeedIssue[];
  /** Every [CONFIRM: ...] in the data files, de-duplicated per file. */
  confirms: ConfirmItem[];
  /** Files in data/README.md that do not exist yet. */
  missingFiles: string[];
  /** Sweep rows that failed validation and are not imported. */
  rejectedSweepRows: RejectedRow[];
}

// ---------------------------------------------------------------------------------------------
// fs
// ---------------------------------------------------------------------------------------------

function readIfExists(dir: string, name: string): RawFile | null {
  const file = path.join(dir, name);
  if (!existsSync(file)) return null;
  return { name, text: readFileSync(file, "utf8") };
}

/** Files in data/<sub>/ with one of the extensions, sorted by name. */
function readDir(dir: string, sub: string, extensions: readonly string[]): RawFile[] {
  const full = path.join(dir, sub);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((f) => extensions.some((ext) => f.endsWith(ext)))
    .sort()
    .map((f) => ({ name: `${sub}/${f}`, text: readFileSync(path.join(full, f), "utf8") }));
}

export function readSeedFiles(dir: string): RawSeedFiles {
  const careerTypes = readDir(dir, SEED_FILES.careerTypesDir, [".json"]);
  return {
    industries: readIfExists(dir, SEED_FILES.industries),
    institutions: readIfExists(dir, SEED_FILES.institutions),
    plan: readIfExists(dir, SEED_FILES.plan),
    careerTypes,
    sweep: readIfExists(dir, SEED_FILES.sweep),
    employerCareerTypes: readIfExists(dir, SEED_FILES.employerCareerTypes),
    members: readIfExists(dir, SEED_FILES.members),
    featured: readIfExists(dir, SEED_FILES.featured),
    memberProfiles: readIfExists(dir, SEED_FILES.memberProfiles),
    sources: readDir(dir, SEED_FILES.sourcesDir, [".json", ".md"]),
  };
}

/** Reads and validates data/ (default: <cwd>/data). */
export function loadSeedData(dir: string = path.join(process.cwd(), "data")): SeedData {
  return parseSeedFiles(readSeedFiles(dir));
}

// ---------------------------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------------------------

class Collector {
  issues: SeedIssue[] = [];
  confirms: ConfirmItem[] = [];
  private seenConfirm = new Set<string>();

  error(file: string, path: string, message: string) {
    this.issues.push({ level: "error", file, path, message });
  }
  warn(file: string, path: string, message: string) {
    this.issues.push({ level: "warning", file, path, message });
  }
  add(file: string, issues: readonly Omit<SeedIssue, "file">[], basePath = "") {
    for (const i of issues) {
      const p = basePath && i.path ? (i.path.startsWith("[") ? `${basePath}${i.path}` : `${basePath}.${i.path}`) : basePath || i.path;
      this.issues.push({ ...i, file, path: p });
    }
  }
  zod(file: string, error: z.ZodError, basePath = "") {
    this.issues.push(...issuesFromZod(error, file, basePath));
  }
  confirm(file: string, texts: readonly string[]) {
    for (const raw of texts) {
      const text = raw.trim();
      const key = `${file}\u0000${text}`;
      if (!text || this.seenConfirm.has(key)) continue;
      this.seenConfirm.add(key);
      this.confirms.push({ file, text });
    }
  }
}

function parseJson(file: RawFile, c: Collector): unknown {
  try {
    const value: unknown = JSON.parse(file.text);
    c.confirm(file.name, collectConfirms(value));
    return value;
  } catch (error) {
    c.error(file.name, "", `not valid JSON: ${(error as Error).message}`);
    return undefined;
  }
}

/** Validates each entry of a JSON array file on its own, so one bad entry does not drop the rest. */
function parseList<T>(
  file: RawFile | null,
  c: Collector,
  entry: (value: unknown, index: number) => z.ZodSafeParseResult<T>,
): T[] {
  if (!file) return [];
  const value = parseJson(file, c);
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    c.error(file.name, "", "must be a JSON array");
    return [];
  }
  const out: T[] = [];
  value.forEach((item, i) => {
    const result = entry(item, i);
    if (result.success) out.push(result.data);
    else c.zod(file.name, result.error, `[${i}]`);
  });
  return out;
}

interface CsvRecord {
  line: number;
  values: Record<string, string>;
}

/**
 * Parses a CSV with a header row. Missing columns make the whole file an error. `optional`
 * columns may follow the required ones (data/README.md); any other column is reported.
 */
function parseCsv(
  file: RawFile,
  columns: readonly string[],
  c: Collector,
  optional: readonly string[] = [],
): CsvRecord[] | null {
  let records: { record: string[]; info: { lines: number } }[];
  try {
    records = parse(file.text, {
      bom: true,
      info: true,
      relax_column_count: true,
      skip_empty_lines: true,
    }) as unknown as { record: string[]; info: { lines: number } }[];
  } catch (error) {
    c.error(file.name, "", `not valid CSV: ${(error as Error).message}`);
    return null;
  }
  const [head, ...rows] = records;
  if (!head) {
    c.error(file.name, "", "empty file (no header row)");
    return null;
  }
  const header = head.record.map((h) => h.trim());
  const missing = columns.filter((col) => !header.includes(col));
  if (missing.length > 0) {
    c.error(file.name, "line 1", `header is missing ${missing.join(", ")}`);
    return null;
  }
  const extra = header.filter((h) => !columns.includes(h) && !optional.includes(h));
  if (extra.length > 0) c.warn(file.name, "line 1", `unknown columns ${extra.join(", ")} (ignored)`);
  if (header.slice(0, columns.length).join(",") !== columns.join(",")) {
    c.warn(file.name, "line 1", `columns are out of order; expected ${columns.join(",")}`);
  }
  const out: CsvRecord[] = [];
  for (const { record, info } of rows) {
    if (record.every((v) => v.trim() === "")) continue;
    if (record.length !== header.length) {
      c.error(file.name, `line ${info.lines}`, `has ${record.length} fields, the header has ${header.length}`);
      continue;
    }
    const values: Record<string, string> = {};
    header.forEach((h, i) => {
      values[h] = record[i] ?? "";
    });
    for (const v of record) c.confirm(file.name, confirmsIn(v));
    out.push({ line: info.lines, values });
  }
  return out;
}

const CONFIRM_ITEMS = /\[CONFIRM:(?:[^[\]]|\[[^\]]*\])*\]/g;

/**
 * The optional provenance cells of the employer CSVs: `summary_sources` must be http(s) URLs
 * separated by semicolons, and `confirm` must hold only [CONFIRM: ...] items. Warnings only:
 * these cells are never imported.
 */
function checkProvenanceCells(file: string, where: string, values: Record<string, string>, c: Collector): void {
  const sources = values.summary_sources?.trim();
  if (sources) {
    for (const url of sources.split(";").map((s) => s.trim()).filter(Boolean)) {
      if (!/^https?:\/\/\S+$/.test(url)) c.warn(file, `${where} summary_sources`, `"${url}" is not an http(s) URL`);
    }
  }
  const confirm = values.confirm?.trim();
  if (confirm && confirm.replace(CONFIRM_ITEMS, "").trim() !== "") {
    c.warn(file, `${where} confirm`, 'should hold only "[CONFIRM: question]" items');
  }
}


function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------------------------------------
// parseSeedFiles
// ---------------------------------------------------------------------------------------------

export function parseSeedFiles(raw: RawSeedFiles): SeedData {
  const c = new Collector();
  const missingFiles: string[] = [];
  const required: [keyof RawSeedFiles, string][] = [
    ["industries", SEED_FILES.industries],
    ["institutions", SEED_FILES.institutions],
    ["plan", SEED_FILES.plan],
    ["sweep", SEED_FILES.sweep],
    ["employerCareerTypes", SEED_FILES.employerCareerTypes],
    ["members", SEED_FILES.members],
    ["featured", SEED_FILES.featured],
    ["memberProfiles", SEED_FILES.memberProfiles],
  ];
  for (const [key, name] of required) if (!raw[key]) missingFiles.push(name);
  if (raw.careerTypes.length === 0) missingFiles.push(`${SEED_FILES.careerTypesDir}/*.json`);

  // data/sources: [CONFIRM] items only (the extracts are inputs to the career type files, not seeded).
  for (const file of raw.sources ?? []) {
    if (file.name.endsWith(".json")) parseJson(file, c);
    else c.confirm(file.name, confirmsIn(file.text));
  }

  // industries.json
  const industries: IndustrySeed[] = [];
  for (const ind of parseList(raw.industries, c, (v) => industrySchema.safeParse(v))) {
    if (industries.some((i) => i.slug === ind.slug)) c.error(SEED_FILES.industries, ind.slug, "duplicate slug");
    else industries.push(ind);
  }
  const industrySlugs = new Set(industries.map((i) => i.slug));

  // career-types.plan.json
  let plan: PlanEntry[] = [];
  if (raw.plan) {
    const value = parseJson(raw.plan, c);
    if (value !== undefined) {
      const result = careerTypesPlanSchema.safeParse(value);
      if (result.success) plan = result.data.career_types;
      else c.zod(raw.plan.name, result.error);
    }
  }

  // Career type files: JSON first, so new_institutions can be collected before reference checks.
  const ctJson = raw.careerTypes
    .map((file) => ({ file, value: parseJson(file, c) }))
    .filter((f): f is { file: RawFile; value: unknown } => f.value !== undefined);

  // institutions.json, then each file's new_institutions (same shape; institutions.json wins).
  const institutions: InstitutionSeed[] = [];
  for (const inst of parseList(raw.institutions, c, (v) => institutionSchema.safeParse(v))) {
    if (institutions.some((i) => i.slug === inst.slug)) c.error(SEED_FILES.institutions, inst.slug, "duplicate slug");
    else institutions.push(inst);
  }
  const newInstitutionsSchema = z.object({ new_institutions: z.array(z.unknown()).default([]) });
  for (const { file, value } of ctJson) {
    const parsed = newInstitutionsSchema.safeParse(value);
    if (!parsed.success) continue; // reported by the full pass below
    parsed.data.new_institutions.forEach((entry, i) => {
      const result = institutionSchema.safeParse(entry);
      if (!result.success) return; // reported by the full pass below
      const existing = institutions.find((x) => x.slug === result.data.slug);
      if (!existing) institutions.push(result.data);
      else if (!sameJson(existing, result.data)) {
        c.warn(file.name, `new_institutions[${i}]`, `"${result.data.slug}" differs from the existing entry, which is kept`);
      }
    });
  }
  const institutionSlugs = new Set(institutions.map((i) => i.slug));

  // Career types.
  const slugsInFiles = ctJson
    .map(({ value }) => (value && typeof value === "object" && "slug" in value ? (value as { slug: unknown }).slug : null))
    .filter((s): s is string => typeof s === "string");
  const ctSchema = careerTypeFileSchema({
    industries: industrySlugs,
    institutions: institutionSlugs,
    careerTypes: new Set([...plan.map((p) => p.slug), ...slugsInFiles]),
  });
  const careerTypes: CareerTypeSeed[] = [];
  for (const { file, value } of ctJson) {
    const result = ctSchema.safeParse(value);
    if (!result.success) {
      c.zod(file.name, result.error);
      continue;
    }
    const ct = result.data;
    const expected = `${SEED_FILES.careerTypesDir}/${ct.slug}.json`;
    if (file.name !== expected) {
      c.error(file.name, "slug", `file must be named ${expected}`);
      continue;
    }
    c.add(file.name, careerTypeWarnings(value, ct, plan));
    careerTypes.push(ct);
  }
  careerTypes.sort((a, b) => a.slug.localeCompare(b.slug));
  for (const p of plan) {
    if (!raw.careerTypes.some((f) => f.name === `${SEED_FILES.careerTypesDir}/${p.slug}.json`)) {
      c.warn(SEED_FILES.plan, p.slug, "planned career type has no file yet");
    }
  }
  const careerTypeSlugs = new Set(careerTypes.map((ct) => ct.slug));

  // employers-sweep.csv
  const employers: SeedEmployer[] = [];
  const rejectedSweepRows: RejectedRow[] = [];
  if (raw.sweep) {
    const rows = parseCsv(raw.sweep, SWEEP_COLUMNS, c, SWEEP_OPTIONAL_COLUMNS) ?? [];
    const schema = sweepRowSchema({ industries: industrySlugs });
    for (const { line, values } of rows) {
      const where = `line ${line}`;
      checkProvenanceCells(raw.sweep.name, where, values, c);
      const ref = { line, slug: values.slug?.trim() || null, name: values.name?.trim() || null };
      const result = schema.safeParse(values);
      if (!result.success) {
        c.zod(raw.sweep.name, result.error, where);
        rejectedSweepRows.push({ ...ref, reasons: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
        continue;
      }
      const row = result.data;
      const dup = employers.find((e) => e.slug === row.slug);
      if (dup) {
        c.error(raw.sweep.name, where, `duplicate slug "${row.slug}" (first on line ${dup.line})`);
        rejectedSweepRows.push({ ...ref, reasons: [`duplicate slug "${row.slug}"`] });
        continue;
      }
      c.add(raw.sweep.name, sweepRowWarnings(row), where);
      employers.push({ ...row, line });
    }
  }
  const employerSlugs: ReadonlySet<string> | null = raw.sweep ? new Set(employers.map((e) => e.slug)) : null;

  // employer-career-types.csv
  const employerCareerTypes: EmployerCareerTypeSeed[] = [];
  if (raw.employerCareerTypes) {
    const file = raw.employerCareerTypes;
    const rows = parseCsv(file, EMPLOYER_CAREER_TYPE_COLUMNS, c, EMPLOYER_CAREER_TYPE_OPTIONAL_COLUMNS) ?? [];
    const hasEvidence = rows.some((r) => "evidence" in r.values);
    const schema = employerCareerTypeRowSchema({ employers: employerSlugs, careerTypes: careerTypeSlugs });
    // Featured employers may exceed the SPEC 7 cap: their list is admin-curated (SPEC 9.3, Curri).
    const capExempt = new Set<string>();
    try {
      for (const f of JSON.parse(raw.featured?.text ?? "[]") as { employer_slug?: unknown }[]) {
        if (typeof f.employer_slug === "string") capExempt.add(f.employer_slug);
      }
    } catch {
      // featured.json errors are reported where that file is validated below.
    }
    for (const { line, values } of rows) {
      const where = `line ${line}`;
      checkProvenanceCells(file.name, where, values, c);
      if (hasEvidence && !values.evidence?.trim()) {
        c.warn(file.name, where, "no evidence: name the posting or job class seen at source_url and the date");
      }
      const result = schema.safeParse(values);
      if (!result.success) {
        c.zod(file.name, result.error, where);
        continue;
      }
      const row = result.data;
      if (employerCareerTypes.some((l) => l.employer_slug === row.employer_slug && l.career_type_slug === row.career_type_slug)) {
        c.error(file.name, where, `duplicate link ${row.employer_slug} -> ${row.career_type_slug}`);
        continue;
      }
      const count = employerCareerTypes.filter((l) => l.employer_slug === row.employer_slug).length;
      if (count >= MAX_CAREER_TYPES_PER_EMPLOYER && !capExempt.has(row.employer_slug)) {
        c.error(
          file.name,
          where,
          `${row.employer_slug} already has ${MAX_CAREER_TYPES_PER_EMPLOYER} career types (SPEC 7 maximum); ${row.career_type_slug} is dropped`,
        );
        continue;
      }
      if (!row.source_url) c.warn(file.name, where, "no source_url for this hiring fact");
      employerCareerTypes.push(row);
    }
  }

  // members.json, featured.json
  const memberEntry = memberSchema({ employers: employerSlugs });
  const members: MemberSeed[] = [];
  for (const m of parseList(raw.members, c, (v) => memberEntry.safeParse(v))) {
    if (members.some((x) => x.employer_slug === m.employer_slug)) c.error(SEED_FILES.members, m.employer_slug, "duplicate employer");
    else members.push(m);
  }
  const featuredEntry = featuredSchema({ employers: employerSlugs });
  const featured: FeaturedSeed[] = [];
  for (const f of parseList(raw.featured, c, (v) => featuredEntry.safeParse(v))) {
    if (featured.some((x) => x.employer_slug === f.employer_slug)) c.error(SEED_FILES.featured, f.employer_slug, "duplicate employer");
    else featured.push(f);
  }

  // member-profiles.json: { "<employer_slug>": { ... } }
  const memberProfiles: MemberProfileSeed[] = [];
  if (raw.memberProfiles) {
    const file = raw.memberProfiles;
    const value = parseJson(file, c);
    if (value !== undefined) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        c.error(file.name, "", 'must be an object keyed by employer slug: { "<employer_slug>": { ... } }');
      } else {
        const memberSlugs = new Set(members.map((m) => m.employer_slug));
        for (const [slug, entry] of Object.entries(value)) {
          const result = memberProfileSchema({ members: memberSlugs }, slug).safeParse(entry);
          if (result.success) memberProfiles.push({ ...result.data, employer_slug: slug });
          else c.zod(file.name, result.error, slug);
        }
      }
    }
  }

  return {
    industries,
    institutions,
    plan,
    careerTypes,
    employers,
    employerCareerTypes,
    members,
    featured,
    memberProfiles,
    issues: c.issues,
    confirms: c.confirms,
    missingFiles,
    rejectedSweepRows,
  };
}

export function seedErrors(data: Pick<SeedData, "issues">): SeedIssue[] {
  return data.issues.filter((i) => i.level === "error");
}

export function seedWarnings(data: Pick<SeedData, "issues">): SeedIssue[] {
  return data.issues.filter((i) => i.level === "warning");
}
