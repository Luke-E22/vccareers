/**
 * Public careers Phase A: class series and inferred ladders, from data/public/<agency>/classes.json.
 *
 * A series is a title family: classes whose titles differ only by a level marker
 * ("Maintenance Worker I", "Maintenance Worker II", "Senior Maintenance Worker").
 * Inside a series, consecutive levels get a proposed `qualifies_for` edge when the higher class
 * pays more. Every edge here is inferred from job titles and pay (rule 5 in
 * docs/public-careers/README.md): basis_section "title_pattern", review_status "proposed",
 * derived_by "title-pattern v1". Official ladders from the minimum qualifications are Phase C.
 *
 * Rules (each one is tested in series.test.ts):
 * - Level markers: I to V, Trainee/Apprentice, and the rank words Junior, Assistant, Associate,
 *   Senior, Lead, Supervising, Principal, Managing, Chief, Head (leading, or trailing after
 *   " - " / ","; Lead and Senior also plain trailing). Assistant/Associate/Chief/... are not levels
 *   in front of an executive title ("Assistant City Manager", "Assistant Fire Chief",
 *   "Assistant Director ..."), and words that are part of the job stay ("Administrative Assistant",
 *   "Medical Assistant": a trailing Assistant is never a level).
 * - Supervisor, Superintendent and Manager are levels only when the title has no numeral and
 *   what is left names one series (attachSupervisory: exact, stem, or the only extension; never a
 *   director's series, never a department name such as "Public Works", never when the supervisory
 *   pay starts above 1.5 x the series' top pay). They form a supervisory lane above the staff lane,
 *   reached from the best-paid staff class below it. Otherwise supervisory titles that share a base
 *   form their own series ("Public Works Supervisor", "Public Works Superintendent").
 * - Sworn ranks (police, sheriff, fire) use explicit rank tables.
 * - Order: annual_max, then annual_min (current pay; a single future-dated schedule row when the
 *   class has no current pay). An edge needs the higher class to pay strictly more.
 * - Never across employment tracks (part-time, seasonal, per diem, temporary, regular), except
 *   part-time or seasonal to full-time when both classes state their type; never self; never
 *   between confidential and non-confidential lanes. A confidential duplicate ("(C)", County "-C"
 *   in the Confidential Clerical unit) or an FLSA duplicate (County "-E", "-NE") of a class at the
 *   same level collapses into that class's node.
 * - A series needs at least two nodes.
 */
import { z } from "zod";
import { ClassKey, IsoDate, Slug, type ClassesFile, type EmploymentType, type GovClass } from "./contract";
import { normalizeTitle, slugify, titleCase } from "./normalize";

export const SERIES_DERIVED_BY = "title-pattern v1";
export const SERIES_BASIS_TEXT = "Typical progression, inferred from job titles and pay (not from the official minimum qualifications)";

// ---------------------------------------------------------------------------
// Pay used for ordering and edge checks
// ---------------------------------------------------------------------------

export const PayPointSchema = z.object({
  annual_min: z.number().positive(),
  annual_max: z.number().positive(),
  /** current: the class's `pay`. future_variant: its only future-dated schedule row (class pay is null). */
  basis: z.enum(["current", "future_variant"]),
  effective_from: IsoDate.nullable(),
});
export type PayPoint = z.infer<typeof PayPointSchema>;

/**
 * The pay a class is ordered and checked by: its current `pay`, or, when that is null, its
 * future-dated schedule rows if they all start on one date and agree on the annual figures (Port
 * Hueneme management, 1/2/2027). Null when there is nothing unambiguous to compare.
 */
export function comparablePay(cls: Pick<GovClass, "pay" | "pay_variants">): PayPoint | null {
  if (cls.pay) {
    return { annual_min: cls.pay.annual_min, annual_max: cls.pay.annual_max, basis: "current", effective_from: cls.pay.effective_from };
  }
  const dated = cls.pay_variants.filter((v) => v.effective_from !== null);
  const first = dated[0];
  if (!first || dated.length !== cls.pay_variants.length) return null;
  const same = dated.every(
    (v) => v.effective_from === first.effective_from && v.annual_min === first.annual_min && v.annual_max === first.annual_max,
  );
  if (!same) return null;
  return { annual_min: first.annual_min, annual_max: first.annual_max, basis: "future_variant", effective_from: first.effective_from };
}

/** True when `higher` pays strictly more than `lower`: annual_max, then annual_min. */
export function paysMore(higher: Pick<PayPoint, "annual_min" | "annual_max">, lower: Pick<PayPoint, "annual_min" | "annual_max">): boolean {
  if (higher.annual_max !== lower.annual_max) return higher.annual_max > lower.annual_max;
  return higher.annual_min > lower.annual_min;
}

/** Sort comparator: lower pay first (annual_max, then annual_min). */
export function comparePayAsc(a: Pick<PayPoint, "annual_min" | "annual_max">, b: Pick<PayPoint, "annual_min" | "annual_max">): number {
  return a.annual_max - b.annual_max || a.annual_min - b.annual_min;
}

// ---------------------------------------------------------------------------
// Title parsing
// ---------------------------------------------------------------------------

/** Employment tracks; edges stay inside one track. */
export const TRACKS = ["regular", "part_time", "seasonal", "temporary", "per_diem", "volunteer"] as const;
export type Track = (typeof TRACKS)[number];

/**
 * Abbreviations in the County's 30-character titles and Santa Paula's cut-off titles, expanded
 * for series matching only (on top of normalize.ts EXPANSIONS; classes.json is not changed).
 */
const SERIES_EXPANSIONS: Readonly<Record<string, string>> = {
  adm: "administrator",
  adminstrtr: "administrator",
  agr: "ag",
  agy: "agency",
  amb: "ambulatory",
  anlst: "analyst",
  anlyst: "analyst",
  assist: "assistant",
  asstnt: "assistant",
  atty: "attorney",
  bhvrl: "behavioral",
  biolgst: "biologist",
  brd: "board",
  clinicn: "clinician",
  clnc: "clinic",
  cnsrvtr: "conservator",
  cnst: "conservator",
  consrvtr: "conservator",
  consvtr: "conservator",
  coordinat: "coordinator",
  cr: "care",
  cre: "care",
  ctr: "center",
  cust: "customer",
  def: "defender",
  dep: "deputy",
  disp: "dispatcher",
  drctr: "director",
  eng: "engineer",
  equip: "equipment",
  equp: "equipment",
  fac: "facilities",
  financl: "financial",
  grdn: "guardian",
  guardn: "guardian",
  hlth: "health",
  hospl: "hospital",
  hosptl: "hospital",
  info: "information",
  insp: "inspector",
  inspctr: "inspector",
  inspec: "inspector",
  inspecto: "inspector",
  invest: "investigator",
  investgr: "investigator",
  investgtr: "investigator",
  investigatr: "investigator",
  investigtr: "investigator",
  invstmnt: "investment",
  lic: "licensed",
  maintanence: "maintenance",
  measrs: "measures",
  mech: "mechanic",
  mgmt: "management",
  mgt: "management",
  msrs: "measures",
  nrs: "nurse",
  nsg: "nursing",
  ofc: "officer",
  ofcr: "officer",
  offcr: "officer",
  offr: "officer",
  ofr: "officer",
  operatns: "operations",
  ops: "operations",
  physcn: "physician",
  plng: "planning",
  plnng: "planning",
  practitnr: "practitioner",
  prctnr: "practitioner",
  prgrm: "program",
  prmry: "primary",
  prob: "probation",
  prog: "program",
  psych: "psychiatric",
  pub: "public",
  reg: "registered",
  securty: "security",
  serv: "services",
  soc: "social",
  spclst: "specialist",
  spe: "specialist",
  specialst: "specialist",
  sppt: "support",
  spprt: "support",
  sprndnt: "superintendent",
  srv: "services",
  srvc: "services",
  srvcs: "services",
  srvs: "services",
  super: "supervisor",
  suprvsr: "supervisor",
  supervisr: "supervisor",
  svs: "services",
  sys: "systems",
  systms: "systems",
  techn: "technician",
  techncn: "technician",
  technic: "technician",
  technologst: "technologist",
  therpst: "therapist",
  trne: "trainee",
  wkr: "worker",
  wks: "works",
  wrk: "worker",
  workr: "worker",
  wrkr: "worker",
};

/** Leading (or inverted trailing) rank words and their order, used to check pay order. */
const PREFIX_RANKS: Readonly<Record<string, number>> = {
  junior: 1,
  assistant: 1,
  associate: 2,
  senior: 3,
  lead: 3.5,
  supervising: 4,
  principal: 4,
  managing: 4,
  chief: 5,
  head: 5,
};
/** Rank score of a class with no rank word, between Assistant and Senior. */
const NO_RANK_SCORE = 2;

/** "Senior Center Nutrition", "Senior Nutrition Aide": senior citizens, not a level. */
const SENIOR_NOT_RANK_BEFORE = new Set(["center", "centers", "citizen", "citizens", "nutrition", "adult", "adults"]);

const ROLE_WORDS: Readonly<Record<string, number>> = { supervisor: 1, superintendent: 2, manager: 3 };
/** "City Manager", "Program Manager": the word before Manager is not a series. */
const ROLE_BASE_STOP = new Set(["city", "county", "general", "program", "project", "division", "department", "agency", "office", "case", "property", "executive"]);
/** A role base may not start with a rank word that was kept (a blocked "Assistant City ..."). */
const ROLE_BASE_BLOCKED_FIRST = new Set(["assistant", "associate", "deputy", "chief", "principal", "junior", "head"]);

/** Any of these words makes a base an executive title ("Assistant Director X" is not a level of anything). */
const EXECUTIVE_WORDS = new Set(["director", "sheriff", "undersheriff", "counsel", "assessor", "treasurer", "controller", "commissioner", "recorder", "registrar"]);
/** Whole bases that are executive titles ("Assistant City Manager", "Assistant City Clerk"). */
const EXECUTIVE_BASES = new Set([
  "city manager",
  "general manager",
  "county executive officer",
  "executive officer",
  "district attorney",
  "public defender",
  "city clerk",
  "county clerk",
  "public guardian",
  "public guardian conservator",
  "public administrator",
  "medical examiner",
]);

/** An executive base: Assistant/Associate/Chief/... in front of it is not a level. */
export function isExecutiveBase(tokens: readonly string[]): boolean {
  const words = tokens.flatMap((t) => t.split("/"));
  if (words.some((w) => EXECUTIVE_WORDS.has(w))) return true;
  if (tokens[0] === "chief" || tokens[tokens.length - 1] === "chief") return true;
  return EXECUTIVE_BASES.has(tokens.join(" "));
}

interface RankFamily {
  id: string;
  key: string;
  name: string;
  /** Title pattern, rank, label, and (optional) a pattern the bargaining unit must match. */
  ranks: readonly (readonly [RegExp, number, string, RegExp?])[];
}

/**
 * Sworn rank orders. Chiefs, assistant and deputy chiefs are department heads and stay out; a fire
 * Division Chief (County) is a rank above Battalion Chief.
 */
export const RANK_FAMILIES: readonly RankFamily[] = [
  {
    id: "police-officer",
    key: "police officer",
    name: "Police Officer",
    ranks: [
      [/^police (?:recruit|officer trainee|trainee)$/, 0, "Recruit/Trainee"],
      [/^police officer$/, 1, "Officer"],
      [/^(?:senior police officer|senior police|police senior|police corporal|police officer senior)$/, 2, "Senior Officer"],
      [/^police sergeant$/, 3, "Sergeant"],
      [/^police lieutenant$/, 4, "Lieutenant"],
      [/^police (?:captain|commander)$/, 5, "Commander"],
    ],
  },
  {
    id: "deputy-sheriff",
    key: "deputy sheriff",
    name: "Deputy Sheriff",
    ranks: [
      [/^deputy sheriff trainee$/, 0, "Trainee"],
      [/^deputy sheriff$/, 1, "Deputy"],
      [/^senior deputy sheriff$/, 2, "Senior Deputy"],
      [/^sheriffs? sergeant$/, 3, "Sergeant"],
      [/^sheriffs? lieutenant$/, 4, "Lieutenant"],
      [/^sheriffs? captain$/, 5, "Captain"],
      // The County's bare "Commander" (00043) is in "MGMT Sheriff Safety Mgmt", above Sheriff's Captain.
      [/^(?:sheriffs? )?commander$/, 6, "Commander", /\bsheriff/i],
    ],
  },
  {
    id: "firefighter",
    key: "firefighter",
    name: "Firefighter",
    ranks: [
      [/^firefighter trainee$/, 0, "Trainee"],
      [/^firefighter$/, 1, "Firefighter"],
      [/^fire engineer$/, 2, "Engineer"],
      [/^fire captain$/, 3, "Captain"],
      [/^(?:fire )?battalion chief$/, 4, "Battalion Chief"],
      [/^fire division chief$/, 5, "Division Chief"],
    ],
  },
];

export interface LevelInfo {
  /** 0 = Trainee/Apprentice, 1 to 5 = I to V. */
  numeric: number | null;
  /** Rank word: "assistant", "senior", "lead", ... */
  rank: string | null;
  /** "supervisor" | "superintendent" | "manager" when it acts as a level. */
  role: string | null;
  /** Position in a sworn rank table. */
  sworn: number | null;
  /** Display label: "II", "Trainee", "Senior", "Supervisor", "Sergeant"; null for the plain title. */
  label: string | null;
}

export interface ParsedClassTitle {
  /** Expanded title, every token (career-type keywords match this). */
  canonical: string;
  /** Title minus level and employment markers, unfolded ("public works maintenance worker"). */
  base: string;
  /** Grouping key: `base` with plurals folded ("public work maintenance worker"). */
  key: string;
  level: LevelInfo;
  track: Track;
  /** The employment type was stated by the schedule (classes.json employment_type is not "unknown"). */
  track_explicit: boolean;
  confidential: boolean;
  /** A duplicate that collapses into the plain class at the same level, when there is one. */
  variant: "confidential" | "flsa" | null;
  /** Sworn rank family id. */
  family: string | null;
}

const ROMAN = ["Trainee", "I", "II", "III", "IV", "V"] as const;

function foldToken(t: string): string {
  return t
    .split("/")
    .map((w) => {
      if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
      if (w.length > 3 && w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
      return w;
    })
    .join("/");
}

/** Grouping key for a base: plural "s" folded on every word. */
export function foldKey(base: string): string {
  return base.split(" ").map(foldToken).join(" ");
}

function stemWord(w: string): string {
  let s = w;
  for (let pass = 0; pass < 2; pass++) s = s.replace(/(?:ing|ers?|ants?)$/, "");
  return s.length >= 4 ? s : w;
}

function expandWord(w: string): string {
  return SERIES_EXPANSIONS[w] ?? w;
}

function isConfidentialClass(cls: Pick<GovClass, "confidential" | "bargaining_unit">): boolean {
  return cls.confidential || /confidential/i.test(cls.bargaining_unit ?? "");
}

/** Title text before normalizeTitle: variant suffixes off, camelCase split, inverted rank words moved to the front. */
function preClean(cls: Pick<GovClass, "title" | "confidential" | "bargaining_unit">): { text: string; variant: ParsedClassTitle["variant"] } {
  let t = cls.title;
  let variant: ParsedClassTitle["variant"] = null;
  if (isConfidentialClass(cls)) {
    variant = "confidential";
    // County: "Office Assistant-C", "Accounting Technician-CC", "Senior Accounting TechnicianCC".
    t = t.replace(/(?:\s*-\s*|\s+|(?<=[a-z]))C{1,2}$/, "");
  }
  const flsa = /\s*-\s*N?E$/.exec(t);
  if (flsa) {
    t = t.slice(0, flsa.index);
    variant ??= "flsa";
  }
  t = t.replace(/([a-z])([A-Z])/g, "$1 $2"); // "ClinicianIII", "PublicHlth"
  const inverted = /^(.*?\S)\s*(?:,|\s-|-\s)\s*(assistant|associate|principal|senior|junior|lead|supervising|chief|sr\.?)\s*$/i.exec(t);
  if (inverted && inverted[1] && inverted[2]) t = `${inverted[2]} ${inverted[1]}`;
  return { text: t, variant };
}

function canonicalTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const raw of normalizeTitle(text).split(" ")) {
    for (const part of raw.split("-")) {
      if (part === "") continue;
      const word = part.split("/").map(expandWord).join("/");
      if (word === "leadwork" || word === "leadworker") tokens.push("worker", "lead");
      else tokens.push(word);
    }
  }
  // normalize.ts reads "Tech" as "technical" unless a level numeral follows it directly; in
  // "Operating Room Tech I-PDP", "Emergency Room Tech - PDP" and "Engineering Tech. Sr." it is the noun.
  return tokens.map((t, i) => {
    const next = tokens[i + 1];
    const nounContext = next === undefined || /^[1-5]$/.test(next) || NOUN_FOLLOWERS.has(next);
    return t === "technical" && i > 0 && nounContext ? "technician" : t;
  });
}

/** Words after "technical" that show it was the noun "Tech": a level numeral, an employment marker, a unit suffix. */
const NOUN_FOLLOWERS = new Set(["pdp", "per", "p/t", "pt", "part", "seasonal", "temporary", "senior", "lead", "trainee"]);

const TRACK_MARKERS: readonly (readonly [readonly string[], Track])[] = [
  [["per", "diem"], "per_diem"],
  [["pdp"], "per_diem"],
  [["extra", "help"], "temporary"],
  [["part", "time"], "part_time"],
  [["p/t"], "part_time"],
  [["pt"], "part_time"],
  [["seasonal"], "seasonal"],
  [["temporary"], "temporary"],
  [["temp"], "temporary"],
];

function removeTrackMarkers(tokens: string[]): { tokens: string[]; marker: Track | null } {
  let out = [...tokens];
  let marker: Track | null = null;
  for (const [phrase, track] of TRACK_MARKERS) {
    for (let i = 0; i + phrase.length <= out.length; i++) {
      if (phrase.every((p, j) => out[i + j] === p)) {
        out = [...out.slice(0, i), ...out.slice(i + phrase.length)];
        marker ??= track;
        i--;
      }
    }
  }
  return { tokens: out, marker };
}

function trackFor(employment: EmploymentType, marker: Track | null): { track: Track; explicit: boolean } {
  if (employment === "full_time") return { track: "regular", explicit: true };
  if (employment !== "unknown") return { track: employment, explicit: true };
  return { track: marker ?? "regular", explicit: false };
}

function capitalize(w: string): string {
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** Parse a class title into series key, level, employment track and variant. Deterministic. */
export function parseClassTitle(cls: Pick<GovClass, "title" | "confidential" | "bargaining_unit" | "employment_type">): ParsedClassTitle {
  const { text, variant } = preClean(cls);
  const all = canonicalTokens(text);
  const canonical = all.join(" ");
  const { tokens: unmarked, marker } = removeTrackMarkers(all);
  const { track, explicit } = trackFor(cls.employment_type, marker);
  const confidential = isConfidentialClass(cls);
  const level: LevelInfo = { numeric: null, rank: null, role: null, sworn: null, label: null };
  let tokens = unmarked.length > 0 ? unmarked : all;

  const joined = tokens.join(" ");
  for (const family of RANK_FAMILIES) {
    for (const [re, rank, label, unit] of family.ranks) {
      if (re.test(joined) && (!unit || unit.test(cls.bargaining_unit ?? ""))) {
        level.sworn = rank;
        level.label = label;
        return { canonical, base: family.key, key: family.key, level, track, track_explicit: explicit, confidential, variant, family: family.id };
      }
    }
  }

  // Numeral I to V anywhere after the first word ("Technical Specialist I-MB").
  const numerals = tokens.map((t, i) => (i > 0 && /^[1-5]$/.test(t) ? i : -1)).filter((i) => i >= 0);
  if (numerals.length === 1 && numerals[0] !== undefined) {
    level.numeric = Number(tokens[numerals[0]]);
    tokens = tokens.filter((_, i) => i !== numerals[0]);
  }
  // Trailing Trainee / Apprentice / Lead / Senior.
  const last = tokens[tokens.length - 1];
  if (tokens.length > 1 && (last === "trainee" || last === "apprentice") && level.numeric === null) {
    level.numeric = 0;
    tokens = tokens.slice(0, -1);
  } else if (tokens.length > 1 && (last === "lead" || last === "senior")) {
    level.rank = last;
    tokens = tokens.slice(0, -1);
  }
  // Leading rank word.
  const first = tokens[0];
  if (level.rank === null && first !== undefined && PREFIX_RANKS[first] !== undefined && tokens.length > 1) {
    const rest = tokens.slice(1);
    const blocked =
      rest[0] === "to" ||
      (first === "senior" && rest[0] !== undefined && SENIOR_NOT_RANK_BEFORE.has(rest[0])) ||
      (first !== "senior" && isExecutiveBase(rest)) ||
      // "Chief Operations Officer", "Chief Deputy Executive Officer": C-suite titles, not a level.
      (first === "chief" && rest.includes("officer"));
    if (!blocked) {
      level.rank = first;
      tokens = rest;
    }
  }
  // Supervisor / Superintendent / Manager as a level (titles without a numeral only).
  if (level.numeric === null && tokens.length > 1) {
    const tail = tokens[tokens.length - 1];
    const head = tokens[0];
    const roleOk = (base: string[]) =>
      base.length > 0 &&
      !ROLE_BASE_BLOCKED_FIRST.has(base[0] ?? "") &&
      !(base.length === 1 && ROLE_BASE_STOP.has(base[0] ?? "")) &&
      !["and", "of", "the", "to"].includes(base[base.length - 1] ?? "");
    if (tail !== undefined && ROLE_WORDS[tail] !== undefined && roleOk(tokens.slice(0, -1))) {
      level.role = tail;
      tokens = tokens.slice(0, -1);
    } else if (head !== undefined && (head === "supervisor" || head === "manager") && roleOk(tokens.slice(1))) {
      level.role = head; // "Manager-Network Operations", "Supervisor-Public Works Maint"
      tokens = tokens.slice(1);
    }
  }

  const labels: string[] = [];
  if (level.rank) labels.push(capitalize(level.rank));
  if (level.role) labels.push(capitalize(level.role));
  if (level.numeric !== null) labels.push(ROMAN[level.numeric] ?? String(level.numeric));
  level.label = labels.length > 0 ? labels.join(" ") : null;
  const base = tokens.join(" ");
  return { canonical, base, key: foldKey(base), level, track, track_explicit: explicit, confidential, variant, family: null };
}

/** Same level in the same lane: parallel classes, never linked to each other. */
function signature(level: LevelInfo): string {
  return [level.numeric ?? "-", level.rank ?? "-", level.role ?? "-", level.sworn ?? "-"].join("|");
}

/**
 * Levels that contradict an edge's direction: both numerals, both rank-table positions, or both
 * rank words (no rank word = between Assistant and Senior) in the opposite order.
 */
export function levelOrderConflict(from: LevelInfo, to: LevelInfo): boolean {
  if (from.sworn !== null && to.sworn !== null) return to.sworn < from.sworn;
  if (from.numeric !== null && to.numeric !== null) return to.numeric < from.numeric;
  if (from.role !== null && to.role !== null) {
    const r = (l: LevelInfo) => (ROLE_WORDS[l.role ?? ""] ?? 0) + (l.rank ? ((PREFIX_RANKS[l.rank] ?? NO_RANK_SCORE) - NO_RANK_SCORE) / 10 : 0);
    return r(to) < r(from);
  }
  if (from.numeric === null && to.numeric === null && from.role === null && to.role === null) {
    const r = (l: LevelInfo) => (l.rank ? (PREFIX_RANKS[l.rank] ?? NO_RANK_SCORE) : NO_RANK_SCORE);
    return r(to) < r(from);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Output schema
// ---------------------------------------------------------------------------

export const CareerTypeLinkSchema = z.object({
  career_type: Slug,
  match_basis: z.literal("keyword"),
  reviewed: z.literal(false),
  /** career-type-map.ts rule id. */
  rule: z.string().min(1),
  class_keys: z.array(ClassKey).min(1),
});
export type CareerTypeLink = z.infer<typeof CareerTypeLinkSchema>;

export const ClassCareerTypeSchema = z.object({
  class_key: ClassKey,
  career_type: Slug,
  match_basis: z.literal("keyword"),
  reviewed: z.literal(false),
  rule: z.string().min(1),
});
export type ClassCareerType = z.infer<typeof ClassCareerTypeSchema>;

export const SeriesMemberSchema = z.object({
  key: ClassKey,
  title: z.string().min(1),
  level: z.string().min(1).nullable(),
  track: z.enum(TRACKS),
  lane: z.enum(["staff", "supervisory"]),
  confidential: z.boolean(),
  pay: PayPointSchema.nullable(),
  /** The node this duplicate was merged into (confidential or FLSA duplicate at the same level). */
  collapsed_into: ClassKey.nullable(),
  /** How a supervisory title joined this series. */
  attached_by: z.enum(["exact", "stem", "plus_one", "plus_one_multi"]).nullable(),
});
export type SeriesMember = z.infer<typeof SeriesMemberSchema>;

export const SeriesSchema = z.object({
  slug: Slug,
  name: z.string().min(1),
  /** title: by title pattern; rank_family: sworn rank table; supervisory: supervisory titles sharing a base. */
  kind: z.enum(["title", "rank_family", "supervisory"]),
  /** Grouping key (folded base title). */
  key: z.string().min(1),
  /** Every member, lowest pay first (annual_max, then annual_min); classes without comparable pay last. */
  class_keys: z.array(ClassKey).min(2),
  members: z.array(SeriesMemberSchema).min(2),
  career_types: z.array(CareerTypeLinkSchema),
});
export type Series = z.infer<typeof SeriesSchema>;

export const LadderEdgeSchema = z.object({
  from_key: ClassKey,
  to_key: ClassKey,
  relation: z.literal("qualifies_for"),
  basis_section: z.literal("title_pattern"),
  basis_text: z.string().min(1),
  derived_by: z.literal(SERIES_DERIVED_BY),
  /** 0..1: how clean the title pattern is (numerals 0.9, rank words 0.75, sworn ranks 0.7, supervisory 0.4 to 0.55). */
  confidence: z.number().min(0).max(1),
  review_status: z.literal("proposed"),
  required_years: z.null(),
  series_slug: Slug,
  /** Which pattern produced the edge, e.g. "numeral I to II". */
  reason: z.string().min(1),
  pay_check: z.object({ from: PayPointSchema, to: PayPointSchema }),
});
export type LadderEdge = z.infer<typeof LadderEdgeSchema>;

export const UnmappedSeriesSchema = z.object({ slug: Slug, name: z.string().min(1), class_count: z.number().int().min(2) });

export const SeriesFileSchema = z
  .object({
    agency: Slug,
    derived_by: z.literal(SERIES_DERIVED_BY),
    source: z.object({
      classes_file: z.string().min(1),
      classes_generated_at: z.string().min(1),
      parser: z.object({ name: z.string().min(1), version: z.string().min(1) }),
    }),
    counts: z.object({
      classes: z.number().int().nonnegative(),
      series: z.number().int().nonnegative(),
      classes_in_series: z.number().int().nonnegative(),
      edges: z.number().int().nonnegative(),
      class_career_types: z.number().int().nonnegative(),
    }),
    series: z.array(SeriesSchema),
    edges: z.array(LadderEdgeSchema),
    class_career_types: z.array(ClassCareerTypeSchema),
    /** The 30 largest series with no career type: input for new government career types. */
    unmapped_top: z.array(UnmappedSeriesSchema).max(30),
    /** Pairs that were not linked, for review. */
    review: z.object({
      level_order_conflicts: z.array(z.object({ series_slug: Slug, from_key: ClassKey, to_key: ClassKey, note: z.string() })),
      equal_pay: z.array(z.object({ series_slug: Slug, keys: z.array(ClassKey).min(2) })),
      ambiguous_supervisory: z.array(z.object({ class_key: ClassKey, base: z.string(), candidates: z.array(z.string()).min(2) })),
      /**
       * Edges a pattern check found suspect: dropped (a numeral gap over a level that exists in the
       * lane but is out of pay order) or kept at lower confidence (the skipped level exists only as
       * variant titles; the upper class starts below the lower class's minimum; a supervisory edge
       * skips a superintendent title).
       */
      edges_to_review: z.array(
        z.object({ series_slug: Slug, from_key: ClassKey, to_key: ClassKey, action: z.enum(["dropped", "kept_lower_confidence"]), note: z.string().min(1) }),
      ),
    }),
  })
  .superRefine((file, ctx) => {
    const slugs = new Set<string>();
    const memberOf = new Map<string, string>();
    file.series.forEach((s, i) => {
      if (slugs.has(s.slug)) ctx.addIssue({ code: "custom", message: `duplicate series slug ${s.slug}`, path: ["series", i, "slug"] });
      slugs.add(s.slug);
      for (const k of s.class_keys) {
        const other = memberOf.get(k);
        if (other) ctx.addIssue({ code: "custom", message: `class ${k} is in ${other} and ${s.slug}`, path: ["series", i, "class_keys"] });
        memberOf.set(k, s.slug);
      }
    });
    file.edges.forEach((e, i) => {
      if (e.from_key === e.to_key) ctx.addIssue({ code: "custom", message: `self edge ${e.from_key}`, path: ["edges", i] });
      if (memberOf.get(e.from_key) !== e.series_slug || memberOf.get(e.to_key) !== e.series_slug) {
        ctx.addIssue({ code: "custom", message: `edge ${e.from_key} -> ${e.to_key} is not inside series ${e.series_slug}`, path: ["edges", i] });
      }
      if (!paysMore(e.pay_check.to, e.pay_check.from)) {
        ctx.addIssue({ code: "custom", message: `edge ${e.from_key} -> ${e.to_key} does not increase pay`, path: ["edges", i] });
      }
    });
    if (file.counts.series !== file.series.length) ctx.addIssue({ code: "custom", message: "counts.series mismatch", path: ["counts", "series"] });
    if (file.counts.edges !== file.edges.length) ctx.addIssue({ code: "custom", message: "counts.edges mismatch", path: ["counts", "edges"] });
  });
export type SeriesFile = z.infer<typeof SeriesFileSchema>;

// ---------------------------------------------------------------------------
// Building series and edges
// ---------------------------------------------------------------------------

export type CareerTypeMatcher = (cls: GovClass, parsed: ParsedClassTitle) => { career_type: string; rule: string }[];

interface Node {
  cls: GovClass;
  parsed: ParsedClassTitle;
  pay: PayPoint | null;
  lane: "staff" | "supervisory";
  attachedBy: SeriesMember["attached_by"];
  collapsedInto: string | null;
  also: string[];
}

/** An edge whose upper class starts above 1.25 x the lower class's top pay loses 0.1 confidence. */
export const LARGE_PAY_STEP = 1.25;

const ATTACH_CONFIDENCE: Readonly<Record<NonNullable<SeriesMember["attached_by"]> | "supervisory_only", number>> = {
  exact: 0.55,
  stem: 0.5,
  plus_one: 0.5,
  plus_one_multi: 0.4,
  supervisory_only: 0.45,
};

const SERIES_ACRONYMS = ["PWA", "PCC", "CSS", "HS", "MB", "PH", "PI", "EH", "TC", "CC", "NE", "PDP", "ER", "OR", "MH", "IPU", "HSA", "AQ", "B/S"];

/**
 * Display name from the expanded base. Possessives come back from the member titles
 * ("sheriffs records technician" -> "Sheriff's Records Technician"); "POST" (an acronym in
 * normalize.ts) reads as a word in "Post Graduate".
 */
export function seriesName(base: string, memberTitles: readonly string[] = []): string {
  const possessive = new Map<string, string>();
  for (const t of memberTitles) {
    for (const m of t.matchAll(/\b([A-Za-z]+)'s\b/g)) {
      if (m[1]) possessive.set(`${m[1].toLowerCase()}s`, `${m[1].charAt(0).toUpperCase()}${m[1].slice(1).toLowerCase()}'s`);
    }
  }
  return titleCase(base, { extraAcronyms: SERIES_ACRONYMS })
    .split(" ")
    .map((w) => possessive.get(w.toLowerCase()) ?? w)
    .join(" ")
    .replace(/\bPOST Graduate\b/, "Post Graduate");
}

function levelText(l: LevelInfo): string {
  return l.label ?? "base title";
}

function edgeReason(from: LevelInfo, to: LevelInfo, family: string | null): { reason: string; confidence: number } {
  if (family) return { reason: `${family} rank ${from.label ?? "?"} to ${to.label ?? "?"}`, confidence: 0.7 };
  if (from.numeric !== null && to.numeric !== null && from.rank === null && to.rank === null) {
    const consecutive = to.numeric === from.numeric + 1;
    return { reason: `level ${levelText(from)} to ${levelText(to)}`, confidence: consecutive ? (from.numeric === 0 ? 0.85 : 0.9) : 0.8 };
  }
  if (from.numeric !== null && to.numeric === null) return { reason: `top numbered level ${levelText(from)} to ${levelText(to)}`, confidence: 0.7 };
  if (from.numeric === null && to.numeric === null) return { reason: `rank ${levelText(from)} to ${levelText(to)}`, confidence: 0.75 };
  return { reason: `${levelText(from)} to ${levelText(to)}`, confidence: 0.6 };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * The rule for linking two nodes, apart from pay: same employment track (or part-time/seasonal to
 * full-time when both classes state their type), same confidentiality, different classes.
 */
export function tracksMayLink(
  from: Pick<ParsedClassTitle, "track" | "track_explicit" | "confidential">,
  to: Pick<ParsedClassTitle, "track" | "track_explicit" | "confidential">,
  toEmployment: EmploymentType,
): boolean {
  if (from.confidential !== to.confidential) return false;
  if (from.track === to.track) return true;
  return (from.track === "part_time" || from.track === "seasonal") && from.track_explicit && to.track_explicit && toEmployment === "full_time";
}

/**
 * Department names: "Public Works Supervisor" could supervise any public works series, so a
 * supervisory title with one of these bases joins a staff series only on an exact or stem match.
 */
const DEPARTMENT_BASES = new Set(
  [
    "public works",
    "community services",
    "community development",
    "recreation",
    "parks",
    "parks and recreation",
    "human resources",
    "information technology",
    "information systems",
    "it",
    "administrative services",
    "finance",
    "planning",
    "engineering",
    "building",
    "fleet",
    "facilities",
    "police support services",
  ].map(foldKey),
);

/** A supervisory step pays at most this multiple of the staff series' top pay (annual_min vs annual_max). */
export const MAX_SUPERVISORY_PAY_STEP = 1.5;

/**
 * Where a supervisory title (Supervisor, Superintendent, Manager) belongs, in order:
 * 1. exact: the staff series with the same base ("Lifeguard - Pool" + "Lifeguard- Pool Supervisor");
 * 2. stem: same words, last word with the same stem ("Planning Manager" -> Planner, "Accounting
 *    Manager" -> Accountant, "Engineering Manager" -> Engineer);
 * 3. plus_one: the only staff series whose title extends the base ("Warehouse Supervisor" ->
 *    Warehouse Coordinator), or plus_one_multi: the only such series with two or more classes.
 * Department bases skip step 3. Executive series are never a target, and a target is dropped
 * when the supervisory class's minimum is above 1.5 x the series' top pay (a different occupation:
 * "Pharmacy Supervisor" is a pharmacist, not a pharmacy technician). No target: the title joins a
 * supervisory-only series of its own base.
 */
export function attachSupervisory(
  key: string,
  pay: PayPoint | null,
  staffCount: ReadonlyMap<string, number>,
  staffTopPay: ReadonlyMap<string, number>,
): { target: { key: string; attachedBy: SeriesMember["attached_by"] } | null; ambiguous: string[] } {
  const plausible = (k: string) => {
    const top = staffTopPay.get(k);
    return pay === null || top === undefined || pay.annual_min <= top * MAX_SUPERVISORY_PAY_STEP;
  };
  const candidates = [...staffCount.keys()].filter((k) => !isExecutiveBase(k.split(" ")) && plausible(k));
  const b = key.split(" ");
  const lastB = b[b.length - 1] ?? "";
  if (candidates.includes(key)) return { target: { key, attachedBy: "exact" }, ambiguous: [] };
  const stems = candidates.filter((k) => {
    const t = k.split(" ");
    return t.length === b.length && t.slice(0, -1).join(" ") === b.slice(0, -1).join(" ") && stemWord(t[t.length - 1] ?? "") === stemWord(lastB);
  });
  if (stems.length === 1 && stems[0]) return { target: { key: stems[0], attachedBy: "stem" }, ambiguous: [] };
  if (stems.length > 1) return { target: null, ambiguous: stems.sort() };
  if (DEPARTMENT_BASES.has(key)) return { target: null, ambiguous: [] };
  const extended = candidates.filter((k) => k.startsWith(`${key} `));
  const multi = extended.filter((k) => (staffCount.get(k) ?? 0) >= 2);
  if (extended.length === 1 && extended[0]) return { target: { key: extended[0], attachedBy: "plus_one" }, ambiguous: [] };
  if (multi.length === 1 && multi[0]) return { target: { key: multi[0], attachedBy: "plus_one_multi" }, ambiguous: [] };
  return { target: null, ambiguous: extended.length > 1 ? extended.sort() : [] };
}

export interface BuildSeriesOptions {
  /** Repo-relative path of the classes file, recorded in the output. */
  classesFile: string;
  matchCareerTypes: CareerTypeMatcher;
}

/** Build series.json for one agency's classes.json. Pure and deterministic. */
export function buildAgencySeries(file: ClassesFile, opts: BuildSeriesOptions): SeriesFile {
  const agency = file.agency.slug;
  const parsed = new Map<string, ParsedClassTitle>();
  for (const c of file.classes) parsed.set(c.key, parseClassTitle(c));
  const parsedAll = [...file.classes].map((c) => ({ cls: c, parsed: parsed.get(c.key) as ParsedClassTitle }));

  // Staff series keys (non-supervisory titles), how many classes each has and its top pay.
  const staffCount = new Map<string, number>();
  const staffTopPay = new Map<string, number>();
  for (const c of file.classes) {
    const p = parsed.get(c.key);
    if (!p || p.level.role !== null) continue;
    staffCount.set(p.key, (staffCount.get(p.key) ?? 0) + 1);
    const pay = comparablePay(c);
    if (pay) staffTopPay.set(p.key, Math.max(staffTopPay.get(p.key) ?? 0, pay.annual_max));
  }

  // Supervisory titles join the series they supervise when exactly one fits (see attachSupervisory).
  const ambiguous: SeriesFile["review"]["ambiguous_supervisory"] = [];
  const seriesKeyOf = new Map<string, { key: string; attachedBy: SeriesMember["attached_by"] }>();
  for (const c of file.classes) {
    const p = parsed.get(c.key);
    if (!p) continue;
    if (p.level.role === null) {
      seriesKeyOf.set(c.key, { key: p.key, attachedBy: null });
      continue;
    }
    const result = attachSupervisory(p.key, comparablePay(c), staffCount, staffTopPay);
    if (result.ambiguous.length > 1) ambiguous.push({ class_key: c.key, base: p.base, candidates: result.ambiguous });
    seriesKeyOf.set(c.key, result.target ?? { key: `${p.key} #supervisory`, attachedBy: null });
  }

  // Group nodes by series key.
  const groups = new Map<string, Node[]>();
  for (const c of file.classes) {
    const p = parsed.get(c.key);
    const s = seriesKeyOf.get(c.key);
    if (!p || !s) continue;
    const node: Node = {
      cls: c,
      parsed: p,
      pay: comparablePay(c),
      lane: p.level.role === null ? "staff" : "supervisory",
      attachedBy: s.attachedBy,
      collapsedInto: null,
      also: [],
    };
    const list = groups.get(s.key) ?? [];
    list.push(node);
    groups.set(s.key, list);
  }

  const series: Series[] = [];
  const edges: LadderEdge[] = [];
  const levelConflicts: SeriesFile["review"]["level_order_conflicts"] = [];
  const equalPay: SeriesFile["review"]["equal_pay"] = [];
  const edgesToReview: SeriesFile["review"]["edges_to_review"] = [];
  const classCareerTypes: ClassCareerType[] = [];
  const usedSlugs = new Set<string>();

  for (const [groupKey, nodesAll] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    // Collapse confidential / FLSA duplicates into the plain class at the same level and track.
    const plainBySig = new Map<string, Node[]>();
    for (const n of nodesAll) {
      if (n.parsed.variant !== null) continue;
      const sig = `${n.parsed.track}|${n.lane}|${signature(n.parsed.level)}`;
      plainBySig.set(sig, [...(plainBySig.get(sig) ?? []), n]);
    }
    for (const n of nodesAll) {
      if (n.parsed.variant === null) continue;
      const plain = plainBySig.get(`${n.parsed.track}|${n.lane}|${signature(n.parsed.level)}`);
      if (plain && plain.length === 1 && plain[0]) {
        n.collapsedInto = plain[0].cls.key;
        plain[0].also.push(n.cls.key);
      }
    }
    const nodes = nodesAll.filter((n) => n.collapsedInto === null);
    if (nodes.length < 2) continue;

    const supervisoryOnly = groupKey.endsWith(" #supervisory");
    const family = nodes[0]?.parsed.family ?? null;
    const familyDef = family ? RANK_FAMILIES.find((f) => f.id === family) : undefined;
    const kind: Series["kind"] = familyDef ? "rank_family" : supervisoryOnly ? "supervisory" : "title";

    // Name and slug from the most common unfolded base among staff members.
    const baseCounts = new Map<string, number>();
    for (const n of nodes.filter((x) => x.lane === "staff" || supervisoryOnly)) baseCounts.set(n.parsed.base, (baseCounts.get(n.parsed.base) ?? 0) + 1);
    const base = [...baseCounts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? groupKey;
    const titles = nodesAll.map((n) => n.cls.title);
    const name = familyDef ? familyDef.name : supervisoryOnly ? `${seriesName(base, titles)} (supervisory)` : seriesName(base, titles);
    let slug = familyDef ? familyDef.id : slugify(supervisoryOnly ? `${base} supervisory` : base) || "series";
    for (let i = 2; usedSlugs.has(slug); i++) slug = `${slugify(familyDef ? familyDef.id : base)}-${i}`;
    usedSlugs.add(slug);

    // Order: priced nodes by pay; classes without comparable pay last, by key.
    const priced = nodes.filter((n) => n.pay !== null).sort((a, b) => comparePayAsc(a.pay as PayPoint, b.pay as PayPoint) || (a.cls.key < b.cls.key ? -1 : 1));
    const unpriced = nodes.filter((n) => n.pay === null).sort((a, b) => (a.cls.key < b.cls.key ? -1 : 1));
    const ordered = [...priced, ...unpriced];

    // Edges per lane (track x confidentiality x staff/supervisory): consecutive tiers of distinct levels.
    const lanes = new Map<string, Node[]>();
    for (const n of priced) {
      const lane = `${n.parsed.track}|${n.parsed.confidential}|${n.lane}`;
      lanes.set(lane, [...(lanes.get(lane) ?? []), n]);
    }
    const seriesEdges: LadderEdge[] = [];
    const laneKey = (n: Node) => `${n.parsed.track}|${n.parsed.confidential}|${n.lane}`;
    const pushEdge = (from: Node, to: Node, reason: string, confidence: number) => {
      if (from.cls.key === to.cls.key || !from.pay || !to.pay) return;
      if (!tracksMayLink(from.parsed, to.parsed, to.cls.employment_type)) return;
      if (!paysMore(to.pay, from.pay)) return;
      if (levelOrderConflict(from.parsed.level, to.parsed.level)) {
        levelConflicts.push({ series_slug: slug, from_key: from.cls.key, to_key: to.cls.key, note: `pay order puts ${levelText(to.parsed.level)} above ${levelText(from.parsed.level)}` });
        return;
      }
      if (seriesEdges.some((e) => e.from_key === from.cls.key && e.to_key === to.cls.key)) return;
      const review = (action: "dropped" | "kept_lower_confidence", note: string) =>
        edgesToReview.push({ series_slug: slug, from_key: from.cls.key, to_key: to.cls.key, action, note });
      const checks = edgeChecks(from, to, lanes.get(laneKey(from)) ?? [], parsedAll);
      if (checks.drop) {
        review("dropped", checks.drop);
        return;
      }
      const future = from.pay.basis === "future_variant" || to.pay.basis === "future_variant";
      const bigStep = to.pay.annual_min > from.pay.annual_max * LARGE_PAY_STEP;
      const notes = [future ? "pay compared on a future-dated schedule row" : null, bigStep ? "large pay step (no range overlap)" : null, ...checks.lower.map((l) => l.note)].filter((x) => x !== null);
      const penalty = checks.lower.reduce((sum, l) => sum + l.penalty, 0);
      if (checks.lower.length > 0) review("kept_lower_confidence", checks.lower.map((l) => l.note).join("; "));
      seriesEdges.push({
        from_key: from.cls.key,
        to_key: to.cls.key,
        relation: "qualifies_for",
        basis_section: "title_pattern",
        basis_text: SERIES_BASIS_TEXT,
        derived_by: SERIES_DERIVED_BY,
        confidence: round2(Math.max(0.1, confidence - (future ? 0.1 : 0) - (bigStep ? 0.1 : 0) - penalty)),
        review_status: "proposed",
        required_years: null,
        series_slug: slug,
        reason: [reason, ...notes].join("; "),
        pay_check: { from: from.pay, to: to.pay },
      });
    };

    const tiersOf = (laneNodes: Node[]): Node[][] => {
      const bySig = new Map<string, Node[]>();
      for (const n of laneNodes) {
        const sig = signature(n.parsed.level);
        bySig.set(sig, [...(bySig.get(sig) ?? []), n]);
      }
      return [...bySig.values()].sort((a, b) => comparePayAsc(a[0]?.pay as PayPoint, b[0]?.pay as PayPoint));
    };

    for (const [laneId, laneNodes] of lanes) {
      const tiers = tiersOf(laneNodes);
      for (const tier of tiers) {
        if (tier.length > 1) equalPayOrParallel(tier, slug, equalPay);
      }
      for (let i = 0; i + 1 < tiers.length; i++) {
        const lower = tiers[i] ?? [];
        const upper = tiers[i + 1] ?? [];
        for (const from of lower) {
          for (const to of upper) {
            if (from.pay && to.pay && !paysMore(to.pay, from.pay) && !paysMore(from.pay, to.pay)) {
              equalPay.push({ series_slug: slug, keys: [from.cls.key, to.cls.key] });
              continue;
            }
            const isSupervisory = laneId.endsWith("|supervisory");
            const r = edgeReason(from.parsed.level, to.parsed.level, family);
            const conf = isSupervisory ? ATTACH_CONFIDENCE[to.attachedBy ?? "supervisory_only"] : r.confidence;
            pushEdge(from, to, isSupervisory ? `supervisory ${levelText(from.parsed.level)} to ${levelText(to.parsed.level)}` : r.reason, conf);
          }
        }
      }
      // Bridge: the staff lane's best-paid class below each supervisory lane's first tier.
      if (laneId.endsWith("|supervisory")) {
        const staffLane = lanes.get(laneId.replace(/\|supervisory$/, "|staff"));
        const firstTier = tiers[0] ?? [];
        if (staffLane && staffLane.length > 0) {
          for (const to of firstTier) {
            if (!to.pay) continue;
            const below = staffLane.filter((s) => s.pay && to.pay && paysMore(to.pay, s.pay));
            const top = below.sort((a, b) => comparePayAsc(a.pay as PayPoint, b.pay as PayPoint))[below.length - 1];
            if (top) pushEdge(top, to, `${levelText(top.parsed.level)} to supervisory ${levelText(to.parsed.level)}`, ATTACH_CONFIDENCE[to.attachedBy ?? "supervisory_only"]);
          }
        }
      }
    }

    // Part-time or seasonal to full-time: only when both schedules state the type (tracksMayLink).
    // The part-time lane's best-paid class links to the lowest-paid full-time class above it.
    for (const [laneId, laneNodes] of lanes) {
      const [track, conf, lane] = laneId.split("|");
      if ((track !== "part_time" && track !== "seasonal") || lane !== "staff") continue;
      const fullTime = (lanes.get(`regular|${conf}|staff`) ?? []).filter((n) => n.cls.employment_type === "full_time");
      const top = [...laneNodes].sort((a, b) => comparePayAsc(a.pay as PayPoint, b.pay as PayPoint))[laneNodes.length - 1];
      if (!top?.pay || !top.parsed.track_explicit) continue;
      const above = fullTime.filter((n) => n.pay && top.pay && paysMore(n.pay, top.pay)).sort((a, b) => comparePayAsc(a.pay as PayPoint, b.pay as PayPoint));
      const to = above[0];
      if (to) pushEdge(top, to, `${track === "seasonal" ? "seasonal" : "part-time"} ${levelText(top.parsed.level)} to full-time ${levelText(to.parsed.level)}`, 0.6);
    }

    // Career types.
    const ctByType = new Map<string, { rule: string; keys: string[] }>();
    for (const n of nodesAll) {
      for (const m of opts.matchCareerTypes(n.cls, n.parsed)) {
        classCareerTypes.push({ class_key: n.cls.key, career_type: m.career_type, match_basis: "keyword", reviewed: false, rule: m.rule });
        const entry = ctByType.get(m.career_type) ?? { rule: m.rule, keys: [] };
        entry.keys.push(n.cls.key);
        ctByType.set(m.career_type, entry);
      }
    }

    const members: SeriesMember[] = [];
    const classKeys: string[] = [];
    for (const n of ordered) {
      for (const m of [n, ...nodesAll.filter((x) => x.collapsedInto === n.cls.key)]) {
        classKeys.push(m.cls.key);
        members.push({
          key: m.cls.key,
          title: m.cls.title,
          level: m.parsed.level.label,
          track: m.parsed.track,
          lane: m.lane,
          confidential: m.parsed.confidential,
          pay: m.pay,
          collapsed_into: m.collapsedInto,
          attached_by: m.attachedBy,
        });
      }
    }

    series.push({
      slug,
      name,
      kind,
      key: supervisoryOnly ? groupKey.replace(/ #supervisory$/, "") : groupKey,
      class_keys: classKeys,
      members,
      career_types: [...ctByType.entries()]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([career_type, v]) => ({ career_type, match_basis: "keyword" as const, reviewed: false as const, rule: v.rule, class_keys: v.keys })),
    });
    edges.push(...seriesEdges);
  }

  // Career types for classes outside any series.
  const inSeries = new Set(series.flatMap((s) => s.class_keys));
  for (const c of file.classes) {
    if (inSeries.has(c.key)) continue;
    const p = parsed.get(c.key);
    if (!p) continue;
    for (const m of opts.matchCareerTypes(c, p)) {
      classCareerTypes.push({ class_key: c.key, career_type: m.career_type, match_basis: "keyword", reviewed: false, rule: m.rule });
    }
  }
  classCareerTypes.sort((a, b) => (a.class_key < b.class_key ? -1 : a.class_key > b.class_key ? 1 : a.career_type < b.career_type ? -1 : 1));
  series.sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const position = new Map<string, number>();
  for (const s of series) s.class_keys.forEach((k, i) => position.set(k, i));
  const pos = (k: string) => position.get(k) ?? 0;
  edges.sort((a, b) => (a.series_slug < b.series_slug ? -1 : a.series_slug > b.series_slug ? 1 : pos(a.from_key) - pos(b.from_key) || pos(a.to_key) - pos(b.to_key)));

  const unmapped = series
    .filter((s) => s.career_types.length === 0)
    .map((s) => ({ slug: s.slug, name: s.name, class_count: s.class_keys.length }))
    .sort((a, b) => b.class_count - a.class_count || (a.name < b.name ? -1 : 1))
    .slice(0, 30);

  const dedupePairs = (list: SeriesFile["review"]["equal_pay"]) => {
    const seen = new Set<string>();
    return list.filter((e) => {
      const k = `${e.series_slug}|${[...e.keys].sort().join(",")}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };

  return {
    agency,
    derived_by: SERIES_DERIVED_BY,
    source: { classes_file: opts.classesFile, classes_generated_at: file.generated_at, parser: file.parser },
    counts: {
      classes: file.classes.length,
      series: series.length,
      classes_in_series: inSeries.size,
      edges: edges.length,
      class_career_types: classCareerTypes.length,
    },
    series,
    edges,
    class_career_types: classCareerTypes,
    unmapped_top: unmapped,
    review: {
      level_order_conflicts: levelConflicts,
      equal_pay: dedupePairs(equalPay),
      ambiguous_supervisory: ambiguous.sort((a, b) => (a.class_key < b.class_key ? -1 : 1)),
      edges_to_review: edgesToReview.sort((a, b) => (a.series_slug < b.series_slug ? -1 : a.series_slug > b.series_slug ? 1 : a.from_key < b.from_key ? -1 : a.from_key > b.from_key ? 1 : a.to_key < b.to_key ? -1 : 1)),
    },
  };
}

/** Confidence lost when the skipped numeral exists only as variant titles ("Tech II-EH"). */
export const VARIANT_GAP_PENALTY = 0.2;
/** Confidence lost when the upper class starts below the lower class's minimum. */
export const LOWER_START_PENALTY = 0.1;
/** Confidence lost when a supervisory edge skips a superintendent title of the same base. */
export const SKIPPED_ROLE_PENALTY = 0.1;

/**
 * Pattern checks on a proposed edge (docs/public-careers/ingest.md, "Edge checks"):
 * - drop: a numeral gap (I to III) over a level that exists in the same lane; that level is out of
 *   pay order (Account Executive II pays more than III) and is already a level-order conflict.
 * - lower: the skipped numeral exists only as variant titles of the same base in other series
 *   (Resource Mgmt Agy Tech II-EH, -Plng, -B/S); the upper class starts below the lower class's
 *   minimum (Senior Deputy Sheriff to Sheriff's Sergeant); a Supervisor to Manager edge skips a
 *   class titled "<base> Superintendent..." (Moorpark Public Works Superintendent/Inspector).
 */
export function edgeChecks(
  from: { cls: GovClass; parsed: ParsedClassTitle; pay: PayPoint | null },
  to: { cls: GovClass; parsed: ParsedClassTitle; pay: PayPoint | null },
  lane: readonly { cls: GovClass; parsed: ParsedClassTitle }[],
  all: readonly { cls: GovClass; parsed: ParsedClassTitle }[],
): { drop: string | null; lower: { note: string; penalty: number }[] } {
  const lower: { note: string; penalty: number }[] = [];
  const a = from.parsed.level;
  const b = to.parsed.level;
  if (a.numeric !== null && b.numeric !== null && a.rank === null && b.rank === null && b.numeric - a.numeric > 1) {
    const lo = a.numeric;
    const hi = b.numeric;
    const between = (l: LevelInfo) => l.numeric !== null && l.numeric > lo && l.numeric < hi && l.rank === null && l.role === null;
    const inLane = lane.filter((n) => between(n.parsed.level) && n.cls.key !== from.cls.key && n.cls.key !== to.cls.key);
    if (inLane.length > 0) {
      return { drop: `skips ${inLane.map((n) => n.cls.title).join(", ")}, which is out of pay order; review the levels before linking`, lower };
    }
    const prefix = `${from.parsed.key} `;
    const variants = all.filter((n) => n.parsed.key.startsWith(prefix) && between(n.parsed.level));
    if (variants.length > 0) {
      lower.push({ note: `the skipped level exists only as variant titles (${variants.map((n) => n.cls.title).join(", ")})`, penalty: VARIANT_GAP_PENALTY });
    }
  }
  if (from.pay && to.pay && to.pay.annual_min < from.pay.annual_min) {
    lower.push({ note: "the upper class starts below the lower class's minimum", penalty: LOWER_START_PENALTY });
  }
  const roleRank = (l: LevelInfo) => (l.role ? (ROLE_WORDS[l.role] ?? 0) : 0);
  if (a.role !== null && b.role !== null && roleRank(b) - roleRank(a) > 1) {
    const skipped = Object.entries(ROLE_WORDS)
      .filter(([, r]) => r > roleRank(a) && r < roleRank(b))
      .map(([w]) => w);
    const base = from.parsed.base;
    const hits = all.filter((n) => skipped.some((w) => n.parsed.canonical.startsWith(`${base} ${w}`)) && n.cls.key !== from.cls.key && n.cls.key !== to.cls.key);
    if (hits.length > 0) lower.push({ note: `skips ${hits.map((n) => n.cls.title).join(", ")}`, penalty: SKIPPED_ROLE_PENALTY });
  }
  return { drop: null, lower };
}

/** Parallel classes at one level (same signature in one lane) are listed for review when they pay the same. */
function equalPayOrParallel(tier: readonly Node[], slug: string, out: SeriesFile["review"]["equal_pay"]): void {
  const first = tier[0];
  if (!first?.pay) return;
  const same = tier.filter((n) => n.pay && n.pay.annual_max === first.pay?.annual_max && n.pay.annual_min === first.pay?.annual_min);
  if (same.length > 1) out.push({ series_slug: slug, keys: same.map((n) => n.cls.key) });
}
