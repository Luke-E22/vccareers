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
 * - Nurse Practitioner, Clinical Nurse Specialist (advanced practice), Non-Registered Nurse,
 *   Nurse Extern, and nurse managers and directors.
 * - Physician Assistant. Medical Office Assistant is clerical (43-6013), so it maps to
 *   administrative-assistant, never to medical-assistant.
 * - Titles that do not say what the work is: Mechanic I (could be any fleet), Administrative
 *   Specialist, Graphics Technician, Fire Engineer (a promotional rank).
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
  {
    id: "police-officer",
    career_type: "police-officer",
    include: [/\bpolice (?:officer|recruit)\b/, /\bdeputy sheriff\b/],
    exclude: [/\bcivilian\b/, MANAGEMENT, SUPERVISION],
    note: "Sworn Police Officer, Police Recruit, Deputy Sheriff and their trainee and senior levels (33-3051). Civilian Police Officer is not sworn.",
  },
  {
    id: "firefighter",
    career_type: "firefighter",
    include: [/\bfirefighter\b/, /\bfire control worker\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Firefighter, Firefighter Trainee and the County's Fire Control Worker hand crews (33-2011). Fire Engineer and Fire Captain are promotional ranks and are not mapped.",
  },
  {
    id: "licensed-vocational-nurse",
    career_type: "licensed-vocational-nurse",
    include: [/\blicensed vocational nurse\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Licensed Vocational Nurse (29-2061).",
  },
  {
    id: "nursing-assistant",
    career_type: "nursing-assistant",
    include: [/\bnursing assistant\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Nursing Assistant (31-1131).",
  },
  {
    id: "carpenter",
    career_type: "carpenter",
    include: [/\bcarpenter\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Carpenter (47-2031).",
  },
  {
    id: "plumber-pipefitter",
    career_type: "plumber-pipefitter",
    include: [/\bplumber\b/, /\bpipefitter\b/, /\bsteamfitter\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Titles that say Plumber, Pipefitter or Steamfitter (47-2152).",
  },
  {
    id: "hvac-technician",
    career_type: "hvac-technician",
    include: [/\bhvac\b/, /\bair conditioning\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "HVAC and Air Conditioning/Heating Mechanic titles (49-9021).",
  },
  {
    id: "auto-technician",
    career_type: "auto-technician",
    include: [/\bauto mechanic\b/, /\bautomotive (?:systems )?technician\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Auto Mechanic and Automotive Systems Technician (49-3023). Mechanic I and II do not say automotive, and heavy equipment, fire equipment and body/paint mechanics are other occupations.",
  },
  {
    id: "social-services-assistant",
    career_type: "social-services-assistant",
    include: [/\bcase aide\b/, /\bcommunity services? worker\b/, /\bpeer specialist\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Case Aide, Community Services Worker and Peer Specialist (21-1093). Licensed social worker classes are not mapped.",
  },
  {
    id: "graphic-designer",
    career_type: "graphic-designer",
    include: [/\bgraphic designer\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Only titles that say Graphic Designer (27-1024). Graphics Technician does not say what the work is.",
  },
  {
    id: "administrative-assistant",
    career_type: "administrative-assistant",
    include: [/\badministrative assistant\b/, /\boffice assistant\b/, /\bsecretary\b/],
    exclude: [/\bsupervisors\b/, /\blegal\b/, MANAGEMENT, SUPERVISION],
    note: "Administrative Assistant, Office Assistant (including Medical Office Assistant, 43-6013) and Secretary. Executive and legal secretaries have their own codes, and the Board of Supervisors' assistants are political staff.",
  },
  {
    id: "it-support-specialist",
    career_type: "it-support-specialist",
    include: [/\bdesktop support\b/, /\bhelp desk\b/, /\binformation (?:systems|technology) technician\b/, /\bit support\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Desktop Support, Help Desk, Information Systems or Information Technology Technician and IT Support (15-1232). IT Specialist and Systems Support Analyst do not say the work is user support.",
  },
  {
    id: "environmental-scientist",
    career_type: "environmental-scientist",
    include: [/\benvironmental scientist\b/, /\benvironmental health specialist\b/],
    exclude: [MANAGEMENT, SUPERVISION],
    note: "Environmental Scientist and Environmental Health Specialist (19-2041).",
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
