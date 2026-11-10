/**
 * Registry of the eleven launch agencies for public careers Phase A: the County of Ventura and the
 * ten cities. URLs, platforms and access methods come from docs/public-careers/survey-2026-10-27.md
 * (checked 2026-10-27). employer_slug is set only where data/employers-sweep.csv has the agency
 * (checked by agencies.test.ts).
 *
 * `access` says how the pay schedule gets in:
 * - auto: fetch.ts downloads it (robots.txt checked, vccareer-bot User-Agent).
 * - manual_download: the host blocks automated access; Luke saves it into data/public/inbox/<slug>/.
 * - records_request: not reachable at all; a CPRA request to HR.
 */
import { AgencySchema, type AccessMethod, type Agency, type SourceKind } from "./contract";
import { stripConfidentialMarker } from "./normalize";

export interface DocumentSpec {
  /** Stable id, reused as SourceDocument.id in classes.json. */
  id: string;
  kind: SourceKind;
  /** Title as the agency links or prints it. */
  title: string;
  /** Published URL; null only for a records request that has not arrived. */
  url: string | null;
  access_method: AccessMethod;
  /** Survey facts to check against the document itself; never copied into output as fact. */
  notes: string;
}

export interface AgencyLinks {
  /** neogov_search: classspecs?keywords=<title> on governmentjobs.com; spec_list: the agency's own list; none. */
  class_spec: "neogov_search" | "spec_list" | "none";
  /** neogov_search: careers/<slug>?keywords=<title>; board_home: the job board's home page. */
  openings: "neogov_search" | "board_home";
}

export interface AgencyEntry extends Agency {
  /** Short names the CLI accepts ("county", "oxnard"). */
  aliases: string[];
  documents: DocumentSpec[];
  links: AgencyLinks;
  /** Open questions about the registry entry itself ([CONFIRM] items). */
  notes: string[];
}

const NEOGOV_LINKS: AgencyLinks = { class_spec: "neogov_search", openings: "neogov_search" };

export const AGENCIES: readonly AgencyEntry[] = [
  {
    slug: "county-of-ventura",
    name: "County of Ventura",
    kind: "county",
    employer_slug: "county-of-ventura",
    hr_url: "https://hr.venturacounty.gov/",
    jobs_url: "https://www.governmentjobs.com/careers/ventura",
    platform: "neogov",
    neogov_slug: "ventura",
    class_specs_url: "https://www.governmentjobs.com/careers/ventura/classspecs",
    pay_schedule_page_url: "https://hr.venturacounty.gov/classification-compensation",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["county", "ventura-county"],
    documents: [
      {
        id: "classsalary",
        kind: "pay_schedule",
        title: "Job Code & Salary Listing by Job Title",
        url: "http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf",
        access_method: "auto",
        notes:
          "HR system report regenerated every pay period (survey copy: Pay Period 2026-20, 13-26 Sep 2026, run 09/22/2026). " +
          "Covers the Fire Protection District and the Sheriff. Columns: job code, description, at will, union code, FLSA stat " +
          "(N = hourly rates, P = biweekly rates), min/max, approx monthly, approx annual. Board-adopted pay is in the MOAs and " +
          "salary resolutions at https://hr.venturacounty.gov/policies-memorandum.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: ["The salary PDF is an HR report (status hr_report), not a Board-adopted schedule."],
  },
  {
    slug: "city-of-ventura",
    name: "City of Ventura",
    kind: "city",
    employer_slug: "city-of-ventura",
    hr_url: "https://www.cityofventura.ca.gov/941/Job-Descriptions-Salary-Schedule",
    jobs_url: "https://cityofventura.wd5.myworkdayjobs.com/CityofVentura",
    platform: "workday",
    neogov_slug: null,
    class_specs_url: "https://www.cityofventura.ca.gov/941/Job-Descriptions-Salary-Schedule",
    pay_schedule_page_url: "https://www.cityofventura.ca.gov/941/Job-Descriptions-Salary-Schedule",
    access: "manual_download",
    reuse_status: "own_docs_ok",
    aliases: ["ventura", "san-buenaventura"],
    documents: [
      {
        id: "salary-schedule",
        kind: "pay_schedule",
        title: "Salary Schedule (PDF)",
        url: "https://www.cityofventura.ca.gov/DocumentCenter/View/39604",
        access_method: "manual_upload",
        notes:
          'Survey copy: "Salary Schedule 09-12-2026", run 9/21/2026, 12 pages, one row per line: code, title, pay range, ' +
          "hourly min/mid/max, annual min/max, bargaining unit. Effective dates differ by unit (Jul 8, 2023 to Sep 12, 2026). " +
          "Per-unit salary resolutions: https://www.cityofventura.ca.gov/2641/MOU-Salary-Resolutions. Cloudflare blocks scripts.",
      },
    ],
    links: { class_spec: "spec_list", openings: "board_home" },
    notes: [
      "[CONFIRM: hr_url is the Job Descriptions & Salary Schedule page; the survey found no separate HR home page and the site blocks automated checks.]",
    ],
  },
  {
    slug: "city-of-oxnard",
    name: "City of Oxnard",
    kind: "city",
    employer_slug: "city-of-oxnard",
    hr_url: "https://www.oxnard.gov/human-resources-department",
    jobs_url: "https://www.governmentjobs.com/careers/cityofoxnard",
    platform: "neogov",
    neogov_slug: "cityofoxnard",
    class_specs_url: "https://www.governmentjobs.com/careers/cityofoxnard/classspecs",
    pay_schedule_page_url: "https://www.oxnard.gov/human-resources/salary-schedules",
    access: "manual_download",
    reuse_status: "own_docs_ok",
    aliases: ["oxnard"],
    documents: [
      {
        id: "salary-listing-fy26-27",
        kind: "pay_schedule",
        title: "Classification and Salary Listing FY 26-27",
        url: "https://www.oxnard.gov/wp-content/uploads/new-classification-and-salary-listing-fy-26-27-final-5.29.26.pdf",
        access_method: "manual_upload",
        notes:
          'Survey copy: "CLASSIFICATION AND SALARY LISTING, Effective July 4, 2026", 22 pages, about 241 classes; title, class ' +
          'code and range code, then lower/upper hourly, biweekly and annual on three lines. "(C)" marks confidential duplicates.',
      },
      {
        id: "resolution-16067",
        kind: "resolution",
        title: "Resolution No. 16,067",
        url: "https://www.oxnard.gov/wp-content/uploads/pdfs/departments/city-clerk/resolutions/resolution-16067-06162026.pdf",
        access_method: "manual_upload",
        notes: "Adopts the listing as Exhibit A on June 16, 2026, effective July 4, 2026 (survey). 28 pages.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: ["oxnard.gov blocks AI crawlers: both files are manual downloads."],
  },
  {
    slug: "city-of-port-hueneme",
    name: "City of Port Hueneme",
    kind: "city",
    // data/employers-sweep.csv has port-of-hueneme, the Oxnard Harbor District's port: a different employer.
    employer_slug: "city-of-port-hueneme",
    hr_url: "https://www.ci.port-hueneme.ca.us/891/Human-Resources-Risk-Management",
    jobs_url: "https://www.governmentjobs.com/careers/porthueneme",
    platform: "neogov",
    neogov_slug: "porthueneme",
    class_specs_url: "https://www.governmentjobs.com/careers/porthueneme/classspecs",
    pay_schedule_page_url: "https://www.ci.port-hueneme.ca.us/1003/Compensation-MOAs",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["port-hueneme", "hueneme"],
    documents: [
      {
        id: "salary-table-fy27",
        kind: "pay_schedule",
        title: "All Combined for FY 27 Salary Table 10 19 26",
        url: "https://www.ci.port-hueneme.ca.us/DocumentCenter/View/10402",
        access_method: "auto",
        notes:
          "Survey copy: 12 pages, 2.8 MB, 109 classes with Base/Mid/Top hourly and annual, plus hourly-only seasonal rates. " +
          "Sections: Executive/Management 1/2/2027 (future-dated), POA 7/6/26, SEIU 10/12/2026, part-time and seasonal 7/1/2024. " +
          "Titles sit vertically centred across the three Base/Mid/Top rows. Class codes on NEOGOV are free text.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: [],
  },
  {
    slug: "city-of-camarillo",
    name: "City of Camarillo",
    kind: "city",
    employer_slug: "city-of-camarillo",
    hr_url: "https://www.cityofcamarillo.org/departments/human_resources/index.php",
    jobs_url: "https://www.governmentjobs.com/careers/camarillo",
    platform: "neogov",
    neogov_slug: "camarillo",
    class_specs_url: "https://www.governmentjobs.com/careers/camarillo/classspecs",
    pay_schedule_page_url: "https://www.cityofcamarillo.org/departments/human_resources/index.php",
    access: "manual_download",
    reuse_status: "own_docs_ok",
    aliases: ["camarillo"],
    documents: [
      {
        id: "compensation-2026-27",
        kind: "pay_schedule",
        title: "26-27 Compensation and Salary Ranges",
        url: "https://cms7files.revize.com/camarilloca/26-27%20Compensation%20and%20Salary%20Ranges.pdf",
        access_method: "manual_upload",
        notes:
          'Survey copy: "Classification and Compensation Schedule, EXHIBIT B, Effective 7/1/2026", 2 pages, 114 classified rows ' +
          "plus 6 non-classified hourly rows; one row per line: title, FLSA (E/N), job code, band, hourly/monthly/annual min/mid/max.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: ["The PDF host (cms7files.revize.com) disallows all but named bots in robots.txt: manual download."],
  },
  {
    slug: "city-of-thousand-oaks",
    name: "City of Thousand Oaks",
    kind: "city",
    employer_slug: "city-of-thousand-oaks",
    hr_url: "https://toaks.gov/humanresources",
    jobs_url: "https://www.governmentjobs.com/careers/toaks",
    platform: "neogov",
    neogov_slug: "toaks",
    // The city's own list has all 203 job descriptions; NEOGOV has only 53.
    class_specs_url: "https://toaks.gov/jobdescriptions",
    pay_schedule_page_url: "https://www.toaks.gov/salary",
    access: "manual_download",
    reuse_status: "own_docs_ok",
    aliases: ["thousand-oaks", "toaks"],
    documents: [
      {
        id: "tocea-2026-27",
        kind: "pay_schedule",
        title: "2026-2027 TOCEA Salary Schedule & Grade_Step 7-4-26",
        url: "https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20TOCEA%20Salary%20Schedule%20%26%20Grade_Step%207-4-26_1784678608.pdf",
        access_method: "manual_upload",
        notes: "General unit, effective July 4, 2026 (survey): range, low and high hourly, plus a grade/step table. 87 classes.",
      },
      {
        id: "toma-2026-27",
        kind: "pay_schedule",
        title: "2026-2027 TOMA Salary Schedule 7-4-26",
        url: "https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20TOMA%20Salary%20Schedule%207-4-26_1784678571.pdf",
        access_method: "manual_upload",
        notes: "Professional unit, July 4, 2026 (survey): range, low, midpoint and high hourly. 39 classes.",
      },
      {
        id: "sma-2026-27",
        kind: "pay_schedule",
        title: "2026-2027 SMA Salary Schedule 7-4-26",
        url: "https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20SMA%20Salary%20Schedule%207-4-26_1784678533.pdf",
        access_method: "manual_upload",
        notes: "Senior management, confidential and supervisory, July 4, 2026 (survey). About 75 classes.",
      },
      {
        id: "ex-2025-26",
        kind: "pay_schedule",
        title: "2025-2026 EX Salary Schedule",
        url: "https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2025-2026%20EX%20Salary%20Schedule-Temp%20Range%5B67%5D_1785874882.pdf",
        access_method: "manual_upload",
        notes: 'Executive. The salary page labels it "July 2026" but the PDF says "Effective July 5, 2025" (survey).',
      },
    ],
    links: { class_spec: "spec_list", openings: "neogov_search" },
    notes: [
      "robots.txt disallows /corecode/*, which holds every salary PDF: manual download.",
      "[CONFIRM: is there a 2026-27 Executive schedule? The salary page labels the EX PDF July 2026 but the PDF says July 5, 2025.]",
    ],
  },
  {
    slug: "city-of-simi-valley",
    name: "City of Simi Valley",
    kind: "city",
    employer_slug: "city-of-simi-valley",
    hr_url: "https://simivalley.org/departments/city-manager-s-office/human-resources/employment",
    jobs_url: "https://www.calopps.org/city-of-simi-valley",
    platform: "calopps",
    neogov_slug: null,
    class_specs_url: "https://www.simivalley.org/departments/city-manager-s-office/human-resources/job-descriptions",
    pay_schedule_page_url: "https://simivalley.org/departments/city-manager-s-office/human-resources/employment",
    access: "records_request",
    reuse_status: "link_only",
    aliases: ["simi-valley", "simi"],
    documents: [
      {
        id: "pay-schedule-records-request",
        kind: "pay_schedule",
        title: "Current salary schedule (records request)",
        url: null,
        access_method: "records_request",
        notes:
          "simivalley.org returns 403 to all automation. Search results point to Resolutions 2024-29, 2025-38 (Management) and " +
          "2026-03 (Confidential); none verified. CalOpps postings mention a compensation study and 3% raises on 7/13/26 and 7/12/27.",
      },
    ],
    links: { class_spec: "spec_list", openings: "board_home" },
    notes: [
      "[CONFIRM: pay_schedule_page_url is the HR employment page; the page that links the salary resolutions is unknown (site returns 403).]",
      "[CONFIRM: class_specs_url comes from links in CalOpps postings and was not opened (403).]",
    ],
  },
  {
    slug: "city-of-moorpark",
    name: "City of Moorpark",
    kind: "city",
    employer_slug: "city-of-moorpark",
    hr_url: "https://www.moorparkca.gov/144/Human-Resources",
    jobs_url: "https://www.governmentjobs.com/careers/moorparkca",
    platform: "neogov",
    neogov_slug: "moorparkca",
    class_specs_url: "https://www.governmentjobs.com/careers/moorparkca/classspecs",
    pay_schedule_page_url: "https://www.moorparkca.gov/144/Human-Resources",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["moorpark"],
    documents: [
      {
        id: "salary-plan-2026-4422",
        kind: "pay_schedule",
        title: "2026-4422 Salary Plan July 2026",
        url: "https://www.moorparkca.gov/DocumentCenter/View/20897/2026-4422-Salary-Plan-July-2026",
        access_method: "auto",
        notes:
          'Resolution 2026-4422, adopted July 1, 2026, "effective with pay check dated July 17, 2026" (survey). 18 pages, scanned ' +
          "with a noisy OCR text layer (\"Office Assistant 111\"). Pages 14-17: title, type, range, min, max annual (102 classes). " +
          'Says it is "for information purposes only, since calculations are approximate due to rounding differences."',
      },
      {
        id: "hourly-plan-2026-4384",
        kind: "hourly_schedule",
        title: "Salary Plan Hourly Employees",
        url: "https://www.moorparkca.gov/DocumentCenter/View/20657/Salary-Plan-Hourly-Employees",
        access_method: "auto",
        notes:
          "Resolution 2026-4384, adopted March 18, 2026 (survey). Image only, no text layer: 25 hourly positions, ranges 1-16, " +
          "steps A-E, calendar year 2026. Needs OCR or hand entry with a check against the image.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: [],
  },
  {
    slug: "city-of-santa-paula",
    name: "City of Santa Paula",
    kind: "city",
    employer_slug: "city-of-santa-paula",
    hr_url: "https://www.spcity.org/292/Human-Resources",
    jobs_url: "https://www.governmentjobs.com/careers/santapaulaca",
    platform: "neogov",
    neogov_slug: "santapaulaca",
    class_specs_url: "https://www.governmentjobs.com/careers/santapaulaca/classspecs",
    pay_schedule_page_url: "https://www.spcity.org/295/Labor-Relations",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["santa-paula"],
    documents: [
      {
        id: "salary-fy26-27",
        kind: "pay_schedule",
        title: "Salary Schedule FY 26.27",
        url: "https://www.spcity.org/DocumentCenter/View/6174",
        access_method: "auto",
        notes:
          'Header "Proposed 10.1.25 FY 26/27 Salary Schedule" (survey): status proposed until the city confirms adoption. ' +
          "Code, title, 5 steps as hourly, biweekly and annual; no adoption resolution or effective date printed. ALL CAPS titles, some truncated.",
      },
      {
        id: "salary-fy25-26",
        kind: "pay_schedule",
        title: "FY 25/26 Salary Schedule",
        url: "https://www.spcity.org/DocumentCenter/View/6175",
        access_method: "auto",
        notes: "Prior year, same layout. Show as a pay variant next to the proposed FY 26/27 rows.",
      },
    ],
    links: NEOGOV_LINKS,
    notes: ["[CONFIRM: was the FY 26/27 schedule adopted? The PDF still says Proposed.]"],
  },
  {
    slug: "city-of-fillmore",
    name: "City of Fillmore",
    kind: "city",
    employer_slug: "city-of-fillmore",
    hr_url: "https://www.fillmoreca.gov/159/Human-Resources",
    jobs_url: "https://www.fillmoreca.gov/Jobs.aspx",
    platform: "civicplus",
    neogov_slug: null,
    class_specs_url: null,
    pay_schedule_page_url: "https://www.fillmoreca.gov/1361/Employee-Compensation-and-Benefits",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["fillmore"],
    documents: [
      {
        id: "pay-schedule-2026",
        kind: "pay_schedule",
        title: "Public Pay Schedule - PDF",
        url: "https://www.fillmoreca.gov/DocumentCenter/View/807/Public-Pay-Schedule---PDF",
        access_method: "auto",
        notes:
          '"CITY OF FILLMORE ALL EMPLOYEE PAY SCHEDULE Effective July 1, 2026" (survey), 3 pages, rotated 90 degrees. Title, range, ' +
          "annual hours (2080, or 2912 for fire rows) and 7 steps, grouped by bargaining unit. Footer: adopted 03/13/18 with a revision history.",
      },
    ],
    links: { class_spec: "none", openings: "board_home" },
    notes: [],
  },
  {
    slug: "city-of-ojai",
    name: "City of Ojai",
    kind: "city",
    employer_slug: "city-of-ojai",
    hr_url: "https://ojai.ca.gov/417/Human-Resources",
    jobs_url: "https://ojaicity.applicantpro.com/jobs/",
    platform: "applicantpro",
    neogov_slug: null,
    class_specs_url: null,
    pay_schedule_page_url: "https://ojai.ca.gov/549/Salary-Schedule",
    access: "auto",
    reuse_status: "own_docs_ok",
    aliases: ["ojai"],
    documents: [
      {
        id: "salary-schedule-2026",
        kind: "pay_schedule",
        title: "Salary Schedule Eff 2026-07-06",
        url: "https://ojai.ca.gov/DocumentCenter/View/3042/Salary-Schedule",
        access_method: "auto",
        notes:
          '"CITY OF OJAI Salary Schedule Effective July 6, 2026", "EXHIBIT A Reso 2026-26 Adopted 06/23/26" (survey). Pages 1-2: ' +
          "class, range code, hourly steps A-E; an asterisk marks FLSA-exempt classes. Page 3: range table with hourly, monthly " +
          "and annual steps; join on range code.",
      },
    ],
    links: { class_spec: "none", openings: "board_home" },
    notes: [],
  },
];

// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

/** Find an agency by slug or alias (case-insensitive). */
export function findAgency(slugOrAlias: string): AgencyEntry | undefined {
  const q = slugOrAlias.trim().toLowerCase();
  return AGENCIES.find((a) => a.slug === q || a.aliases.includes(q));
}

/** Like findAgency, but throws with the list of valid slugs. */
export function getAgency(slugOrAlias: string): AgencyEntry {
  const found = findAgency(slugOrAlias);
  if (!found) throw new Error(`Unknown agency "${slugOrAlias}". Known: ${AGENCIES.map((a) => a.slug).join(", ")}`);
  return found;
}

/** The `agency` object written into classes.json (registry-only fields stripped). */
export function agencyRecord(entry: AgencyEntry): Agency {
  return AgencySchema.parse(entry);
}

export function getDocument(entry: AgencyEntry, id: string): DocumentSpec {
  const doc = entry.documents.find((d) => d.id === id);
  if (!doc) throw new Error(`${entry.slug} has no document "${id}". Known: ${entry.documents.map((d) => d.id).join(", ")}`);
  return doc;
}

/** Every document fetch.ts may download automatically, with its agency. */
export function autoFetchDocuments(): { agency: AgencyEntry; document: DocumentSpec & { url: string } }[] {
  return AGENCIES.flatMap((agency) =>
    agency.documents
      .filter((d): d is DocumentSpec & { url: string } => d.access_method === "auto" && d.url !== null)
      .map((document) => ({ agency, document })),
  );
}

// ---------------------------------------------------------------------------
// Links (built by string formatting, never fetched)
// ---------------------------------------------------------------------------

function searchKeywords(title: string): string {
  return stripConfidentialMarker(title).title;
}

/** Link to the official class spec for a title, or null when the agency publishes none. */
export function classSpecUrl(entry: AgencyEntry, title: string): string | null {
  switch (entry.links.class_spec) {
    case "neogov_search":
      if (!entry.neogov_slug) return entry.class_specs_url;
      return `https://www.governmentjobs.com/careers/${entry.neogov_slug}/classspecs?keywords=${encodeURIComponent(searchKeywords(title))}`;
    case "spec_list":
      return entry.class_specs_url;
    case "none":
      return null;
  }
}

/** Link to openings for a title: a keyword search on NEOGOV boards, otherwise the board's home page. */
export function openingsUrl(entry: AgencyEntry, title: string): string {
  if (entry.links.openings === "neogov_search" && entry.neogov_slug) {
    return `https://www.governmentjobs.com/careers/${entry.neogov_slug}?keywords=${encodeURIComponent(searchKeywords(title))}`;
  }
  return entry.jobs_url;
}

// ---------------------------------------------------------------------------
// Inbox instructions (data/public/inbox/README.md is generated from this)
// ---------------------------------------------------------------------------

export const INBOX_DIR = "data/public/inbox";

/** The inbox README: one line per agency whose pay schedule comes in by hand. */
export function renderInboxReadme(): string {
  const lines = [
    "# Inbox: pay schedules that come in by hand",
    "",
    "These agencies block automated downloads (robots.txt, a firewall or a bot block), so their pay schedules come in by hand.",
    "Open each link in your browser, save the PDF without renaming it, and put it in the folder named on that line (create the folder if needed).",
    "Then run `npx tsx ingest/gov/run.ts <folder name>`. Everything in this folder except this README is gitignored.",
    "",
  ];
  for (const a of AGENCIES.filter((x) => x.access !== "auto")) {
    const folder = `\`${INBOX_DIR}/${a.slug}/\``;
    if (a.access === "records_request") {
      lines.push(
        `- **${a.name}** -> ${folder}: records request. Its website refuses automated access, so ask HR for the current salary schedule (PDF or Excel) under the Public Records Act and save the file here when it arrives.`,
      );
      continue;
    }
    const docs = a.documents
      .filter((d) => d.url !== null)
      .map((d) => `${d.title}: ${d.url}`)
      .join(" ; ");
    lines.push(`- **${a.name}** -> ${folder}: ${docs}`);
  }
  lines.push("");
  lines.push("If a link has moved, start from the agency's pay schedule page:");
  lines.push("");
  for (const a of AGENCIES.filter((x) => x.access !== "auto")) lines.push(`- ${a.name}: ${a.pay_schedule_page_url}`);
  lines.push("");
  return lines.join("\n");
}
