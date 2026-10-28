# Public careers: city and County government jobs

Requested by Luke on 2026-10-27. This becomes SPEC section 16 after his review. Source survey, with every URL: [survey-2026-10-27.md](survey-2026-10-27.md).

## The idea

Public agencies publish every job they have and what it pays, so for government work VC Careers can show far more than open postings:

1. **Every job there is**, posted or not: title, agency, pay range.
2. **The pay**, from the agency's own pay schedule, with its source document and effective date.
3. **The ladder**: the jobs that lead to a job and the jobs it leads to.
4. **Open now**: where a posting exists, a link to apply.

Launch scope: the County of Ventura (one classification plan that includes the Fire Protection District and the Sheriff) and the ten cities. Later: school districts, VCCCD, CSUCI, special districts (water, transit, the Port of Hueneme), Naval Base Ventura County civilian jobs.

## What the survey found

- **Pay is publishable now.** Ten of eleven agencies post a full pay schedule on their own site (about 2,600 classes). Simi Valley's site refuses automated access, so its schedule needs a records request.
- **Job description text is not harvestable today.** Seven agencies keep their class specs only on NEOGOV (governmentjobs.com), whose robots.txt blocks crawlers and whose Terms of Use forbid scraping and limit use to personal, non-commercial purposes. Ventura and Thousand Oaks host their own spec PDFs but block bots (Cloudflare; robots.txt). Fillmore and Ojai publish none.
- **About half of promotions are written into the official minimum qualifications** (25 of 52 sampled step-ups name the lower class; 33 of 52 with Distinguishing Characteristics and Camarillo's Career Path sections). The rest need title-and-pay inference plus review.
- **Pay sources disagree.** NEOGOV and posting salaries lag or contain typos (County fire classes about 1.5% low; Moorpark at 2024 rates). The agency's own schedule is the source of truth.

## Rules (compliance and honesty)

1. Pay comes only from the agency's own schedule document, cited with URL, effective date and adoption status (adopted, proposed, HR report). Santa Paula's FY26/27 schedule is labeled "Proposed" and shows with that label until confirmed.
2. No scraping of governmentjobs.com, CalOpps, or any host whose robots.txt or firewall blocks automated access. Those files come in by hand (Luke downloads, the importer parses the file) or by records request. oxnard.gov blocks AI crawlers, so its schedule is a manual download too.
3. The production fetcher identifies itself (`vccareer-bot` plus a contact URL) and honors robots.txt.
4. Official job description text is shown only for agencies whose text we have the right to republish (`show_mq_text`). Until then, class pages link to the official spec.
5. Ladders carry their basis: "from the official minimum qualifications" (quoted, linked) or "typical progression, inferred from job titles and pay" (labeled as inferred). Every inferred edge is reviewed in admin before it is called anything stronger.
6. Never data about individual employees: no per-person pay, no names.
7. Pages are VC Careers summaries with links to the official source; no agency branding.

## Phases

- **A. Pay catalog (no permission needed), now.** Parse the pay schedules into every class with its annualized range (hours per year as published; Fillmore fire uses 2,912), series grouped by title, inferred ladders ordered by pay, keyword links to career types (reviewed), official spec and openings links built as search links on each agency's own job board. Auto-fetch: County, Port Hueneme, Moorpark, Santa Paula, Fillmore, Ojai. Manual download: Oxnard, Ventura, Camarillo, Thousand Oaks. Records request: Simi Valley.
- **B. Records and permission requests.** Letters to all eleven HR offices asking for (a) a class spec export with minimum qualifications, (b) the salary schedule as a spreadsheet, (c) permission to use their job feed. Drafts in [requests.md](requests.md).
- **C. Official ladders.** Parse the supplied spec text into qualification routes and ladder edges (patterns in the survey, section 4), review them in admin, and show "what it takes" on every class.

## Data model

Adopted from the survey (section 3), in Supabase after Phase 2's migrations:

- `gov_agencies`: one per agency, linked to its `employers` row; platform, job board and spec URLs, pay schedule page, `reuse_status`, `show_mq_text`.
- `gov_source_documents`: every pay schedule, spec file or export with URL, access method, sha256, effective and adoption dates, status.
- `gov_job_classes`: title (and normalized), class code, range code, series and level, current pay (min, max, unit, hours per year, annualized), bargaining unit, FLSA, employment type, spec and openings links, education and requirements (Phase C), entry-level flag, lifecycle.
- `gov_class_pay`: pay history and future-dated rows per bargaining unit, with steps and the raw row.
- `gov_class_routes`: the OR-routes in a minimum qualification (Phase C).
- `gov_class_aliases`, `gov_class_career_types` (many-to-many, with match basis and review state).
- `gov_ladder_edges`: from, to, relation, required years, basis text and section, source, `derived_by`, confidence, `review_status`.
- `gov_openings`: postings from allowed feeds (Ventura's Workday, Ojai's ApplicantPro) and, with permission, NEOGOV.

## Pages

- `/directory/government`: City and County careers. Every class across the eleven agencies, searchable by title, filterable by agency, pay and series; a count of classes per agency.
- Agency profiles gain "Every job here", grouped by series.
- Class page `/directory/government/[agency]/[class]`: pay range with source and date, the ladder as PathwaySteps ("How to get here" and "Where it leads", each step labeled official or inferred), links to the official spec and to openings.
- Career type pages gain "Public jobs on this path"; quiz results gain "Public jobs that fit"; Home gets a City and County band.
- Navigation stays five sections; City and County careers is a highlighted landing inside Directory. [CONFIRM: or a sixth nav item]

## Open questions for Luke

1. Send the records and permission letters (drafts in requests.md)?
2. Publish all ~2,600 classes at launch, with ladders inferred and labeled, and official ladders as agencies respond?
3. Promotional-only postings: hide, or show with a label?
4. Add government career types to the quiz (firefighter, deputy sheriff and police officer, public works maintenance, water treatment operator, civil engineer, planner, eligibility worker, librarian, recreation leader, public safety dispatcher)?
5. Counsel: confirm republishing class spec text received through the CPRA (survey section 5).
