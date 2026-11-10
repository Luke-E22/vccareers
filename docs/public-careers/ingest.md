# Public careers ingest (Phase A pay catalog)

Code: `ingest/gov/`. Output: `data/public/<agency>/classes.json`, one file per agency, validated by `ingest/gov/contract.ts` before it is written. Rules are in [README.md](README.md); sources are in [survey-2026-10-27.md](survey-2026-10-27.md).

## Run it

```sh
export PATH="$HOME/.local/node/bin:$PATH"
npx tsx ingest/gov/run.ts --list                 # agencies, access method, parser status
npx tsx ingest/gov/run.ts county-of-ventura      # or an alias: county, oxnard, toaks, ...
npx tsx ingest/gov/run.ts all [--refresh] [--dry-run]
npx tsx ingest/gov/run.ts --inbox-readme         # regenerate data/public/inbox/README.md
npx tsx ingest/gov/series-run.ts                 # series.json per agency + starter-series.json
npx tsx ingest/gov/blocked-report.ts [links.json] # read-only: cached entries from blocked hosts
npx vitest run ingest
```

What each output file holds, the counts and the as-of dates: [data/public/README.md](../../data/public/README.md).

`--refresh` downloads auto-fetch documents again. Without it the cached copy in `.cache/gov/<agency>/` is used. A file is rewritten only when something other than `generated_at` changed.

## Agencies

| Slug | Access | Pay schedule source |
|---|---|---|
| county-of-ventura | auto | classsalary.pdf (HR report, every pay period) |
| city-of-ventura | manual download | DocumentCenter/View/39604 |
| city-of-oxnard | manual download | FY 26-27 listing + Resolution 16,067 |
| city-of-port-hueneme | auto | DocumentCenter/View/10402 |
| city-of-camarillo | manual download | 26-27 Compensation and Salary Ranges (revize host) |
| city-of-thousand-oaks | manual download | TOCEA, TOMA, SMA, EX PDFs under /corecode/ |
| city-of-simi-valley | records request | none reachable |
| city-of-moorpark | auto | View/20897 (Reso 2026-4422), View/20657 hourly (image only) |
| city-of-santa-paula | auto | View/6174 (FY 26/27, "Proposed"), View/6175 (FY 25/26) |
| city-of-fillmore | auto | View/807 |
| city-of-ojai | auto | View/3042 (Exhibit A, Reso 2026-26) |

employer_slug is set for county-of-ventura, city-of-oxnard, city-of-camarillo and city-of-thousand-oaks, the four agencies in `data/employers-sweep.csv`. That file's `port-of-hueneme` is the harbor district, not the city.

## Fetching

`fetch.ts` downloads a URL only when all of these hold:

1. The URL is an `auto` document of that agency in `agencies.ts`.
2. The host is not on `BLOCKED_SOURCES`. That list covers governmentjobs.com, schooljobs.com, calopps.org, oxnard.gov, cityofventura.ca.gov, toaks.gov /corecode/, cms7files.revize.com, cityofcamarillo.org and simivalley.org.
3. robots.txt allows the path for both `*` and `vccareer-bot`. A 401, 403, 5xx or unreachable robots.txt counts as disallowed. A 404 counts as allowed.

Each redirect hop is checked the same way. Every request sends `vccareer-bot/0.1 (+https://venturacountycareers.com/about/data)` and waits out the host's Crawl-delay (at least 1 s). Each download is cached with a `.meta.json` sidecar holding the URL, final URL, retrieved_at, sha256, bytes, Last-Modified and the robots.txt verdict. When a refresh brings a changed file, the old copy is kept as `<name>.<sha8>.pdf`.

Manual downloads go in `data/public/inbox/<agency>/`; see that folder's README.

**Other tools that touch the web** (link checkers, audits) must not fetch blocked hosts either. They should call `blockedReason(url)` from `fetch.ts` before each request (and on the final URL), record blocked hosts as link-only, and send `USER_AGENT`, never a browser User-Agent. `blocked-report.ts` lists any cached entry that breaks this rule, with its body file, so the cache's owner can delete it; it never fetches or deletes anything. Everything in the folder except the README is gitignored. A parser reads the files with `ctx.inbox()`. When the inbox is empty it throws `MissingInputError`, and the run reports `missing_input` without writing anything.

## Writing a parser

1. Create `ingest/gov/parsers/<agency-slug>.ts` and export a `GovParser` (`parser.ts`). Its fields are `agency`, `name`, `version` and `parse(ctx)`.
2. In `parse`, get the bytes with `ctx.fetch(url)` (auto) or `ctx.inbox()` (manual). Then:
   - Read positions with `extractPdfFile` → `groupLines` → `segmentLine` or `splitColumns` (`pdf.ts`).
   - Build each source document with `sourceDocument(agency, docId, retrieved, facts)`. The facts (effective date, adoption, status) must come from the document's own text.
   - Build each class with `makeClass(agency, { title, class_code, pay: buildPay({...}), raw_row, ... })`. It fills in the display and normalized titles, the confidential flag, the key, and the spec and openings links.
   - Use `parseMoney` for amounts. It returns null rather than guessing.
3. Add one import and one array entry to `ingest/gov/parsers/index.ts`, in alphabetical order.
4. Every null value and every skipped row gets a line in `confirm`.

The contract rejects a file that has any of these:

- a duplicate key
- an unknown `source_document_id`
- an annual figure that does not match `min × hours_per_year` (or × 26, × 12) rounded to cents. When `annual_basis` is `published`, the figure only has to be within 0.5%.
- `min > max`, or a max/min spread above 3
- an annual figure above $1,000,000
- steps that decrease, or that do not start at `min` and end at `max`
- counts that do not match the rows
- caveats that are not in `CAVEATS`, or not sorted and unique

`runner.ts` wraps any confirm line a parser wrote without `[CONFIRM: ...]`, so every file uses that form.

## Employment types and caveats (`contract.ts`, `caveats.ts`)

`employment_type` is what the schedule (or the class title it prints) states: `full_time`, `part_time`, `seasonal`, `temporary`, `per_diem` (the County's "Per Diem" and "-PDP" titles), `volunteer` (Fillmore's PAID FIRE VOLUNTEER PERSONNEL) or `unknown`. A section heading beats the title. Pay never decides it.

`caveats` tell a page what to say next to a number; none changes a number. Parsers add the ones only they can know; `applyCaveats` (run by `runner.ts` for every agency, as of the run date in California) adds the rest, plus one [CONFIRM] line per kind:

| Caveat | Set when | Page should |
|---|---|---|
| `below_state_minimum_wage` | Step 1 (hourly, else annual_min / hours_per_year) is below the California minimum wage on the run date: $16.50 in 2025, $16.90 from 2026-01-01 (`CA_MINIMUM_WAGE`, DIR FAQ; [CONFIRM] add 2027 when announced). Not for single-incumbent stipends or volunteers. | Show the printed rate with "this schedule may be out of date". |
| `annual_is_full_time_equivalent` | Hourly pay for a part-time, seasonal, temporary, per diem or volunteer class; Ojai's HOURLY RATED POSITIONS; Santa Paula rows that print hourly rates only; Moorpark's hourly plan. | Lead with the hourly rate; never call the annual figure a salary. |
| `single_incumbent` | An elected office or head-of-agency title (City Manager, County Executive Officer, County Counsel, Sheriff, District Attorney, Assessor, Auditor-Controller, Clerk-Recorder, Treasurer-Tax Collector, County Supervisor, Mayor and Council, City Clerk, Treasurer) whose every pay row is one flat rate; Ojai's elected rows. | Not show the amount until Luke decides (README rule 6). |
| `court_position` | County titles "Court Judge" and "Court Commissioner" (Superior Court, state employment). | Not present it as a County job until Luke decides. |

Fields that are not in the contract are dropped.

PDF notes from building the foundation (pdfjs-dist 6.4):

- The County PDF's numbers come out as whole strings. Each `$` is a separate item drawn just left of its number, and `groupLines` merges the two.
- Fillmore's page is rotated 90 degrees. `extractPdfItems` converts it to reading order, and Steps 6 and 7 extract.
- Fillmore left-aligns each `$` and right-aligns the amount. `segmentLine` pairs each `$` with its amount.

## County of Ventura (`parsers/county-of-ventura.ts`)

Source: classsalary.pdf, status `hr_report`. Its effective date is the pay period beginning date in the report header. Board-adopted pay is in the MOAs and salary resolutions at https://hr.venturacounty.gov/policies-memorandum, recorded as `adoption_url`. The survey copy is Pay Period 2026-20 (13 to 26 Sep 2026): 1,136 rows, which give 1,134 classes, 1,132 of them with pay, and 2 skipped rows.

- **Page types.** The parser tells pages apart by what is on them: cover, union legend, Market Based Premium Pay, report. A report page is any page with the JOB / DESCRIPTION / AT / UNION / FLSA header.
- **Column bounds.** These come from each page's own header labels. Text cells are placed by their left edge and amounts by their right edge.
- **Merged items.** pdfjs sometimes returns two cells as one item, as in "UNION FLSA" in the page 5 header. The font is monospace, so `splitWords` splits such items back into words at their character positions.
- **Pay unit.** It is whichever multiplier, 2,080 hours or 26 periods, reproduces the printed annual figures to the cent; both are checked on every row. The legend says N means hourly, but five VCPFA fire suppression classes are marked N and print biweekly rates: Firefighter, Firefighter Trainee, Fire Engineer, Fire Captain and Fire Investigator Specialist. Annual figures are kept as printed (`annual_basis: published`). One row is a cent off the computed figure: 01570 Fire Inspector II.
- **Bargaining unit.** `bargaining_unit` is the union legend's description for the row's union code, e.g. UPC is "SEIU Administrative Support" and FFF is "VCPFA Safety Retirement". Codes the legend does not list (XBJ, XBR, KDP, KDR) and QNU ("No Union Assigned") get null.
- **Confidential.** `confidential` is true when the legend's own unit name says Confidential: MCC "MGMT Confidential Clerical", 13 classes, which include every "-C" and "-CC" title.
- **Employment type.** "Per Diem" and "-PDP" titles are `per_diem` (50 classes; PDP read as the per diem pool, [CONFIRM]); "County Worker-Extra Help-Z" is `temporary`. Everything else is `unknown`: the report has no full-time or part-time column.
- **Adoption.** `adoption_ref` is null (the report cites no resolution); `adoption_url` points at the MOAs and salary resolutions.
- **Skipped and null rows.** RETIR and TERMI ($0 payroll status codes) are skipped. Pay is null for 09999 Commission/Board Members ($1.00/hr, a nominal rate) and for 00655 County Worker-Extra Help-Z ($16.00 to $118.23/hr, a 7.4x spread). All four are listed under `confirm`.
- **Tests.** The fixture `parsers/fixtures/county-of-ventura-items.ts` holds real items from the PDF. When the PDF is cached, a second set of tests checks the whole file: that a regex read of each row's text matches its position-based read, the annual and monthly arithmetic, and the exception lists. Exact totals are checked only for the survey copy's sha256.

## Santa Paula, Fillmore and Ojai (`parsers/city-of-santa-paula.ts`, `city-of-fillmore.ts`, `city-of-ojai.ts`)

Shared cell, date and tolerance helpers are in `parsers/valley-common.ts`. Each parser has a fixture of real items in `parsers/fixtures/<agency>-items.ts`. When the PDF is cached, its tests also validate the whole file; exact totals are checked only for the sha256 of the copy retrieved on 2026-10-28.

**Santa Paula.** Two documents, joined on the 3-digit class code:

- View/6174 is headed "Proposed 10.1.25 FY 26/27 Salary Schedule". It has status `proposed` and gives each class its `pay`, `raw_row` and `source_document_id`, so a page shows the "Proposed" label from the document (README rule 1). FY 25/26 ended on 2026-06-30, so FY 26/27 is the current fiscal year's schedule. (Until 2026-10-28 the order was the other way round; changed on the verification finding.)
- View/6175 is headed "FY 25/26 Salary Schedule". It gives each class one pay variant labeled "FY 25/26 (prior year)". The document states no adoption, resolution or effective date, so its status is `hr_report`.
- A code found only in FY 25/26 keeps that row as its pay, from that document, and is listed (none in the current files).
- Values are right-aligned, so cells are placed by their centres against the `Hourly-1` to `Annual-5` header labels.
- Pay is the 5 hourly steps at 2,080 hours. Where a row prints annual figures, they are copied as published after a check against hourly × 2,080.
- Titles are published as printed, including words cut off in the source ("ANIMAL SERVICES COORDINAT") and the misspelling "MAINTANENCE". Each is flagged under `confirm`.
- Pay is null for 213 Planning Commissioner (50.00) and 900 Councilmember (600.00). Each prints one amount in the Hourly-1 column, and its unit is not stated.
- Rows that print hourly rates only get `annual_is_full_time_equivalent` (17 classes). Eight of them (801, 803, 804, 811, 818, 819, 821, 822) start at $16.50 in both years and get `below_state_minimum_wage`.
- Totals: 97 classes, 95 with pay (all from FY 26/27), 95 with a prior-year variant.

**Fillmore.** View/807, "Effective July 1, 2026", status `adopted`.

- `adopted_date` is null. The footer's "Adopted 03/13/18" is the schedule's first adoption, not the adoption of these rates, and its last listed revision prints as "01/01/026".
- Groups become `bargaining_unit`. Columns come from each table's header labels; the confidential table has no "Range" label, so the previous table's range column is reused.
- Hourly pay is annualized with each row's stated annual hours (1,885, 2,080 or 2,912).
- Each fire class is printed twice, as an annual row and an hourly row. The two become one class: hourly steps at 2,912 hours, with the annual row's figures as published. The *Temporary Alternative Schedule* row (2,080 hours) becomes a pay variant.
- A part-time row that prints only a Min rate is one rate (min = max).
- Every pay row and variant carries `effective_from` 2026-07-01, the date printed on every page.
- `employment_type` comes from the section: part-time rows `part_time`, PAID FIRE VOLUNTEER PERSONNEL rows `volunteer` (even "Volunteer Fire Engineer (Part-Time)"). The two volunteer rows in the HOURLY column (CERT Program Instructor $45.75, Safety Movie Officer $60.00) keep their hourly pay with `annual_is_full_time_equivalent` and a [CONFIRM] asking whether they are stipends.
- Daily and per-shift volunteer amounts have no contract unit, so 6 volunteer classes have null pay.
- A trailing asterisk on 7 IUOE titles is not explained in the document. It is dropped from the title and kept in `raw_row`.
- Totals: 66 classes, 60 with pay.

**Ojai.** View/3042, Exhibit A to Reso 2026-26, adopted 06/23/26, effective July 6, 2026.

- Classes join the page 3 range table on range code. Pay is the class row's hourly Steps A to E at 2,080 hours. Where the range row's hourly steps match, its annual Steps A and E are copied as published, and `raw_row` holds both lines.
- A leading `*` gives `flsa_status: exempt`; no asterisk gives `non_exempt`, as the document's legend reads.
- "Contract" and "Flat Rate" in the Range column are not range codes, so `range_code` is null for those classes.
- The three elected offices are included with their monthly amounts and `single_incumbent`.
- Every pay row carries `effective_from` 2026-07-06, the document's effective date.
- Classes under "HOURLY RATED POSITIONS" get `annual_is_full_time_equivalent`; the heading does not say part-time, so `employment_type` stays `unknown` ([CONFIRM]). CalPERS Extra-Help Retired Annuitant is `temporary` from its title.
- The two CalPERS retired annuitant classes (range OPEN, $17.56 to $129.81) have null pay, because the spread is above 3.
- Specialty pay tables are not parsed.
- Totals: 66 classes, 64 with pay.

## Port Hueneme and Moorpark (`parsers/city-of-port-hueneme.ts`, `city-of-moorpark.ts`)

**Port Hueneme.** View/10402, "All Combined for FY 27 Salary Table 10 19 26", 12 pages. It has five schedules, each with its own date: Executive Management and Management 1/2/2027, PHPOA 7/6/26, SEIU 10/12/2026, Part Time Unrep 7/1/2024 and Seasonal 07/01/2024. No resolution or adoption date is printed, so the status is `hr_report`.

- Rows are rebuilt by position. A block is Base/Mid/Top (or Step 1 to 10). Each amount goes to the nearest column header. Title and group lines go to the block whose rows they sit between. Pages 2 to 4 have no column header and reuse page 1's.
- Classes are joined on the normalized title, because NEOGOV codes are free text and are not in the PDF.
- `pay` is the row in effect on the run date (California time). When several rows are in effect, the most recently effective one wins. Other rows are `pay_variants` with `effective_from`. The management schedule is future-dated, so its 38 classes have null pay and a 1/2/2027 variant until a run on or after that date.
- Units:
  - Base and Top are hourly. The printed annual is copied as published and checked against hourly × 2,080.
  - PHPOA rows use the printed monthly, since sworn rows' annual is monthly × 12, which is about hourly × 2,184. Their `hours_per_year` is the whole number of hours that Base and Top both imply (printed annual / printed hourly): 2,184 for Police Officer, Senior Police Officer and Police Sergeant, 2,080 for the other PHPOA rows. So annual / hours_per_year gives back the printed hourly rate ($103,410.96 / 2,184 = $47.35). The 2,184 is derived, not printed ([CONFIRM]).
  - Mid is a midpoint, not a step, and stays in `raw_row`.
  - Seasonal rows keep all ten steps.
- A title that says Temporary beats its section: "Intern (Temporary)", printed in Part Time Unrep, is `temporary` ([CONFIRM]). Its $16.64 Base is below the state minimum wage and is flagged.
- Footnotes "*Effective 06/23/2025" and "* Effective upon Council approval 03.17.2025" date their asterisked rows.
- Totals: 114 classes, 75 with pay.

**Moorpark.** View/20897, Resolution No. 2026-4422, adopted July 1, 2026; it rescinds Reso 2026-4385. The scan has an OCR text layer. Each class is checked across Section 1 (ranges), the two Classification & Salary Schedule tables (pages 14 to 17) and the Exhibit A step tables.

- A range counts only when two listings agree on it.
- A step counts only when two of its OCR readings agree to the cent: the annual, hourly × 2,080 or biweekly × 26.
- A range must also pass the 2.5% step and range-to-range checks.
- Trailing OCR numerals become roman numerals ("111" -> "III"), and each fix is listed.
- Pay is annual with 13 steps. `effective_from` is null, because the resolution names only "the first full pay period commencing on or after July 1, 2026" (paycheck July 17, 2026).
- View/20657, the hourly plan (Reso 2026-4384), is image-only. It is not OCRed. Its positions come in as a hand transcription: save `data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv` with the header `title,range,step_a,step_b,step_c,step_d,step_e,page` (hourly rates exactly as printed, blank trailing steps allowed) and optional comment lines `# adoption_ref: ...`, `# adopted_date: YYYY-MM-DD`, `# effective_date: YYYY-MM-DD` typed from the scan. `parseHourlyPlanCsv` refuses any row it cannot read exactly (gaps, a step below the previous one or more than 10% above it, a bad page number). Each row becomes a class from the hourly plan document with `annual_is_full_time_equivalent`, its `raw_row` naming the CSV line and scan page; keys that collide with a salaried class get "--hourly". No transcription has been made yet.
- Where the by-range table disagrees with the other listings, the confirm text cites Exhibit A's own row label: "PUBLIC WORKS TECHNICIAN II" starts at $5,276.27 a month, which is range 49 step A ($63,315.20 / 12), so the by-range table (p. 15: ranges 41 and 46 for PW Technician I and II) is the outlier and is reported as a likely typo for HR. Section 1's "Deputy City Clerk 51" is read as Deputy City Clerk I (range 51 in both tables; the "I" was lost in the scan).
- Competitive / Non-Competitive is kept in `raw_row` only; `at_will` and `flsa_status` stay null ([CONFIRM] whether Non-Competitive means at-will).
- Totals: 102 classes, all with pay. 73 of 73 ranges read cleanly. Two single-listing titles were skipped.

## Series, inferred ladders and career type links (`series.ts`, `career-type-map.ts`, `starter-series.ts`)

Run after any parser run:

```sh
npx tsx ingest/gov/series-run.ts [--dry-run]
```

It reads every `data/public/<agency>/classes.json` and writes `data/public/<agency>/series.json` and `data/public/starter-series.json`. Each file is validated (`SeriesFileSchema`, `StarterSeriesFileSchema`) before it is written, and rewritten only when it changed. The output carries the classes file's `generated_at`, not a run time, so a second run reports `unchanged`. `series-files.test.ts` fails when a written file is stale.

**series.json** has `series` (slug, name, kind, key, `class_keys` lowest pay first, `members` with level, track, lane and the pay used, `career_types`), `edges`, `class_career_types`, `unmapped_top` (the 30 largest series with no career type) and `review` (level-order conflicts, equal pay, ambiguous supervisory titles).

**Edges.** Every edge is `relation: qualifies_for`, `basis_section: title_pattern`, `derived_by: "title-pattern v1"`, `review_status: proposed`, `required_years: null`, with `basis_text` "Typical progression, inferred from job titles and pay" (README rule 5), a `reason` and a `pay_check` holding both classes' annual figures.

**Grouping.** A series is the title with its level marker removed, after expanding the County's and Santa Paula's abbreviations (series-only expansions; classes.json is untouched) and folding plurals.

- Level markers: I to V; Trainee and Apprentice (below I); Junior, Assistant, Associate, Senior, Lead, Supervising, Principal, Managing, Chief and Head as a leading word, or trailing after " - " or "," ("Planner - Assistant"); Lead and Senior also as a plain trailing word ("Water Utility Operator Lead").
- Not levels: a trailing Assistant ("Administrative Assistant", "Medical Assistant"); Assistant, Associate, Chief or Principal in front of an executive title (any title with Director, Sheriff, Counsel, Assessor, Treasurer, Controller, Commissioner, Recorder or Registrar; a title starting or ending with Chief; City Manager, City Clerk, County Clerk, District Attorney, Public Defender, Public Guardian, Medical Examiner); "Chief ... Officer" (C-suite); "Assistant to the ..."; Senior before Center, Nutrition, Citizen or Adult. Deputy is never a level.
- Supervisor, Superintendent and Manager are levels only in titles without a numeral. Such a title joins a staff series when exactly one fits: same base, same base with the last word's stem ("Planning Manager" joins Planner, "Accounting Manager" Accountant, "Engineering Manager" Engineer), or the only series that extends the base ("Warehouse Supervisor" joins Warehouse Coordinator); if several extend it, the only one with two or more classes. Never a director's series, never for department bases (Public Works, Recreation, Human Resources, IT, Community Services and others), and never when the supervisory class's minimum is above 1.5 times the series' top pay ("Pharmacy Supervisor" is not a pharmacy technician level). Otherwise supervisory titles with a shared base form a `supervisory` series ("Public Works (supervisory)").
- Sworn ranks use explicit tables (`kind: rank_family`): police (Recruit/Trainee, Officer, Senior Officer, Sergeant, Lieutenant, Commander/Captain), deputy sheriff (Trainee, Deputy, Senior Deputy, Sergeant, Lieutenant, Captain, Commander; the County's bare "Commander" counts only in a Sheriff unit), firefighter (Trainee, Firefighter, Engineer, Captain, Battalion Chief, Division Chief). Chiefs, assistant and deputy chiefs stay out.
- A series needs at least two nodes.

**Order and validity.**

- Pay is the class's current `pay`; when that is null, its only future-dated schedule row (Port Hueneme management, 1/2/2027), and the edge says so. Classes with neither stay in the series, last and unlinked.
- Members are ordered by annual_max, then annual_min. Consecutive levels are linked when the higher one pays strictly more (annual_max, then annual_min). Classes at the same level are parallel and never linked to each other.
- Two numerals, two rank words or two sworn ranks in the opposite order to pay give no edge and go to `review.level_order_conflicts`.
- Edges stay inside one lane: employment track (regular, part-time, seasonal, temporary, per diem; from the schedule's employment type, else the title: P/T, Part-Time, Per Diem, PDP, Extra Help, Seasonal, Temporary), confidentiality, and staff or supervisory. The supervisory lane is entered from the best-paid staff class below it. Part-time or seasonal to full-time is linked only when both schedules state the type; no class in the current files states `full_time`, so there are no such edges yet.
- Confidential duplicates collapse into the class at the same level: "(C)", and the County's "-C" and "-CC" titles in the MGMT Confidential Clerical unit. So do the County's FLSA duplicates ("-E", "-NE"). A confidential class with no counterpart keeps its own lane ("Office Assistant-C" to "Senior Office Assistant-C").

**Edge checks** (`edgeChecks`; each one is listed in `review.edges_to_review`):

- A numeral gap (I to III) over a level that exists in the same lane is dropped: that level is out of pay order and already a level-order conflict (County Account Executive I to III; II pays more than III).
- A numeral gap whose skipped level exists only as variant titles of the same base in other series loses 0.2 (County Resource Mgmt Agy Tech I to III; II exists only as -EH, -Plng and -B/S).
- An upper class that starts below the lower class's minimum loses 0.1 (Attorney III to Senior Attorney, Senior Deputy Sheriff to Sheriff's Sergeant, Plan Check Engineer III to Senior Plan Check Engineer).
- A Supervisor to Manager edge that skips a "<base> Superintendent..." class loses 0.1 (Moorpark Public Works Supervisor to Public Works Manager, over Public Works Superintendent/Inspector).

**Confidence** (0 to 1, by how clean the pattern is): consecutive numerals 0.9 (Trainee to I 0.85), numerals with a gap 0.8, rank words 0.75, top numeral to a rank word 0.7, sworn ranks 0.7, part-time to full-time 0.6, supervisory 0.55 (exact base), 0.5 (stem or only extension), 0.4 (only multi-class extension), 0.45 (supervisory-only series). Minus 0.1 when pay is compared on a future-dated row, minus 0.1 when the upper class starts above 1.25 times the lower class's top pay, and the edge-check penalties above.

**Career types** (`career-type-map.ts`). Keyword rules on the expanded title, each link `match_basis: keyword`, `reviewed: false`, with its rule id. Rules: Accountant; Electrician; Registered Nurse and Public Health Nurse; Medical Assistant; Programmer, Programmer Analyst and Software or Applications Developer; Data Analyst; Warehouse, Storekeeper, Stock Clerk; Truck Driver; Courier (delivery-driver); Customer Service Representative; Teacher; and, since 2026-11-10, Police Officer, Police Recruit and Deputy Sheriff; Firefighter and Fire Control Worker; Licensed Vocational Nurse; Nursing Assistant; Carpenter; Plumber, Pipefitter and Steamfitter; HVAC and Air Conditioning; Auto Mechanic and Automotive Technician; Case Aide, Community Services Worker and Peer Specialist; Graphic Designer; Administrative Assistant, Office Assistant and Secretary; Desktop Support, Help Desk, Information Systems or Information Technology Technician and IT Support; Environmental Scientist and Environmental Health Specialist. Managers, directors, chiefs and supervisors ("Supervisor", "Supervising") are excluded by every rule, the same way, since first-line supervisors have their own occupation codes. GIS titles are not software developers (GIS Analyst/Programmer is SOC 15-1299.02). Not mapped on purpose: Public Safety Dispatcher and 911 (police and fire dispatch is not the `dispatcher` career type), Nurse Practitioner, Clinical Nurse Specialist, Non-Registered Nurse, Nurse Extern, Accounting Technician/Assistant, Data Systems Analyst, Preschool Teacher, and titles that do not say what the work is (Mechanic I, Administrative Specialist, Graphics Technician, Fire Engineer).

**Starter series** (`starter-series.ts`). Candidate families in priority order (the families Luke named first); the first 15 found in at least three agencies are selected, each with its member class keys per agency (lowest pay first), the agency's series slugs and its edge count. Families that miss are listed under `not_selected` with their agency count.

**Totals (2026-10-28 classes files, after the verification fixes).**

| Agency | Series | Classes in a series | Edges | Career type links |
|---|---|---|---|---|
| county-of-ventura | 237 | 745 of 1,134 | 485 | 50 |
| city-of-port-hueneme | 22 | 61 of 114 | 35 | 4 |
| city-of-moorpark | 19 | 45 of 102 | 26 | 2 |
| city-of-santa-paula | 13 | 35 of 97 | 22 | 2 |
| city-of-ojai | 12 | 32 of 66 | 20 | 2 |
| city-of-fillmore | 6 | 17 of 66 | 10 | 1 |

Starter series: maintenance worker, office assistant, accounting assistant, engineering technician, recreation leader, police officer or deputy sheriff, water or wastewater operator, planner, IT support, lifeguard and aquatics, student worker or intern, public safety dispatcher, mechanic, accountant, civil engineer. Firefighter (County and Fillmore only) and library (County only) are in fewer than three agencies.

## Open items

- [CONFIRM: City of Ventura hr_url is its Job Descriptions & Salary Schedule page; the survey found no separate HR home page.]
- [CONFIRM: Simi Valley pay_schedule_page_url and class_specs_url are unverified; the site returns 403.]
- [CONFIRM: Thousand Oaks: is there a 2026-27 Executive schedule? The EX PDF says July 5, 2025.]
- [CONFIRM: Santa Paula FY 26/27: adopted, or still proposed? It is each class's pay now, labeled proposed.]
- [CONFIRM: reuse_status is own_docs_ok for the ten agencies whose own pay documents are parsed and link_only for Simi Valley.]
- [CONFIRM: annual pay for part-time, seasonal, temporary, per diem, volunteer and hourly-rated classes is a full-time equivalent (caveat annual_is_full_time_equivalent); pages should show the hourly rate for them.]
- [CONFIRM: rows below the state minimum wage ($16.90 from 2026-01-01): Santa Paula 801, 803, 804, 811, 818, 819, 821, 822 ($16.50) and Port Hueneme Intern (Temporary) ($16.64). The printed numbers are kept and flagged; what is paid now?]
- [CONFIRM: single_incumbent classes (County elected offices, County Executive Officer, County Counsel; the City Managers of Moorpark, Santa Paula, Fillmore and Ojai; Ojai's Mayor & Council, City Clerk and Treasurer): keep, exclude, or show without the amount? (README rule 6)]
- [CONFIRM: County 01820 Presiding Court Judge, 01845 Superior Court Judge and 01509 Court Commissioner are Superior Court (state) positions: keep them in the County catalog?]
- [CONFIRM: County "PDP" read as the per diem pool (employment_type per_diem); "Extra Help" as temporary.]
- [CONFIRM: Santa Paula FY 25/26 (View/6175) prints no adoption; which council action adopted it? Its status is hr_report until then.]
- [CONFIRM: Santa Paula titles cut off in the source (108, 311, 328, 329, 330, 331, 402, 501) and "MAINTANENCE WRK II" (335): what are the full titles?]
- [CONFIRM: Santa Paula 213 Planning Commissioner (50.00) and 900 Councilmember (600.00): per meeting, per month? Pay is null until known.]
- [CONFIRM: Fillmore: which council action adopted the rates effective July 1, 2026? The footer's last revision reads "01/01/026".]
- [CONFIRM: Fillmore: what does the asterisk after 7 IUOE titles mean? Every one states 1,885 annual hours.]
- [CONFIRM: Fillmore volunteer rates under "DAILY PER SHIFT" Min/Max: which is daily and which per shift?]
- [CONFIRM: Ojai elected offices (Mayor & Council Members, City Clerk, Treasurer) and Santa Paula's Councilmember and Planning Commissioner are in the catalog as classes: keep them?]
- [CONFIRM: Port Hueneme: the current (pre-1/2/2027) Executive Management and Management rates are not in View/10402, so 38 classes show null pay until January 2, 2027. Add the per-unit PDF (survey: View/10401, 10404, 10232 or 10231) to the registry as an auto document?]
- [CONFIRM: Port Hueneme: Parking Enforcement Officer and Parking Enforcement Officer-Senior are in both the PHPOA and SEIU schedules with different pay. Which unit are they in now? Pay uses SEIU (10/12/2026).]
- [CONFIRM: Port Hueneme: "Parking Enforcement Officer P/T" is listed twice in the part-time schedule ($25.60 to $33.71 and $25.85 to $34.04), so pay is null. Which row applies?]
- [CONFIRM: Port Hueneme: the asterisks on SEIU "Code Compliance Officer Senior*" and "Community Development Technician Senior*" have no footnote. What do they mean?]
- [CONFIRM: Port Hueneme: PHPOA sworn rows imply 2,184 hours a year (stored as hours_per_year, derived, not printed). Police Officer Trainee's lone $34.38 is read as hourly. "Commmunity" is a source typo. Should the three "Lifeguard - X and - Y" seasonal titles be split?]
- [CONFIRM: Moorpark: what is the first day of "the first full pay period commencing on or after July 1, 2026"? effective_from is null until known.]
- Moorpark Public Works Technician I and II ranges: settled from the source (Exhibit A's labelled rows agree with ranges 46 and 49); only telling HR about the p. 15 typo remains. Section 1's "Deputy City Clerk 51" is Deputy City Clerk I (settled).
- [CONFIRM: Moorpark: is the by-title table's "Senior Account Technician I" (range 59) the "Senior Account Technician"? It was not made a separate class.]
- [CONFIRM: Moorpark hourly plan (View/20657, Reso 2026-4384) is image-only. Transcribe it into data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv (the parser reads it), or ask HR for a text or Excel copy?]
- [CONFIRM: Moorpark: does Non-Competitive service mean at-will?]
- [CONFIRM: Series: every ladder edge is inferred from titles and pay (review_status proposed). Which ones should admin review first? Suggest the 36 supervisory edges and the 6 Port Hueneme edges that compare pay on the 1/2/2027 management rows.]
- [CONFIRM: Series: the sworn rank tables (Officer, Senior Officer, Sergeant, Lieutenant, Commander; Deputy, Senior Deputy, Sergeant, Lieutenant, Captain; Firefighter, Engineer, Captain, Battalion Chief) are the usual California order, not taken from any agency's specs. No schedule lists a Lieutenant, so Sergeant links straight to Commander or Captain.]
- [CONFIRM: Series: the County "-C"/"-CC" suffix is read as confidential because every such class is in MCC "MGMT Confidential Clerical", and "-E"/"-NE" as FLSA duplicates because every "-E" class is exempt and every "-NE" class non-exempt. County HR to confirm.]
- [CONFIRM: Series: County Account Executive III pays less (top step) than Account Executive II, so II and III are not linked, and I to III is dropped until the levels are reviewed.]
- [CONFIRM: Series: review the edges in review.edges_to_review first (County Resource Mgmt Agy Tech I to III, Attorney III to Senior Attorney, Senior Deputy Sheriff to Sheriff's Sergeant, Plan Check Engineer III to Senior Plan Check Engineer; Moorpark Public Works Supervisor to Manager).]
- [CONFIRM: Series: Santa Paula Maintenance Wrk II to Street Maint Leadworker is not linked (different title base); the survey's ladder for it comes from the official qualification text, so it waits for Phase C.]
- [CONFIRM: Series: Assistant City Clerk is not treated as a level of City Clerk, nor Chief Deputy Executive Officer of Deputy Executive Officer (executive and C-suite rules); Assistant City Engineer is a level of City Engineer. Right calls?]
- [CONFIRM: Series: four County supervisory titles fit several series and stay unattached: Maintenance Supervisor (Maintenance Worker or Maintenance Electrician), Sr Behavioral Health Manager, Telecom Network Supervisor, Data Systems Manager.]
- [CONFIRM: Career types: unmapped pending a decision: Account Executive I-III (sales-representative or account-manager?), Graphic Designer (product-designer is a different SOC), Solid Waste Equipment Operator and Equipment Operator (truck-driver-cdl?), Circulating Operating Room Nurse and Nursing Care Coordinator (RN classes, but the titles do not say registered).]
