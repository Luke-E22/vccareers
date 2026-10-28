/**
 * Title and value normalization shared by every public-careers pay schedule parser.
 *
 * Two outputs per title:
 * - `display`: what vccareer shows. The source's own casing, or title case when the source is ALL CAPS
 *   (acronyms such as IT, GIS and HVAC stay upper case). Abbreviations are kept as published.
 * - `normalized`: a matching key, never shown. Lower case, abbreviations expanded (Sr -> senior,
 *   Asst -> assistant, ...), roman numerals I-V as 1-5, "&" as "and", comma-inverted titles turned
 *   around ("Technician, Senior" -> "senior technician") and the confidential marker "(C)" removed.
 */

/** Collapse runs of whitespace (including non-breaking spaces) to one space and trim. */
export function collapseWhitespace(s: string): string {
  return s.replace(/[\s  -​  　]+/g, " ").trim();
}

/** Unicode compatibility form, straight quotes, ASCII hyphens. */
function cleanUnicode(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, "-");
}

/** URL-safe slug: lower case ASCII letters and digits joined by single hyphens. */
export function slugify(s: string): string {
  return cleanUnicode(s)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ---------------------------------------------------------------------------
// Confidential marker
// ---------------------------------------------------------------------------

/** "(C)", "(Conf)", "(Conf.)" and "(Confidential)", in any case, anywhere in the title. */
const CONFIDENTIAL_MARKER = /\(\s*(?:c|conf\.?|confidential)\s*\)/gi;

/**
 * Remove the confidential marker (Oxnard publishes "(C)" duplicates of classes under separate codes)
 * and report whether it was there. A leading "Confidential" that is part of the class name
 * ("Confidential Secretary") is not a marker and is kept.
 */
export function stripConfidentialMarker(raw: string): { title: string; confidential: boolean } {
  const confidential = CONFIDENTIAL_MARKER.test(raw);
  CONFIDENTIAL_MARKER.lastIndex = 0;
  const title = collapseWhitespace(raw.replace(CONFIDENTIAL_MARKER, " ")).replace(/\s+([,)])/g, "$1");
  return { title: title.replace(/[\s,;:-]+$/, ""), confidential };
}

// ---------------------------------------------------------------------------
// Display title (title case for ALL CAPS sources)
// ---------------------------------------------------------------------------

/**
 * Acronyms kept upper case (or in their usual mixed case) when an ALL CAPS title is title-cased.
 * Keys are upper case. Pass `extraAcronyms` to titleCase/displayTitle for agency-specific ones.
 */
export const ACRONYMS: ReadonlyMap<string, string> = new Map(
  [
    "IT", "IS", "ITS", "ITSD", "MIS", "GIS", "CAD", "ERP", "SQL", "AV", "TV", "CCTV", "CATV", "PEG",
    "HR", "HRIS", "EEO", "ADA", "CPA", "CEO", "CFO", "CIO", "COO", "PIO", "DA", "PD", "FD",
    "HVAC", "SCADA", "WWTP", "WTP", "WRP", "CNG", "UAV", "NPDES", "CEQA", "FOG", "OSHA",
    "EMT", "EMS", "EMD", "ALS", "BLS", "CPR", "AED", "RN", "LVN", "LPN", "CNA", "NP", "MD", "ICU",
    "NICU", "ER", "LCSW", "LMFT", "MFT", "MHSA", "AOD", "IHSS", "CPS", "APS", "DCSS", "WIC", "WIOA",
    "CDBG", "HUD", "RMA", "GSA", "HCA", "HSA", "APCD", "LAFCO", "VCMC", "VCHCP", "VCFD", "VCSO",
    "VCERA", "OES", "EOC", "POST", "CPAT", "SWAT", "DUI", "DMV", "GPS", "CSO", "CSI", "QA", "QC",
    "QI", "UR", "ESL", "ASL", "CDL", "PT", "FT", "LT", "PW", "AQ", "BOS", "USA", "US", "CA", "K9",
  ]
    .map((a) => [a, a] as [string, string])
    .concat([
      ["CALWORKS", "CalWORKs"],
      ["CALFRESH", "CalFresh"],
      ["CALPERS", "CalPERS"],
      ["MEDI-CAL", "Medi-Cal"],
      ["HAZMAT", "HazMat"],
    ]),
);

/** Abbreviations that read as words in title case (Sr, Mgr), even though they have no vowels. */
const WORDLIKE_ABBREVIATIONS = new Set([
  "SR", "JR", "MGR", "MGMT", "SUPV", "SUPVR", "SUPVSR", "SPRVSR", "SPVR", "SUPT", "ASST", "ASSOC",
  "ADMIN", "TECH", "COORD", "MAINT", "DEPT", "DIR", "SVC", "SVCS", "SPEC", "REP", "ST", "WKR", "WRKR",
  "ENGR", "ENG", "PUB", "OFF", "OPR", "OPS", "PROG", "PRGM", "CLK", "SECY", "SECR",
]);

// "a" is left out: in job titles a lone A is a grade or class letter ("Operator A"), not an article.
const SMALL_WORDS = new Set(["an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "per", "the", "to", "via", "vs", "with"]);

const ROMAN_UPPER = /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/;

/** True when the string has letters and none of them are lower case. */
export function isAllCaps(s: string): boolean {
  return /[A-Z]/.test(s) && !/[a-z]/.test(s);
}

function caseWord(word: string, isFirst: boolean, acronyms: ReadonlyMap<string, string>): string {
  if (word === "") return word;
  const upper = word.toUpperCase();
  const bare = upper.replace(/\.$/, "");
  const known = acronyms.get(upper) ?? acronyms.get(bare);
  if (known) return known;
  if (ROMAN_UPPER.test(bare)) return upper;
  if (/\d/.test(word)) return upper;
  const lower = word.toLowerCase();
  if (!isFirst && SMALL_WORDS.has(lower)) return lower;
  if (WORDLIKE_ABBREVIATIONS.has(bare)) return capitalize(lower);
  // Two or more letters and no vowel: almost always an acronym (PW, CCTV).
  if (/^[A-Z]{2,}$/.test(bare) && !/[AEIOUY]/.test(bare)) return upper;
  return capitalize(lower);
}

function capitalize(lower: string): string {
  // "sheriff's" -> "Sheriff's"; the letter after an apostrophe stays lower case.
  return lower.replace(/^([^a-z]*)([a-z])/, (_m, pre: string, ch: string) => pre + ch.toUpperCase());
}

/**
 * Title-case a string word by word, keeping acronyms, roman numerals and codes with digits upper
 * case. Words split on spaces, "/", "-" and parentheses are cased independently
 * ("PART-TIME/SEASONAL" -> "Part-Time/Seasonal").
 */
export function titleCase(raw: string, opts: { extraAcronyms?: Iterable<string> } = {}): string {
  const acronyms = new Map(ACRONYMS);
  for (const a of opts.extraAcronyms ?? []) acronyms.set(a.toUpperCase(), a);
  const s = collapseWhitespace(cleanUnicode(raw));
  let first = true;
  // Hyphenated acronyms (MEDI-CAL) are looked up whole before the word is split on "-".
  return s
    .split(" ")
    .map((token) => {
      const whole = acronyms.get(token.toUpperCase().replace(/[(),.;:]/g, ""));
      if (whole && /^[A-Za-z0-9-]+$/.test(token)) {
        first = false;
        return whole;
      }
      return token
        .split(/([/\-()&,;:"])/)
        .map((part) => {
          if (part === "" || /^[/\-()&,;:"]$/.test(part)) return part;
          const out = caseWord(part, first, acronyms);
          first = false;
          return out;
        })
        .join("");
    })
    .join(" ");
}

/**
 * The title vccareer displays: confidential marker removed, whitespace collapsed, and title case
 * applied only when the source is ALL CAPS. Mixed-case sources keep their own casing and
 * abbreviations ("APCD AQ Eng I" stays as published).
 */
export function displayTitle(raw: string, opts: { extraAcronyms?: Iterable<string> } = {}): string {
  const { title } = stripConfidentialMarker(cleanUnicode(raw));
  return isAllCaps(title) ? titleCase(title, opts) : title;
}

// ---------------------------------------------------------------------------
// Normalized matching key
// ---------------------------------------------------------------------------

const ROMAN_TO_ARABIC: Readonly<Record<string, string>> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5" };

/** Unambiguous abbreviations, expanded everywhere in the normalized key. */
const EXPANSIONS: Readonly<Record<string, string>> = {
  sr: "senior",
  jr: "junior",
  asst: "assistant",
  assoc: "associate",
  mgr: "manager",
  supv: "supervisor",
  supvr: "supervisor",
  supvsr: "supervisor",
  sprvsr: "supervisor",
  spvr: "supervisor",
  supt: "superintendent",
  coord: "coordinator",
  maint: "maintenance",
  dept: "department",
  dir: "director",
  svc: "service",
  svcs: "services",
  spec: "specialist",
  rep: "representative",
  // Santa Paula abbreviations ("Pub Works Dir", "Cust Services Rep", "Fac Maint Wrk I", "Public
  // Safety Disp Clerk"); series.ts expands the same words for series matching.
  pub: "public",
  cust: "customer",
  fac: "facilities",
  wrk: "worker",
  disp: "dispatcher",
};

/**
 * Abbreviations whose expansion depends on position: as the last word of a title (or of a
 * "/" alternative, or before a level numeral) they are nouns, otherwise adjectives.
 * "Admin Assistant" -> administrative assistant; "Network Admin" -> network administrator;
 * "Engineering Tech II" -> engineering technician 2; "Tech Services Manager" -> technical services manager.
 */
const POSITIONAL: Readonly<Record<string, { noun: string; adjective: string }>> = {
  admin: { noun: "administrator", adjective: "administrative" },
  tech: { noun: "technician", adjective: "technical" },
};

/** Words that, after a comma, mean the title is inverted: "Engineer, Associate Civil". */
const INVERSION_MODIFIERS = new Set([
  "senior", "junior", "lead", "principal", "chief", "assistant", "associate", "deputy", "supervising", "head", "managing",
]);

const LEVEL_TOKEN = /^(?:[1-9]|1[0-9]|i|ii|iii|iv|v)(?:\/(?:[1-9]|1[0-9]|i|ii|iii|iv|v))*$/;

/**
 * Words after a positional abbreviation that show it is the noun: a trailing rank ("Engineering
 * Tech. Sr." -> senior engineering technician) or an employment marker ("Operating Room Tech PDP").
 */
const NOUN_FOLLOWERS = new Set(["sr", "senior", "jr", "junior", "lead", "trainee", "pdp", "per", "p/t", "pt", "seasonal", "temporary"]);

function isLevelToken(token: string | undefined): boolean {
  return token !== undefined && (LEVEL_TOKEN.test(token) || NOUN_FOLLOWERS.has(token));
}

/** Expand one word (no spaces, may contain "/" or "-") given the word that follows it. */
function expandToken(token: string, next: string | undefined, isFirstToken: boolean): string {
  const slashParts = token.split("/");
  return slashParts
    .map((slashPart, si) => {
      // A "/" alternative group ("Admin/Supv") is a list of nouns when it ends the title segment.
      const isLastInGroup = si < slashParts.length - 1 || next === undefined || isLevelToken(next);
      return slashPart
        .split("-")
        .map((part, hi, hyphenParts) => {
          if (part === "") return part;
          const hyphenNext = hi < hyphenParts.length - 1 ? hyphenParts[hi + 1] : undefined;
          if (!(isFirstToken && si === 0 && hi === 0) && ROMAN_TO_ARABIC[part]) return ROMAN_TO_ARABIC[part];
          const expanded = EXPANSIONS[part];
          if (expanded) return expanded;
          const positional = POSITIONAL[part];
          if (positional) {
            const nounContext = hyphenNext === undefined && (si < slashParts.length - 1 ? true : isLastInGroup);
            return nounContext ? positional.noun : positional.adjective;
          }
          return part;
        })
        .join("-");
    })
    .join("/");
}

/** Move a trailing "senior"/"junior" to the front: "technician senior" -> "senior technician". */
function frontTrailingRank(tokens: string[]): string[] {
  const last = tokens[tokens.length - 1];
  if (tokens.length > 1 && (last === "senior" || last === "junior")) return [last, ...tokens.slice(0, -1)];
  return tokens;
}

/**
 * The normalized matching key for a class title. Deterministic and idempotent:
 * normalizeTitle(normalizeTitle(x)) === normalizeTitle(x).
 */
export function normalizeTitle(raw: string): string {
  let s = stripConfidentialMarker(cleanUnicode(raw)).title.toLowerCase();
  s = s
    .replace(/&/g, " and ")
    .replace(/(\d)\.(\d)/g, "$1\u0000$2") // keep decimal points
    .replace(/\./g, " ")
    .replace(/\u0000/g, ".")
    .replace(/'/g, "")
    .replace(/["()[\]{}#:;*]/g, " ")
    .replace(/\s+-+\s+|\s+-+|-+\s+/g, " ") // spaced dashes separate, hyphens inside words stay
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s*,\s*/g, " , ");

  const segments = collapseWhitespace(s)
    .split(" , ")
    .map((seg) => collapseWhitespace(seg.replace(/,/g, " ")))
    .filter((seg) => seg !== "");

  let firstToken = true;
  const expanded = segments.map((seg) => {
    const tokens = seg.split(" ");
    const out = tokens.map((tok, i) => {
      const result = expandToken(tok, tokens[i + 1], firstToken);
      firstToken = false;
      return result;
    });
    return frontTrailingRank(out);
  });

  let tokens: string[];
  const [head, tail] = expanded;
  if (expanded.length === 2 && head && tail && tail[0] && INVERSION_MODIFIERS.has(tail[0])) {
    // "Technician, Senior" -> "senior technician"; "Engineer, Associate Civil" -> "associate civil engineer".
    tokens = [...tail, ...head];
  } else {
    tokens = expanded.flat();
  }
  return collapseWhitespace(tokens.join(" "));
}

export interface ParsedTitle {
  /** Shown on vccareer (see displayTitle). */
  display: string;
  /** Matching key (see normalizeTitle). */
  normalized: string;
  /** The source marked the class confidential with "(C)" or "(Confidential)". */
  confidential: boolean;
}

/** displayTitle, normalizeTitle and the confidential flag in one call. */
export function parseTitle(raw: string, opts: { extraAcronyms?: Iterable<string> } = {}): ParsedTitle {
  const { confidential } = stripConfidentialMarker(cleanUnicode(raw));
  return { display: displayTitle(raw, opts), normalized: normalizeTitle(raw), confidential };
}

/**
 * Employment type stated in the title itself ("(PT)", "Part-Time", "Seasonal", "Temporary",
 * "Hourly"), or null when the title says nothing. Parsers should prefer the schedule's own section
 * headings and use this only as a fallback.
 */
export function employmentTypeFromTitle(raw: string): "part_time" | "seasonal" | "temporary" | "per_diem" | null {
  const s = ` ${normalizeTitle(raw)} `;
  if (/\bseasonal\b/.test(s)) return "seasonal";
  if (/\b(?:part-time|part time|pt)\b/.test(s)) return "part_time";
  // The County's "Per Diem ..." classes and its "-PDP" classes. [CONFIRM: PDP is the County's per diem pool.]
  if (/\b(?:per diem|pdp)\b/.test(s)) return "per_diem";
  // "Extra Help" (County Worker-Extra Help-Z; Ojai's CalPERS Extra-Help Retired Annuitant) is temporary work.
  if (/\b(?:temporary|temp|extra[ -]help)\b/.test(s)) return "temporary";
  return null;
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

/**
 * Parse a published money amount: "$1,234.56", "$ 160,242.64", "23.000000", "1234". Returns null for
 * anything else (blank, "-", "N/A", words, two numbers, a negative). Never guesses.
 */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/[\s ]/g, "");
  const m = /^\$?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)$/.exec(s);
  if (!m || m[1] === undefined) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
