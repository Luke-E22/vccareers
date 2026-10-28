/**
 * Keyword rules from public job class titles to vccareer career types (data/career-types.plan.json).
 *
 * Every link is match_basis "keyword" and reviewed false: a proposal for the admin review queue,
 * not a fact. The rules are deliberately narrow; a title maps only when it clearly names the
 * occupation. They match ParsedClassTitle.canonical (series.ts): lower case, abbreviations
 * expanded ("Per Diem Clinic Reg Nurse I" -> "per diem clinic registered nurse 1"), hyphens as spaces.
 *
 * Deliberately not mapped (see docs/public-careers/ingest.md):
 * - Public Safety Dispatcher and 911 titles: police/fire dispatch (SOC 43-5031), not the
 *   `dispatcher` career type (43-5032, freight and service dispatch).
 * - Nurse Practitioner, Clinical Nurse Specialist (advanced practice), Licensed Vocational Nurse,
 *   Nursing Assistant, Non-Registered Nurse, Nurse Extern, and nurse managers and directors.
 * - Medical Office Assistant (clerical) and Physician Assistant.
 * - Managers, directors and chiefs of any of these occupations, and their supervisors
 *   ("Supervising Public Health Nurse", "Warehouse Supervisor"): first-line supervisors and managers
 *   have their own occupation codes, so every rule excludes both, the same way.
 * - GIS titles (GIS Analyst/Programmer is SOC 15-1299.02, not software developers' 15-1252).
 */
import type { GovClass } from "./contract";
import type { ParsedClassTitle } from "./series";

export interface CareerTypeRule {
  /** Stable id, recorded on every link. */
  id: string;
  /** A slug in data/career-types.plan.json. */
  career_type: string;
  /** Any of these on the canonical title. */
  include: readonly RegExp[];
  /** None of these on the canonical title. */
  exclude: readonly RegExp[];
  /** Why the rule is shaped this way, for the reviewer. */
  note: string;
}

const MANAGEMENT = /\b(?:manager|director|chief|executive|superintendent)\b/;
const SUPERVISION = /\b(?:supervisor|supervising)\b/;

export const CAREER_TYPE_RULES: readonly CareerTypeRule[] = [
  {
    id: "accountant",
    career_type: "accountant",
    include: [/\baccountant\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Titles that say Accountant (I, II, Senior, Principal, Forensic). Accounting Assistant/Technician/Specialist are bookkeeping and clerk classes (SOC 43-3031), not accountants.",
  },
  {
    id: "electrician",
    career_type: "electrician",
    include: [/\belectrician\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Titles that say Electrician. Electrical/Instrumentation Technician is a different trade (49-2094).",
  },
  {
    id: "registered-nurse",
    career_type: "registered-nurse",
    include: [/\bregistered nurse\b/, /\bpublic health nurse\b/],
    exclude: [/\bnon registered\b/, /\bpractitioner\b/, /\bvocational\b/, /\bextern\b/, MANAGEMENT, SUPERVISION],
    note: "Registered Nurse titles and Public Health Nurse (a California PHN certificate requires an RN license). Senior RN classes stay in; supervising and managing nurses do not (supervisors are excluded in every rule).",
  },
  {
    id: "medical-assistant",
    career_type: "medical-assistant",
    include: [/\bmedical assistant\b/],
    exclude: [/\boffice\b/, MANAGEMENT, SUPERVISION],
    note: "Medical Assistant I-III and the per diem pool. Medical Office Assistant is clerical (43-6013).",
  },
  {
    id: "software-developer",
    career_type: "software-developer",
    include: [/\bprogrammer\b/, /\bsoftware (?:developer|engineer)\b/, /\bapplications? developer\b/, /\binformation systems program(?:mer)? analyst\b/],
    exclude: [MANAGEMENT, SUPERVISION, /\bgis\b/],
    note: "Programmer, Programmer Analyst (County 'Info Systems Prog Analyst'). GIS Analyst/Programmer is GIS work (SOC 15-1299.02), not mapped. Other IT analysts, architects and desktop support are not mapped.",
  },
  {
    id: "data-analyst",
    career_type: "data-analyst",
    include: [/\bdata analyst\b/, /\bdata and analytics analyst\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Data Analyst. Data Systems Analyst (IT systems), Crime Analyst and Management Analyst are not data analysts by title.",
  },
  {
    id: "warehouse-operations",
    career_type: "warehouse-operations",
    include: [/\bwarehouse\b/, /\bstorekeeper\b/, /\bstock clerk\b/, /\bmaterials handler\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Warehouse, Storekeeper, Stock Clerk, Materials Handler; Warehouse Supervisor and Warehouse Manager are not mapped (supervisors are excluded in every rule).",
  },
  {
    id: "truck-driver-cdl",
    career_type: "truck-driver-cdl",
    include: [/\btruck driver\b/, /\bheavy truck\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Truck Driver. Equipment Operator and Solid Waste Equipment Operator are not mapped by title alone.",
  },
  {
    id: "delivery-driver",
    career_type: "delivery-driver",
    include: [/\bcourier\b/, /\bdelivery driver\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Courier (SOC 43-5021, one of the career type's SOC hints).",
  },
  {
    id: "customer-support-specialist",
    career_type: "customer-support-specialist",
    include: [/\bcustomer services? representative\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Customer Service Representative (43-4051), including the County's Child Support Services CSRs.",
  },
  {
    id: "elementary-teacher",
    career_type: "elementary-teacher",
    include: [/\bteacher\b/],
    exclude: [MANAGEMENT, SUPERVISION, /\bassistant\b/, /\baide\b/, /\b(?:preschool|pre school|child development|infant|toddler|head start)\b/],
    note: "Only when the title says Teacher, and not preschool or child development teachers (a different SOC code).",
  },
];

/** Titles that must never map to the `dispatcher` career type. */
export const NOT_DISPATCHER = /\b(?:public safety|911|police|fire|sheriffs?|emergency) dispatch/;

/** Career types for one class, by keyword. */
export function matchCareerTypes(_cls: GovClass, parsed: Pick<ParsedClassTitle, "canonical">): { career_type: string; rule: string }[] {
  const text = parsed.canonical;
  const out: { career_type: string; rule: string }[] = [];
  for (const rule of CAREER_TYPE_RULES) {
    if (!rule.include.some((re) => re.test(text))) continue;
    if (rule.exclude.some((re) => re.test(text))) continue;
    if (rule.career_type === "dispatcher" && NOT_DISPATCHER.test(text)) continue;
    if (!out.some((o) => o.career_type === rule.career_type)) out.push({ career_type: rule.career_type, rule: rule.id });
  }
  return out;
}
