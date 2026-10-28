/**
 * The output contract for public-careers Phase A: data/public/<agency>/classes.json.
 *
 * One file per agency: every job class in the agency's own pay schedule, with its published pay,
 * annualized pay, the source document it came from and the raw source row. Rules
 * (docs/public-careers/README.md): pay comes only from the agency's own schedule; never invent a
 * number (unparseable values are null and listed under `confirm`); never data about individual
 * employees.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const HttpUrl = z.url({ protocol: /^https?$/ });
export const IsoDate = z.iso.date();
export const IsoDateTime = z.iso.datetime({ offset: true });
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/, "lower-case hex sha256");
/** Agency slugs, document ids: lower-case words joined by single hyphens. */
export const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "lower-case slug");
/** Class keys: slug words joined by "-", with "--" before a variant suffix ("4120--c"). */
export const ClassKey = z.string().regex(/^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/, "class key");

export const AGENCY_KINDS = ["county", "city"] as const;
export const PLATFORMS = ["neogov", "workday", "calopps", "applicantpro", "civicplus"] as const;
export const AGENCY_ACCESS = ["auto", "manual_download", "records_request"] as const;
export const REUSE_STATUSES = ["link_only", "own_docs_ok", "permission_granted"] as const;
export const SOURCE_KINDS = ["pay_schedule", "hourly_schedule", "resolution"] as const;
export const ACCESS_METHODS = ["auto", "manual_upload", "records_request"] as const;
export const DOCUMENT_STATUSES = ["adopted", "proposed", "hr_report"] as const;
/**
 * As the schedule (or the class title it prints) states it; "unknown" when it says nothing.
 * per_diem: the County's "Per Diem" and "-PDP" classes. volunteer: Fillmore's "PAID FIRE VOLUNTEER
 * PERSONNEL". Neither is ever inferred from pay.
 */
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "seasonal", "temporary", "per_diem", "volunteer", "unknown"] as const;
export const FLSA_STATUSES = ["exempt", "non_exempt"] as const;
export const PAY_UNITS = ["hourly", "biweekly", "monthly", "annual"] as const;
/**
 * Flags a page must honour when it shows a class (caveats.ts sets them; none changes a number):
 * - below_state_minimum_wage: step 1 is below the California minimum wage on the run date, so the
 *   printed schedule is out of date for this row. Show the rate with a caveat.
 * - annual_is_full_time_equivalent: hourly pay for a part-time, seasonal, temporary, per diem,
 *   volunteer or hourly-rated class; the annual figure is the rate x hours_per_year, not what anyone
 *   earns. Show the hourly rate first.
 * - single_incumbent: an elected office or a head-of-agency class with one flat rate; the amount is
 *   effectively one person's pay (README rule 6). [CONFIRM: Luke decides keep, exclude or no amount.]
 * - court_position: a Superior Court (state) position that the County's report lists. [CONFIRM]
 */
export const CAVEATS = ["below_state_minimum_wage", "annual_is_full_time_equivalent", "single_incumbent", "court_position"] as const;
export type Caveat = (typeof CAVEATS)[number];

export type PayUnit = (typeof PAY_UNITS)[number];
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type FlsaStatus = (typeof FLSA_STATUSES)[number];
export type AccessMethod = (typeof ACCESS_METHODS)[number];
export type SourceKind = (typeof SOURCE_KINDS)[number];
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export type Platform = (typeof PLATFORMS)[number];

// ---------------------------------------------------------------------------
// Annualization
// ---------------------------------------------------------------------------

/** Full-time hours per year unless the schedule states otherwise (Fillmore fire rows: 2,912). */
export const DEFAULT_HOURS_PER_YEAR = 2080;

/** Round half away from zero to cents, robust to binary float error (1.005 -> 1.01). */
export function roundCents(n: number): number {
  const abs = Math.abs(n);
  if (!Number.isFinite(n)) throw new RangeError(`cannot round ${n}`);
  if (abs < 0.005) return 0;
  // Shift the decimal point in the string form so 1.005 is not seen as 1.00499999...
  const r = Math.round(Number(`${abs}e2`));
  return (n < 0 ? -1 : 1) * Number(`${r}e-2`);
}

/** Multiplier from the published unit to a year: hourly x hours, biweekly x 26, monthly x 12. */
export function periodsPerYear(unit: PayUnit, hoursPerYear: number = DEFAULT_HOURS_PER_YEAR): number {
  switch (unit) {
    case "hourly":
      return hoursPerYear;
    case "biweekly":
      return 26;
    case "monthly":
      return 12;
    case "annual":
      return 1;
  }
}

/** Annualize a published amount, rounded to cents. */
export function annualize(value: number, unit: PayUnit, hoursPerYear: number = DEFAULT_HOURS_PER_YEAR): number {
  return roundCents(value * periodsPerYear(unit, hoursPerYear));
}

// ---------------------------------------------------------------------------
// Pay
// ---------------------------------------------------------------------------

/** Upper bound on any annualized amount; a guard against typos such as "$842,981.60". */
export const MAX_ANNUAL = 1_000_000;
/** Largest max/min spread accepted in one range; real ranges are about 1.2 to 1.7. */
export const MAX_RANGE_RATIO = 3;

const payShape = {
  /** Lowest published amount in `unit` (step 1, Base, Min), exactly as printed. */
  min: z.number().positive(),
  /** Highest published amount in `unit` (top step, Max). Equal to min for a flat rate. */
  max: z.number().positive(),
  /** The unit the schedule publishes for this row. */
  unit: z.enum(PAY_UNITS),
  /** Hours per year used to annualize hourly pay: 2080 unless the schedule states otherwise. */
  hours_per_year: z.number().positive().max(8760),
  annual_min: z.number().positive(),
  annual_max: z.number().positive(),
  /**
   * "computed": annual = min/max x periodsPerYear(unit, hours_per_year), rounded to cents (the default).
   * "published": the schedule prints the annual figure for this row and it was copied as printed.
   */
  annual_basis: z.enum(["computed", "published"]),
  /** Every step in `unit`, lowest first, when the schedule lists steps; first = min and last = max. */
  steps: z.array(z.number().positive()).min(1).nullable(),
  /** First day this pay applies, when the schedule or its section states it. */
  effective_from: IsoDate.nullable(),
};

type PayLike = {
  min: number;
  max: number;
  unit: PayUnit;
  hours_per_year: number;
  annual_min: number;
  annual_max: number;
  annual_basis: "computed" | "published";
  steps: number[] | null;
};

function checkPay(p: PayLike, ctx: z.RefinementCtx): void {
  const issue = (message: string, path: string) => ctx.addIssue({ code: "custom", message, path: [path] });
  if (p.min > p.max) issue(`min ${p.min} is above max ${p.max}`, "min");
  if (p.max / p.min > MAX_RANGE_RATIO) issue(`max/min spread ${(p.max / p.min).toFixed(2)} looks like a typo`, "max");
  const expectMin = annualize(p.min, p.unit, p.hours_per_year);
  const expectMax = annualize(p.max, p.unit, p.hours_per_year);
  if (p.annual_basis === "computed") {
    if (p.annual_min !== expectMin) issue(`annual_min ${p.annual_min} should be ${expectMin}`, "annual_min");
    if (p.annual_max !== expectMax) issue(`annual_max ${p.annual_max} should be ${expectMax}`, "annual_max");
  } else {
    // A published annual figure may differ from ours by rounding of the published hourly rate.
    const off = (a: number, b: number) => Math.abs(a - b) > Math.max(1, b * 0.005);
    if (off(p.annual_min, expectMin)) issue(`published annual_min ${p.annual_min} is far from ${expectMin}`, "annual_min");
    if (off(p.annual_max, expectMax)) issue(`published annual_max ${p.annual_max} is far from ${expectMax}`, "annual_max");
  }
  if (p.annual_max > MAX_ANNUAL) issue(`annual_max ${p.annual_max} is above ${MAX_ANNUAL}`, "annual_max");
  if (p.steps) {
    for (let i = 1; i < p.steps.length; i++) {
      const prev = p.steps[i - 1];
      const cur = p.steps[i];
      if (prev !== undefined && cur !== undefined && cur < prev) issue(`steps must not decrease (step ${i + 1})`, "steps");
    }
    if (p.steps[0] !== p.min) issue("steps[0] must equal min", "steps");
    if (p.steps[p.steps.length - 1] !== p.max) issue("last step must equal max", "steps");
  }
}

export const PaySchema = z.object(payShape).superRefine(checkPay);
export type Pay = z.infer<typeof PaySchema>;

/**
 * Pay for the same class under another bargaining unit, or future-dated (Port Hueneme 1/2/2027),
 * or from another schedule (Santa Paula FY25/26 next to the proposed FY26/27).
 */
export const PayVariantSchema = z
  .object({
    ...payShape,
    bargaining_unit: z.string().min(1).nullable(),
    /** Short human label for the variant: "FY 25/26", "Confidential", "Management, from 1/2/2027". */
    label: z.string().min(1),
    source_document_id: Slug,
    /** The source row text for this variant, as extracted. */
    raw_row: z.string().min(1),
  })
  .superRefine(checkPay);
export type PayVariant = z.infer<typeof PayVariantSchema>;

export interface PayInput {
  min: number;
  max: number;
  unit: PayUnit;
  hours_per_year?: number;
  steps?: number[] | null;
  effective_from?: string | null;
  /** Only when the schedule prints the annual figures for this row; otherwise they are computed. */
  published_annual?: { min: number; max: number };
}

/** Build a Pay with annual figures computed (or copied as published). Validate with PaySchema. */
export function buildPay(input: PayInput): Pay {
  const hours = input.hours_per_year ?? DEFAULT_HOURS_PER_YEAR;
  const published = input.published_annual;
  return {
    min: input.min,
    max: input.max,
    unit: input.unit,
    hours_per_year: hours,
    annual_min: published ? published.min : annualize(input.min, input.unit, hours),
    annual_max: published ? published.max : annualize(input.max, input.unit, hours),
    annual_basis: published ? "published" : "computed",
    steps: input.steps ?? null,
    effective_from: input.effective_from ?? null,
  };
}

// ---------------------------------------------------------------------------
// Agency, source documents, classes
// ---------------------------------------------------------------------------

export const AgencySchema = z.object({
  slug: Slug,
  name: z.string().min(1),
  kind: z.enum(AGENCY_KINDS),
  /** The matching row in employers (data/employers-sweep.csv), or null when there is none. */
  employer_slug: Slug.nullable(),
  hr_url: HttpUrl,
  /** The agency's job board home. */
  jobs_url: HttpUrl,
  platform: z.enum(PLATFORMS),
  neogov_slug: z.string().min(1).nullable(),
  /** The agency's own list of class specifications (link only), or null when none is public. */
  class_specs_url: HttpUrl.nullable(),
  /** The page that links the pay schedule (monitor the page; file URLs change). */
  pay_schedule_page_url: HttpUrl,
  access: z.enum(AGENCY_ACCESS),
  reuse_status: z.enum(REUSE_STATUSES),
});
export type Agency = z.infer<typeof AgencySchema>;

export const SourceDocumentSchema = z.object({
  /** Unique within the file; classes point at it with source_document_id. */
  id: Slug,
  kind: z.enum(SOURCE_KINDS),
  /** Where the document is published (for a manual upload: the URL Luke downloaded it from). */
  url: HttpUrl,
  access_method: z.enum(ACCESS_METHODS),
  retrieved_at: IsoDateTime,
  sha256: Sha256,
  bytes: z.number().int().positive(),
  /** As printed in the document; null when the document does not say. */
  effective_date: IsoDate.nullable(),
  adopted_date: IsoDate.nullable(),
  /** "Reso 2026-26", "Resolution No. 16,067". */
  adoption_ref: z.string().min(1).nullable(),
  adoption_url: HttpUrl.nullable(),
  /** adopted by the council/board; proposed (labeled so in the document); hr_report (an HR system listing). */
  status: z.enum(DOCUMENT_STATUSES),
  notes: z.string(),
});
export type SourceDocument = z.infer<typeof SourceDocumentSchema>;

export const GovClassSchema = z.object({
  /** Agency-unique and stable: the class code if present, else the normalized title; "--suffix" for variants. */
  key: ClassKey,
  /** Display title (normalize.ts displayTitle). */
  title: z.string().min(1),
  /** Matching key (normalize.ts normalizeTitle). */
  title_normalized: z.string().min(1),
  /** The source marked this class confidential ("(C)"). */
  confidential: z.boolean(),
  class_code: z.string().min(1).nullable(),
  range_code: z.string().min(1).nullable(),
  bargaining_unit: z.string().min(1).nullable(),
  union_code: z.string().min(1).nullable(),
  flsa_status: z.enum(FLSA_STATUSES).nullable(),
  at_will: z.boolean().nullable(),
  employment_type: z.enum(EMPLOYMENT_TYPES),
  /** Current pay from the class's own row; null when it could not be parsed reliably (listed under confirm). */
  pay: PaySchema.nullable(),
  /** Other units, future-dated rows, other schedules. */
  pay_variants: z.array(PayVariantSchema),
  source_document_id: Slug,
  /** The class's row text as extracted from the source document, unedited apart from whitespace. */
  raw_row: z.string().min(1),
  /** Link (never fetched) to the official spec: a search URL on the agency's job board, or its spec list. */
  class_spec_url: HttpUrl.nullable(),
  /** Link (never fetched) to openings: a search URL on the job board, or the board's home. */
  openings_url: HttpUrl.nullable(),
  /** Display caveats (see CAVEATS), sorted and unique. */
  caveats: z.array(z.enum(CAVEATS)).refine((a) => a.every((c, i) => i === 0 || (a[i - 1] ?? "") < c), "caveats must be sorted and unique"),
});
export type GovClass = z.infer<typeof GovClassSchema>;

export const ClassesFileSchema = z
  .object({
    agency: AgencySchema,
    source_documents: z.array(SourceDocumentSchema).min(1),
    classes: z.array(GovClassSchema),
    generated_at: IsoDateTime,
    parser: z.object({ name: z.string().min(1), version: z.string().regex(/^\d+\.\d+\.\d+$/, "semver") }),
    counts: z.object({
      classes: z.number().int().nonnegative(),
      with_pay: z.number().int().nonnegative(),
      /** Source rows the parser saw and did not turn into a class (headers excluded); each should be in confirm. */
      skipped: z.number().int().nonnegative(),
    }),
    /** Open questions for a human: unparseable values, ambiguous rows, labels to verify ([CONFIRM] items). */
    confirm: z.array(z.string().min(1)),
  })
  .superRefine((file, ctx) => {
    const docIds = new Set<string>();
    file.source_documents.forEach((d, i) => {
      if (docIds.has(d.id)) ctx.addIssue({ code: "custom", message: `duplicate source document id "${d.id}"`, path: ["source_documents", i, "id"] });
      docIds.add(d.id);
    });
    const keys = new Set<string>();
    file.classes.forEach((c, i) => {
      if (keys.has(c.key)) ctx.addIssue({ code: "custom", message: `duplicate class key "${c.key}"`, path: ["classes", i, "key"] });
      keys.add(c.key);
      if (!docIds.has(c.source_document_id)) {
        ctx.addIssue({ code: "custom", message: `unknown source_document_id "${c.source_document_id}"`, path: ["classes", i, "source_document_id"] });
      }
      c.pay_variants.forEach((v, j) => {
        if (!docIds.has(v.source_document_id)) {
          ctx.addIssue({ code: "custom", message: `unknown source_document_id "${v.source_document_id}"`, path: ["classes", i, "pay_variants", j, "source_document_id"] });
        }
      });
    });
    if (file.counts.classes !== file.classes.length) {
      ctx.addIssue({ code: "custom", message: `counts.classes ${file.counts.classes} != ${file.classes.length}`, path: ["counts", "classes"] });
    }
    const withPay = countWithPay(file.classes);
    if (file.counts.with_pay !== withPay) {
      ctx.addIssue({ code: "custom", message: `counts.with_pay ${file.counts.with_pay} != ${withPay}`, path: ["counts", "with_pay"] });
    }
  });
export type ClassesFile = z.infer<typeof ClassesFileSchema>;

export function countWithPay(classes: readonly Pick<GovClass, "pay">[]): number {
  return classes.filter((c) => c.pay !== null).length;
}
