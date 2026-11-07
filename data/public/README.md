# data/public: City and County pay catalog (Phase A)

Every job class and its pay for the County of Ventura and the cities, taken from each agency's own pay schedule document. Design and rules: [docs/public-careers/README.md](../../docs/public-careers/README.md). Parser notes: [docs/public-careers/ingest.md](../../docs/public-careers/ingest.md). Sources per agency: [docs/public-careers/survey-2026-10-27.md](../../docs/public-careers/survey-2026-10-27.md).

As of 2026-10-28. Six agencies have data; five are waiting on a manual download or a records request.

## Rules the data follows

- Pay comes only from the agency's own schedule document, cited with its URL, sha256, retrieval time, effective date and status (`adopted`, `proposed` or `hr_report`).
- No number is invented. A value that could not be read exactly is null and listed under `confirm`. Every class keeps its source row text in `raw_row`.
- No data about individual employees: no names, no per-person pay. Classes whose one flat rate is effectively one person's pay carry the `single_incumbent` caveat.
- Ladders are inferred from titles and pay, and labeled that way. None comes from official minimum qualifications yet (that is Phase C).

## Files

| File | What it is | Written by |
|---|---|---|
| `<agency>/classes.json` | The agency, its source documents, every class with its pay, pay variants, caveats and raw row, the counts, and the open `[CONFIRM: ...]` questions. Validated against `ingest/gov/contract.ts` before it is written. | `ingest/gov/run.ts` |
| `<agency>/series.json` | Classes grouped into series (title families, sworn rank families, supervisory groups), proposed ladder edges ("typical progression, inferred from job titles and pay"), keyword links to career types (unreviewed) and lists for admin review. | `ingest/gov/series-run.ts` |
| `starter-series.json` | The 15 series families found in at least three agencies, chosen for the first pages, with each agency's member classes. | `ingest/gov/series-run.ts` |
| `inbox/` | Pay schedules that come in by hand (manual downloads and records-request files). Only `inbox/README.md` is tracked; everything else there is gitignored. | Luke, by hand |

### Reading a class (`classes.json`)

- `pay` is the class's current pay in the unit the schedule prints (`hourly`, `biweekly`, `monthly` or `annual`), with `annual_min` and `annual_max`. `annual_basis: "published"` means the annual figures were copied as printed; `"computed"` means rate × `hours_per_year` (or × 26, × 12). `steps` lists every step when the schedule does.
- `pay` is null when it could not be read reliably, or when the only schedule is future-dated (Port Hueneme management, effective 1/2/2027); the reason is in `confirm`.
- `pay_variants` hold the same class under another bargaining unit, a future-dated schedule or another year (Santa Paula's "FY 25/26 (prior year)"), each with its own `source_document_id` and `raw_row`.
- The status label for `pay` is the status of the class's `source_document_id`. Santa Paula's pay comes from a document with status `proposed`, so it shows as proposed.
- `employment_type` is what the schedule or title states (`full_time`, `part_time`, `seasonal`, `temporary`, `per_diem`, `volunteer`, `unknown`). It is never inferred from pay.
- `caveats` must be honoured on any page that shows the class:

| Caveat | Meaning | Page should |
|---|---|---|
| `below_state_minimum_wage` | Step 1 is below the California minimum wage on the run date ($16.90 from 2026-01-01). The schedule is probably out of date for that row. | Show the printed rate with a caveat. |
| `annual_is_full_time_equivalent` | Hourly pay for a part-time, seasonal, temporary, per diem, volunteer or hourly-rated class. The annual figure is rate × hours, not anyone's salary. | Lead with the hourly rate. |
| `single_incumbent` | An elected office or head of the agency at one flat rate: the amount is effectively one person's pay. | Not show the amount until Luke decides (README rule 6). |
| `court_position` | A Superior Court (state) position in the County's listing. | Not present it as a County job until Luke decides. |

- `class_spec_url` and `openings_url` are links built for people to follow; they are never fetched.

## How to run

```sh
export PATH="$HOME/.local/node/bin:$PATH"
npx tsx ingest/gov/run.ts --list          # agencies, access method, parser
npx tsx ingest/gov/run.ts all             # every agency, from the cached downloads in .cache/gov/
npx tsx ingest/gov/run.ts all --refresh   # download the auto-fetch documents again first
npx tsx ingest/gov/series-run.ts          # rebuild series.json and starter-series.json after any parser run
npx vitest run ingest                     # tests (the cached PDFs are checked in full when present)
```

`run.ts` without `--refresh` reads `.cache/gov/<agency>/` (gitignored) and fetches only what is missing. A file is rewritten only when something other than `generated_at` changed. `--refresh` is the only network step. It fetches only the registry's auto documents, checks robots.txt for `*` and `vccareer-bot` on every redirect hop, refuses every blocked host, and sends `vccareer-bot/0.1 (+https://venturacountycareers.com/about/data)`.

## Access per agency

| Agency | Access | Source document | Status in Phase A |
|---|---|---|---|
| County of Ventura (incl. Fire and Sheriff) | auto | classsalary.pdf, http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf | parsed |
| Port Hueneme | auto | https://www.ci.port-hueneme.ca.us/DocumentCenter/View/10402 | parsed |
| Moorpark | auto | https://www.moorparkca.gov/DocumentCenter/View/20897/2026-4422-Salary-Plan-July-2026; hourly plan View/20657 (image only) | parsed; hourly plan waits for hand entry |
| Santa Paula | auto | https://www.spcity.org/DocumentCenter/View/6174 (FY 26/27) and View/6175 (FY 25/26) | parsed |
| Fillmore | auto | https://www.fillmoreca.gov/DocumentCenter/View/807/Public-Pay-Schedule---PDF | parsed |
| Ojai | auto | https://ojai.ca.gov/DocumentCenter/View/3042/Salary-Schedule | parsed |
| City of Ventura | manual download | Salary Schedule, DocumentCenter/View/39604 (Cloudflare blocks bots) | waiting for the file; no parser yet |
| Oxnard | manual download | Classification and Salary Listing FY 26-27 + Resolution 16,067 (oxnard.gov blocks AI crawlers) | waiting for the file; no parser yet |
| Camarillo | manual download | 26-27 Compensation and Salary Ranges (Revize host disallows bots) | waiting for the file; no parser yet |
| Thousand Oaks | manual download | TOCEA, TOMA, SMA and EX schedules under /corecode/ (robots.txt disallows) | waiting for the files; no parser yet |
| Simi Valley | records request | none reachable (the site returns 403 to automated requests) | waiting for the records request |

Hosts that are never fetched, whatever robots.txt says: governmentjobs.com and schooljobs.com (NEOGOV), calopps.org, oxnard.gov, cityofventura.ca.gov, toaks.gov `/corecode/`, cms7files.revize.com and cityofcamarillo.org, simivalley.org (`BLOCKED_SOURCES` in `ingest/gov/fetch.ts`).

### Manual downloads (`inbox/`)

1. Open the link in [inbox/README.md](inbox/README.md) in a browser and save the file without renaming it into `data/public/inbox/<agency-slug>/` (for example `data/public/inbox/city-of-oxnard/`).
2. Files that come back from a records request go in the same folder. Note who sent each file and when in the request log in [docs/public-careers/requests.md](../../docs/public-careers/requests.md).
3. Run `npx tsx ingest/gov/run.ts <agency-slug>`. A parser reads the folder with `ctx.inbox()`. With an empty folder the run reports `missing_input` and writes nothing. The four manual-download cities have no parser yet: one gets written once a real file is in the folder.
4. Moorpark's image-only hourly plan is entered by hand as `data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv` with the header `title,range,step_a,step_b,step_c,step_d,step_e,page` (hourly rates exactly as printed). The Moorpark parser reads it when present and refuses any row it cannot read exactly.

`npx tsx ingest/gov/run.ts --inbox-readme` rewrites `inbox/README.md` from the registry.

## Counts (2026-10-28)

| Agency | Classes | With pay | Skipped rows | Confirm items | Series | Classes in a series | Ladder edges | Career type links | Caveats |
|---|---|---|---|---|---|---|---|---|---|
| county-of-ventura | 1,134 | 1,132 | 2 | 19 | 237 | 745 | 485 | 50 | 9 single_incumbent, 3 court_position, 49 full-time equivalent |
| city-of-port-hueneme | 114 | 75 | 0 | 13 | 22 | 61 | 35 | 4 | 16 full-time equivalent, 1 below minimum wage |
| city-of-moorpark | 102 | 102 | 2 | 11 | 19 | 45 | 26 | 2 | 1 single_incumbent |
| city-of-santa-paula | 97 | 95 | 0 | 19 | 13 | 35 | 22 | 2 | 17 full-time equivalent, 8 below minimum wage, 1 single_incumbent |
| city-of-fillmore | 66 | 60 | 0 | 10 | 6 | 17 | 10 | 1 | 26 full-time equivalent, 1 single_incumbent |
| city-of-ojai | 66 | 64 | 0 | 5 | 12 | 32 | 20 | 2 | 8 full-time equivalent, 4 single_incumbent |
| **Total** | **1,579** | **1,528** | **4** | **77** | **309** | **935** | **598** | **61** | |

Why some classes have no pay: County 09999 Commission/Board Members ($1.00/hr, nominal) and 00655 County Worker-Extra Help-Z (a 7.4x spread); Port Hueneme's 38 management classes (only rate effective 1/2/2027) and Parking Enforcement Officer P/T (listed twice); Santa Paula 213 Planning Commissioner and 900 Councilmember (unit not stated); Fillmore's 6 volunteer classes paid per day or per shift; Ojai's 2 CalPERS retired annuitant classes (a 7.4x spread). Skipped rows: County RETIR and TERMI (payroll status codes); Moorpark's two single-listing titles (Section 1 "Deputy City Clerk", read as Deputy City Clerk I, and "Senior Account Technician I").

## Source documents and as-of dates

| Agency | Document | Status | Effective | Adopted | Retrieved | sha256 (first 12) |
|---|---|---|---|---|---|---|
| County of Ventura | classsalary.pdf, Pay Period 2026-20 (HR report ZVHR0001) | hr_report | 2026-09-13 | n/a (Board-adopted pay is in the MOAs and salary resolutions) | 2026-10-28 | 619a3d587706 |
| Port Hueneme | View/10402, "All Combined for FY 27 Salary Table 10 19 26" | hr_report | per section: Exec and Management 2027-01-02, PHPOA 2026-07-06, SEIU 2026-10-12, Part Time Unrep and Seasonal 2024-07-01 | not printed | 2026-10-28 | 739f49f2deab |
| Moorpark | View/20897, Resolution No. 2026-4422 | adopted | first full pay period on or after 2026-07-01 (date not printed) | 2026-07-01 | 2026-10-28 | 772da9a874c6 |
| Santa Paula | View/6174, "Proposed 10.1.25 FY 26/27 Salary Schedule" (each class's pay) | proposed | not printed | not printed | 2026-10-28 | e7d46bd6e99a |
| Santa Paula | View/6175, "FY 25/26 Salary Schedule" (prior-year variant) | hr_report | not printed | not printed | 2026-10-28 | e814eb37501b |
| Fillmore | View/807, "All Employee Pay Schedule", "Effective July 1, 2026" | adopted | 2026-07-01 | not printed for these rates | 2026-10-28 | 2a5db7d248cd |
| Ojai | View/3042, Exhibit A to Reso 2026-26 | adopted | 2026-07-06 | 2026-06-23 | 2026-10-28 | ed3e5d4786d5 |

The full URL, byte size and robots.txt verdict of each download are in `.cache/gov/<agency>/*.meta.json`. Each `classes.json` repeats the URL, sha256, bytes and retrieval time in `source_documents`.

## Open [CONFIRM] items

Every file's `confirm` array has the full list for that agency (77 lines). The ones that need a decision or an answer from outside:

**Decisions for Luke**

- [CONFIRM: single_incumbent classes (County Assessor, Auditor-Controller, Clerk-Recorder, County Counsel, County Executive Officer, County Supervisor, District Attorney, Sheriff, Treasurer-Tax Collector; the City Managers of Moorpark, Santa Paula, Fillmore and Ojai; Ojai's Mayor & Council Members, City Clerk and Treasurer): keep them, exclude them, or show them without the amount? (README rule 6)]
- [CONFIRM: County 01820 Presiding Court Judge, 01845 Superior Court Judge and 01509 Court Commissioner are Superior Court (state) positions: keep them in the County catalog?]
- [CONFIRM: County: show the 49 APCD (Air Pollution Control District) classes under the County of Ventura?]
- [CONFIRM: Port Hueneme: approve DocumentCenter/View/10401 (the current Executive and Management rates) as an auto-fetch document after a robots.txt check, or drop it in data/public/inbox/city-of-port-hueneme/? 38 classes have no current pay until then.]
- [CONFIRM: Moorpark hourly plan (View/20657): transcribe it into the inbox CSV, or wait for HR's text or Excel copy?]

**Questions for the agencies (in the drafts in requests.md)**

- [CONFIRM: Santa Paula FY 26/27 (View/6174) is headed "Proposed": was it adopted, by which resolution, from what date? Which council action adopted FY 25/26?]
- [CONFIRM: rows below the state minimum wage ($16.90 from 2026-01-01): Santa Paula 801, 803, 804, 811, 818, 819, 821, 822 ($16.50 in both years) and Port Hueneme Intern (Temporary) ($16.64). What is paid now?]
- [CONFIRM: County: is "PDP" the per diem pool, and is "Extra Help" temporary employment? Board-adopted pay: which MOAs and resolutions does classsalary.pdf reflect?]
- [CONFIRM: Port Hueneme: do PHPOA sworn classes work 2,184 hours a year (stored as hours_per_year, derived from printed annual / printed hourly)? Which unit are Parking Enforcement Officer and -Senior in? Which of the two Parking Enforcement Officer P/T rows applies?]
- [CONFIRM: Moorpark: what is the first day of "the first full pay period commencing on or after July 1, 2026"? Is "Senior Account Technician I" the same class as "Senior Account Technician"? Does Non-Competitive mean at-will? (Tell HR: the by-range table on p. 15 lists Public Works Technician I and II at ranges 41 and 46; Section 1, the by-title table and Exhibit A say 46 and 49.)]
- [CONFIRM: Santa Paula: full titles for the codes cut off in the PDF (108, 311, 328 to 331, 402, 501), 405 "Police Senior" (Senior Police Officer?) and "MAINTANENCE WRK II" (335); the unit of 213 Planning Commissioner (50.00) and 900 Councilmember (600.00).]
- [CONFIRM: Fillmore: which council action adopted the July 1, 2026 rates? What does the asterisk after 7 IUOE titles mean? Are the paid fire volunteer hourly rates stipends, and which "DAILY PER SHIFT" column is daily?]
- [CONFIRM: Ojai: are the HOURLY RATED POSITIONS part-time?]

**Data rules to check**

- [CONFIRM: the California minimum wage table in ingest/gov/caveats.ts ($16.00 in 2024, $16.50 in 2025, $16.90 in 2026) was entered from the DIR FAQ, not re-read on this run; add the 2027 rate when it is announced.]
- [CONFIRM: every ladder edge is inferred (review_status proposed). Review the edges in each series.json `review.edges_to_review` first, then the supervisory edges.]
