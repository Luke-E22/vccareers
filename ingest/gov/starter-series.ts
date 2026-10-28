/**
 * Starter series: title families that exist in at least three agencies and are good student
 * entry points, written to data/public/starter-series.json with each agency's member classes.
 *
 * The candidate list below is in priority order: the families Luke named first (maintenance
 * worker, office assistant, accounting assistant, engineering technician, recreation, police or
 * deputy, firefighter, water or wastewater operator, planning, IT, librarian), then others. The
 * first 15 that reach MIN_AGENCIES are selected; the rest are listed under not_selected with
 * their agency count, so nothing is dropped silently. Matching is by title keywords on
 * ParsedClassTitle.canonical (series.ts), never by pay.
 */
import { z } from "zod";
import { ClassKey, Slug, type ClassesFile, type GovClass } from "./contract";
import { SERIES_DERIVED_BY, comparablePay, comparePayAsc, parseClassTitle, type ParsedClassTitle, type SeriesFile } from "./series";

export const MIN_AGENCIES = 3;
export const STARTER_COUNT = 15;

export interface StarterDefinition {
  slug: string;
  name: string;
  /** Which titles count, in plain words (shown to the reviewer; not a claim about requirements). */
  scope: string;
  include: readonly RegExp[];
  exclude: readonly RegExp[];
  /** Sworn rank families from series.ts that count as members. */
  families?: readonly string[];
}

const SUPERVISORY = /\b(?:supervisor|supervising|superintendent|manager|director|chief)\b/;

export const STARTER_DEFINITIONS: readonly StarterDefinition[] = [
  {
    slug: "maintenance-worker",
    name: "Maintenance worker",
    scope: "Maintenance Worker titles in public works, streets, parks, landscape, facilities and airports, up to Senior and Lead.",
    include: [/\bmaintenance worker\b/],
    exclude: [/\bequipment maintenance\b/, SUPERVISORY],
  },
  {
    slug: "office-assistant",
    name: "Office assistant",
    scope: "Office Assistant, Office Specialist, Office Aide, Clerical Trainee and Secretary titles.",
    include: [/\boffice (?:assistant|specialist|aide)\b/, /\bclerical trainee\b/, /\bsecretary\b/],
    exclude: [/\bmedical office\b/, /\bexecutive\b/, SUPERVISORY],
  },
  {
    slug: "accounting-assistant",
    name: "Accounting assistant",
    scope: "Account Clerk, Accounting Assistant/Specialist/Technician and Fiscal Assistant/Technician titles.",
    include: [/\baccount(?:ing)? (?:clerk|assistant|specialist|technician)\b/, /\bfiscal (?:assistant|technician)\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "engineering-technician",
    name: "Engineering technician",
    scope: "Engineering Technician and Engineering Aide titles.",
    include: [/\bengineering (?:technician|aide)\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "recreation",
    name: "Recreation leader",
    scope: "Recreation Leader, Assistant, Attendant, Specialist and Coordinator titles.",
    include: [/\brecreation (?:leader|assistant|attendant|aide|specialist|coordinator|program specialist|program coordinator)\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "police-officer-or-deputy",
    name: "Police officer or deputy sheriff",
    scope: "Sworn ranks from recruit or trainee to commander or captain (series.ts police-officer and deputy-sheriff rank tables).",
    include: [],
    exclude: [],
    families: ["police-officer", "deputy-sheriff"],
  },
  {
    slug: "firefighter",
    name: "Firefighter",
    scope: "Firefighter Trainee, Firefighter, Fire Engineer, Fire Captain, Battalion Chief (series.ts firefighter rank table).",
    include: [],
    exclude: [],
    families: ["firefighter"],
  },
  {
    slug: "water-wastewater-operator",
    name: "Water or wastewater operator",
    scope: "Water and wastewater operator and worker titles, including Dual Operator and Water Utility Operator.",
    include: [/\b(?:water|wastewater|water\/wastewater)\b.*\b(?:operator|worker)\b/, /\bdual operator\b/],
    exclude: [/\b(?:lab|laboratory|resources?)\b/, SUPERVISORY],
  },
  {
    slug: "planner",
    name: "Planner",
    scope: "Planner titles (Assistant to Principal, I to IV) and Planning Technician or Aide.",
    include: [/\bplanner\b/, /\bplanning (?:technician|aide)\b/],
    exclude: [/\bcommissioner\b/, SUPERVISORY],
  },
  {
    slug: "it-support",
    name: "IT support technician",
    scope: "IT and Information Systems Technician/Specialist/Support Analyst, Service Desk Technician, Desktop Support Analyst.",
    include: [
      /\b(?:information technology|information systems|it) (?:technician|specialist|support analyst)\b/,
      /\binformation technology applications specialist\b/,
      /\bservice desk technician\b/,
      /\bdesktop support analyst\b/,
    ],
    exclude: [SUPERVISORY],
  },
  {
    slug: "librarian",
    name: "Library",
    scope: "Library Page, Monitor, Technician and Librarian titles.",
    include: [/\blibrar(?:y|ian)\b/],
    exclude: [SUPERVISORY, /\bdeputy director\b/],
  },
  {
    slug: "lifeguard-aquatics",
    name: "Lifeguard and aquatics",
    scope: "Lifeguard, Aquatics and Swim Instructor titles, including part-time and seasonal ones.",
    include: [/\blifeguard\b/, /\baquatics?\b/, /\bswim instructor\b/],
    exclude: [/\b(?:manager|director|chief)\b/],
  },
  {
    slug: "student-intern",
    name: "Student worker or intern",
    scope: "Student Worker and Intern titles.",
    include: [/\bintern\b/, /\bstudent worker\b/, /\binternship\b/],
    exclude: [],
  },
  {
    slug: "public-safety-dispatcher",
    name: "Public safety dispatcher",
    scope: "Public Safety Dispatcher titles (police and fire dispatch; not the freight `dispatcher` career type).",
    include: [/\bpublic safety dispatch(?:er)?\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "mechanic",
    name: "Mechanic",
    scope: "Mechanic titles: auto, heavy equipment, fire equipment, body/paint, Mechanic Helper.",
    include: [/\bmechanic\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "accountant",
    name: "Accountant",
    scope: "Accountant titles (I, II, Senior, Principal).",
    include: [/\baccountant\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "civil-engineer",
    name: "Civil engineer",
    scope: "Engineer and Civil Engineer titles: Assistant, Associate, Senior, Principal, I to IV.",
    include: [/^(?:(?:assistant|associate|senior|principal) )?(?:civil )?engineer(?: [1-5])?(?: (?:p\/t|pt|part time))?$/],
    exclude: [],
  },
  {
    slug: "custodian",
    name: "Custodian",
    scope: "Custodian, Janitor and Housekeeper titles.",
    include: [/\b(?:custodian|janitor|housekeeper)\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "management-analyst",
    name: "Management analyst",
    scope: "Management Analyst and Administrative Analyst titles.",
    include: [/\b(?:management|administrative) analyst\b/],
    exclude: [/\b(?:program|personnel|risk)\b/, SUPERVISORY],
  },
  {
    slug: "code-compliance",
    name: "Code compliance",
    scope: "Code Compliance Officer/Technician and Code Enforcement titles.",
    include: [/\bcode (?:compliance|enforcement)\b/],
    exclude: [SUPERVISORY],
  },
  {
    slug: "customer-service-representative",
    name: "Customer service representative",
    scope: "Customer Service Representative titles.",
    include: [/\bcustomer services? representative\b/],
    exclude: [SUPERVISORY],
  },
];

export function starterMatches(def: StarterDefinition, parsed: Pick<ParsedClassTitle, "canonical" | "family">): boolean {
  if (def.families && parsed.family !== null && def.families.includes(parsed.family)) return true;
  if (!def.include.some((re) => re.test(parsed.canonical))) return false;
  return !def.exclude.some((re) => re.test(parsed.canonical));
}

const StarterAgencySchema = z.object({
  agency: Slug,
  /** Matching classes, lowest pay first; classes without comparable pay last. */
  class_keys: z.array(ClassKey).min(1),
  /** The agency's series (series.json) these classes belong to. */
  series_slugs: z.array(Slug),
  /** Proposed edges (series.json) between two of these classes. */
  edges: z.number().int().nonnegative(),
});

export const StarterSeriesFileSchema = z.object({
  derived_by: z.literal(SERIES_DERIVED_BY),
  min_agencies: z.literal(MIN_AGENCIES),
  sources: z.array(z.object({ agency: Slug, classes_generated_at: z.string().min(1) })),
  starter_series: z
    .array(
      z.object({
        slug: Slug,
        name: z.string().min(1),
        scope: z.string().min(1),
        agency_count: z.number().int().min(MIN_AGENCIES),
        /** Agencies where at least one proposed edge links two member classes. */
        ladder_agency_count: z.number().int().nonnegative(),
        agencies: z.array(StarterAgencySchema).min(MIN_AGENCIES),
      }),
    )
    .max(STARTER_COUNT),
  not_selected: z.array(z.object({ slug: Slug, name: z.string().min(1), agency_count: z.number().int().nonnegative(), reason: z.string().min(1) })),
});
export type StarterSeriesFile = z.infer<typeof StarterSeriesFileSchema>;

export interface AgencyInput {
  classes: ClassesFile;
  series: SeriesFile;
}

function membersFor(def: StarterDefinition, input: AgencyInput): z.infer<typeof StarterAgencySchema> | null {
  const matched: GovClass[] = input.classes.classes.filter((c) => starterMatches(def, parseClassTitle(c)));
  if (matched.length === 0) return null;
  const withPay = matched.map((c) => ({ c, pay: comparablePay(c) }));
  withPay.sort((a, b) => {
    if (a.pay && b.pay) return comparePayAsc(a.pay, b.pay) || (a.c.key < b.c.key ? -1 : 1);
    if (a.pay) return -1;
    if (b.pay) return 1;
    return a.c.key < b.c.key ? -1 : 1;
  });
  const keys = withPay.map((x) => x.c.key);
  const keySet = new Set(keys);
  const seriesSlugs = input.series.series.filter((s) => s.class_keys.some((k) => keySet.has(k))).map((s) => s.slug);
  const edges = input.series.edges.filter((e) => keySet.has(e.from_key) && keySet.has(e.to_key)).length;
  return { agency: input.classes.agency.slug, class_keys: keys, series_slugs: seriesSlugs, edges };
}

/** Build starter-series.json from every agency's classes.json and series.json. */
export function buildStarterSeries(inputs: readonly AgencyInput[]): StarterSeriesFile {
  const sorted = [...inputs].sort((a, b) => (a.classes.agency.slug < b.classes.agency.slug ? -1 : 1));
  const starter: StarterSeriesFile["starter_series"] = [];
  const notSelected: StarterSeriesFile["not_selected"] = [];
  for (const def of STARTER_DEFINITIONS) {
    const agencies = sorted.map((i) => membersFor(def, i)).filter((x): x is NonNullable<typeof x> => x !== null);
    if (agencies.length < MIN_AGENCIES) {
      notSelected.push({ slug: def.slug, name: def.name, agency_count: agencies.length, reason: `in ${agencies.length} of ${sorted.length} agencies; needs ${MIN_AGENCIES}` });
      continue;
    }
    if (starter.length >= STARTER_COUNT) {
      notSelected.push({ slug: def.slug, name: def.name, agency_count: agencies.length, reason: `qualifies; beyond the first ${STARTER_COUNT} in priority order` });
      continue;
    }
    starter.push({
      slug: def.slug,
      name: def.name,
      scope: def.scope,
      agency_count: agencies.length,
      ladder_agency_count: agencies.filter((a) => a.edges > 0).length,
      agencies,
    });
  }
  return {
    derived_by: SERIES_DERIVED_BY,
    min_agencies: MIN_AGENCIES,
    sources: sorted.map((i) => ({ agency: i.classes.agency.slug, classes_generated_at: i.classes.generated_at })),
    starter_series: starter,
    not_selected: notSelected,
  };
}
