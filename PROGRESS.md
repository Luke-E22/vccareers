# PROGRESS

Build log for vccareer.com against SPEC.md (v2.0). Newest phase first.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Scaffold | Done locally | `npm run check` and `npm run test:e2e` pass. CI and Vercel preview not yet run (no GitHub remote or Vercel project). |
| 1 Components | Done, committed | Acceptance review findings fixed. Playwright, axe and `visual:compare` pass. |
| 2 Data | Done, committed | Migrations and RLS tested on PGlite (98 tests); seed and import idempotent; 20 career types and 20 sample employers sourced and audited. `npm run check` (900 tests) and Playwright pass. No Supabase project yet. |
| 3 Quiz, 4 Directory, 5 Join and news | Next, in parallel | One commit per phase. |
| Public careers (City and County) | Phase A done, committed | 1,579 job classes with pay from six agencies (County, Port Hueneme, Moorpark, Santa Paula, Fillmore, Ojai), 309 series, 598 inferred ladder edges (proposed), 15 starter series. Four cities need manual downloads; Simi Valley a records request. Pages next. |

## Public careers, Phase A: City and County pay catalog

Updated 2026-10-28, after the verification pass. Code: `ingest/gov/`. Output: `data/public/`. Docs: `data/public/README.md`, `docs/public-careers/ingest.md`, `docs/public-careers/requests.md`. Nothing committed.

### Status

Phase A is done for the six auto-fetch agencies. The four manual-download cities and Simi Valley (records request) are waiting on files. Every verification finding is fixed or declined with a reason, except finding 1 (outside Phase A; see below).

- `npx vitest run ingest`: 17 files, 312 tests pass.
- `npx tsc --noEmit`: no errors in `ingest/`. The 2 errors it reports are in other workflows' files (`app/join/page.tsx`, `e2e/quiz-results.spec.ts`).
- `npx eslint ingest --max-warnings=0`: clean.
- `npm run lint:colors`: clean.
- `npx tsx ingest/gov/run.ts all` (from `.cache/gov/`, no network) and `npx tsx ingest/gov/series-run.ts`: all files valid and current. `next build` was not run, per instructions.

### Counts (2026-10-28)

| Agency | Classes | With pay | Skipped | Confirm | Series | Edges | Career type links | Source status |
|---|---|---|---|---|---|---|---|---|
| County of Ventura | 1,134 | 1,132 | 2 | 19 | 237 | 485 | 50 | hr_report, effective 2026-09-13 |
| Port Hueneme | 114 | 75 | 0 | 13 | 22 | 35 | 4 | hr_report, dates per section |
| Moorpark | 102 | 102 | 2 | 11 | 19 | 26 | 2 | adopted, Reso 2026-4422, 2026-07-01 |
| Santa Paula | 97 | 95 | 0 | 19 | 13 | 22 | 2 | pay from FY 26/27 (proposed); FY 25/26 is the prior-year variant |
| Fillmore | 66 | 60 | 0 | 10 | 6 | 10 | 1 | adopted, effective 2026-07-01 |
| Ojai | 66 | 64 | 0 | 5 | 12 | 20 | 2 | adopted, Reso 2026-26, effective 2026-07-06 |
| **Total** | **1,579** | **1,528** | **4** | **77** | **309** | **598** | **61** | |

### Compliance cleanup (orchestrator, 2026-10-28)

The verifier found 31 cached page bodies under `.cache/audit/` from hosts our rules forbid (governmentjobs.com, schooljobs.com, oxnard.gov, a Camarillo redirect), fetched by the Phase 2 link audit. They were deleted along with 65 entries in `.cache/audit/links.json`; `npx tsx ingest/gov/blocked-report.ts` now reports 0. The Phase 2 data files still cite some governmentjobs.com URLs as evidence links (citations only, nothing copied).

### Verification findings

1. **MUST, not fixed here: blocked hosts in `.cache/audit/`.** These files belong to another workflow's link audit (`.cache/audit/03-links.mjs`). That is outside the paths this task owns, and deleting them can't be undone, so I did not delete or edit anything there. New read-only check: `npx tsx ingest/gov/blocked-report.ts` (exit 1). It lists **31** cached entries from blocked hosts in `.cache/audit/links.json`:
   - 21 governmentjobs.com
   - 7 schooljobs.com
   - 2 oxnard.gov
   - 1 cityofcamarillo.org redirect

   The toaks.gov home page is not blocked; only `/corecode/` is. Each entry names its body file under `.cache/audit/pages/`. **Owner action:** delete those 31 bodies and their `links.json` entries. Then make `03-links.mjs` call `blockedReason()` and send `USER_AGENT` from `ingest/gov/fetch.ts`, and never run it with `--refetch` against those hosts. `docs/public-careers/ingest.md` now states this rule for every tool that touches the web.
2. **MUST, fixed: Santa Paula order.** Each class's `pay`, `raw_row` and `source_document_id` now come from FY 26/27 (View/6174, status `proposed`). FY 25/26 is a "FY 25/26 (prior year)" variant. Parser 2.0.0.
3. **Fixed: minimum wage.** New caveat `below_state_minimum_wage` ($16.90 from 2026-01-01; table in `ingest/gov/caveats.ts`). It flags Santa Paula 801, 803, 804, 811, 818, 819, 821 and 822 and Port Hueneme Intern (Temporary). The numbers are kept, with one [CONFIRM] per file.
4. **Fixed: County confidential.** `confidential` is now true when the legend's unit name says Confidential: MCC, 13 classes, including 09156.
5. **Fixed: County employment type.** Added `per_diem` and `volunteer` to `EMPLOYMENT_TYPES`. "Per Diem" and "-PDP" titles are `per_diem` (50 classes), and Extra Help is `temporary`, with a [CONFIRM] on PDP. `series.ts` tracks agree.
6. **Fixed: County `adoption_ref`** is null. `adoption_url` and the notes are kept.
7. **Fixed (flagged, decision open):** new caveats `single_incumbent` (16 classes) and `court_position` (3 County classes), each with a [CONFIRM] for Luke. Pay is kept; pages should hide the amount until he decides.
8. **Fixed: Port Hueneme PHPOA hours.** Monthly rows keep the monthly unit, and `hours_per_year` is now the hours both Base and Top imply: 2,184 for Police Officer, Senior Police Officer and Sergeant. The value is derived, not printed, and has a [CONFIRM].
9. **Fixed in part: Port Hueneme.** Intern (Temporary) is `temporary`. The 38 management classes still have null pay. Fetching View/10401 needs Luke's approval and a robots.txt check; I did not fetch it.
10. **Fixed: Moorpark confirm text.** It now cites Exhibit A's own row labels: PUBLIC WORKS TECHNICIAN II starts at $5,276.27 a month, which is range 49 step A / 12. The by-range table is reported to HR as a typo. "Deputy City Clerk 51" is read as Deputy City Clerk I.
11. **Fixed in part: Moorpark coverage.** The parser now reads a hand transcription, `data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv`, and refuses any row it cannot read exactly. It is tested, but no transcription exists yet: the plan is image-only and I did not transcribe numbers myself. Competitive / Non-Competitive gets a [CONFIRM] but is **not** mapped to `at_will` (declined: that would be a guess).
12. **Fixed: effective dates.** Fillmore and Ojai pay rows carry `effective_from` 2026-07-01 and 2026-07-06.
13. **Fixed: full-time equivalents.** New caveat `annual_is_full_time_equivalent` covers:
    - hourly part-time, seasonal, temporary, per diem and volunteer classes
    - Ojai's HOURLY RATED POSITIONS (`employment_type` stays unknown, with a [CONFIRM])
    - Santa Paula's hourly-only rows
    - the Moorpark hourly CSV

    Fillmore's PAID FIRE VOLUNTEER rows are `volunteer`; the two hourly ones keep their pay, with a stipend [CONFIRM]. 116 classes carry the caveat.
14. **Fixed: confirm format.** Santa Paula confirm lines are wrapped, and `runner.ts` now wraps any bare line from any parser, so all 77 lines use the [CONFIRM: ...] form.
15. **Fixed in part: `normalize.ts`.**
    - Pub, Cust, Fac, Wrk and Disp are expanded.
    - Tech before Sr, Lead, Trainee or PDP is the noun ("senior engineering technician").
    - No class key changed.
    - Declined: rewriting 405 "Police Senior" to "senior police officer" would invent the word "officer". It gets a [CONFIRM] instead, and series.ts already ranks it as Senior Officer.
16. **Fixed:** County Account Executive I to III is dropped and listed in the new `review.edges_to_review`.
17. **Fixed:** Resource Mgmt Agy Tech I to III loses 0.2 confidence (now 0.5) and goes to review.
18. **Fixed:** an edge whose upper class starts below the lower class's minimum loses 0.1 and goes to review. There are 3 County cases.
19. **Fixed:** a Supervisor to Manager edge that skips a "<base> Superintendent" title loses 0.1 and goes to review (Moorpark).
20. **Fixed in part:** added Sheriff's Captain to Commander (the County's bare "Commander", Sheriff units only) and Fire Battalion Chief to Fire Division Chief. Declined: Santa Paula Maintenance Wrk II to Street Maint Leadworker, which comes from the official qualification text and waits for Phase C.
21. **Fixed: career types.** GIS titles are excluded from software-developer, and every rule now excludes supervisors as well as managers. County links went from 53 to 50.

### Pending

- **Manual downloads:** Luke saves the City of Ventura, Oxnard, Camarillo and Thousand Oaks schedules into `data/public/inbox/<slug>/` (links in `data/public/inbox/README.md`). Each then needs a parser written against the real file; none exists yet.
- **Records requests:** the drafts in `docs/public-careers/requests.md` are ready, updated with the Phase A asks. Luke said he will send them himself; nothing has been sent. Simi Valley has no data until its files arrive.
- **Moorpark hourly plan:** hand-transcribe it into the inbox CSV, or wait for HR's text or Excel copy.
- **Port Hueneme:** Luke to approve View/10401 for auto-fetch, after a robots.txt check, to get the current management rates.

### Deviations

- Contract change: `GovClass.caveats` (sorted, unique enum), plus `per_diem` and `volunteer` in `EMPLOYMENT_TYPES`. Nothing outside `ingest/` imports the contract.
- `series.json` `review` gained `edges_to_review`.
- Santa Paula now uses the proposed FY 26/27 schedule as `pay`, per README rule 1 and the finding. Reverse it if Luke prefers.
- Parser versions: County, Port Hueneme, Moorpark, Fillmore and Ojai are 1.1.0; Santa Paula is 2.0.0.
- No new dependency. `csv-parse` was already in package.json.

### Open [CONFIRM] items (new or changed in this pass)

- [CONFIRM: single_incumbent classes (County elected offices, County Executive Officer, County Counsel; City Managers of Moorpark, Santa Paula, Fillmore, Ojai; Ojai Mayor & Council, City Clerk, Treasurer): keep, exclude, or show without the amount? (README rule 6)]
- [CONFIRM: County 01820, 01845, 01509 are Superior Court (state) positions: keep them in the County catalog?]
- [CONFIRM: Santa Paula FY 26/27 adoption (resolution, date). It is the pay now, labeled proposed.]
- [CONFIRM: below-minimum-wage rows: Santa Paula 801, 803, 804, 811, 818, 819, 821, 822 ($16.50); Port Hueneme Intern (Temporary) ($16.64). What is paid now?]
- [CONFIRM: the California minimum wage table in ingest/gov/caveats.ts ($16.00 / $16.50 / $16.90 for 2024 to 2026) was entered from the DIR FAQ, not re-read on this run; add 2027 when announced.]
- [CONFIRM: County "PDP" = per diem pool; "Extra Help" = temporary.]
- [CONFIRM: Port Hueneme PHPOA sworn hours_per_year 2,184 is derived from printed annual / hourly, not printed.]
- [CONFIRM: Port Hueneme: approve View/10401 for the current management rates?]
- [CONFIRM: Port Hueneme "Intern (Temporary)" is printed in Part Time Unrep; typed temporary from its title.]
- [CONFIRM: Moorpark: does Non-Competitive mean at-will? Is "Senior Account Technician I" the same class as "Senior Account Technician"? Hand-enter the hourly plan or wait for HR?]
- [CONFIRM: Santa Paula 405 "Police Senior": is it Senior Police Officer?]
- [CONFIRM: Fillmore paid fire volunteer hourly rates (CERT Program Instructor $45.75, Safety Movie Officer $60.00): stipends?]
- [CONFIRM: Ojai HOURLY RATED POSITIONS: part-time?]
- [CONFIRM: series: review `edges_to_review` first (County Resource Mgmt Agy Tech I to III, Attorney III to Senior Attorney, Senior Deputy Sheriff to Sheriff's Sergeant, Plan Check Engineer III to Senior Plan Check Engineer; Moorpark Public Works Supervisor to Manager).]
- [CONFIRM: requests.md: Gov. Code 7922.535 response periods were cited from memory; check before relying on a deadline.]
- Every earlier item in `docs/public-careers/ingest.md` "Open items" still stands, except the two Moorpark range questions, which the source now settles.

## Phase 2: Data

Status on 2026-10-28: done locally. Migrations, RLS, seed, sweep importer and data access are built; the data passed two provenance audits and every MUST finding is fixed. Verified by the orchestrator: `npm run check` (900 tests, build) and Playwright (10 of 10) pass. Not yet run against a real Supabase project (none exists).

### What was built

**Database (`supabase/`).**

| File | Contents |
| --- | --- |
| `migrations/20261027000100_extensions_enums.sql` | `extensions` schema, `pg_trgm`, 17 enums (the 16 in SPEC 7 plus `employer_event_kind`) |
| `migrations/20261027000200_tables.sql` | All 20 tables with constraints, indexes (GIN trigram on employer, industry and career type names; GIN on `search_vector`, `region`, `cities`) and an `updated_at` trigger on each |
| `migrations/20261027000300_functions.sql` | City to region mapping (mirrors `lib/geo.ts`), `employers_derive` trigger (region, search columns), max-10 career types trigger, `grace_until` trigger, `news_posts_guard`, policy helpers, RPCs `search_employers`, `get_quiz_session`, and service-role-only `rollup_employer_stats` and `rate_limit_hit` |
| `migrations/20261027000400_rls.sql` | `employers_public` view (`security_invoker`), RLS on every table, column grants, policies, function EXECUTE grants |
| `migrations/20261027000500_storage.sql` | Public `employer-logos` bucket (PNG/SVG, 1 MB) and owner-only storage policies, skipped when there is no storage schema |
| `tests/` | PGlite harness (`bootstrap.sql` stubs Supabase roles, `auth` and `storage`; `db.ts`; `fixtures.ts`) and six test files |

**Data access (`lib/data/`).** Pages never query Supabase directly. Each module uses the cookieless anon client when Supabase is configured and the seed files in `data/` otherwise.

- Queries: `industries.ts`, `careers.ts`, `institutions.ts`, `employers.ts` (`searchEmployers`, `getEmployer`, `getEmployersForCareerTypes`, `getActiveFeaturedPlacements`), `news.ts`, `counts.ts`. Types in `types.ts`; generated-style `database.types.ts`.
- Seed loading: `seed-schema.ts` (zod rules for every data file), `seed-load.ts` (reads and validates `data/`, collects every `[CONFIRM]`), `sweep.ts` (slugs, email domains, cities, publish rule), `seed-model.ts`, `seed-store.ts`, `seed-queries.ts`.

**Scripts.** `scripts/seed.ts` (`--dry-run`, `--confirms`, `--allow-errors`), `scripts/import-sweep.ts` (`--dry-run`, `--allow-errors`), and `scripts/lib/` (pure `buildSeedPlan`, `runSeed`, `runSweepImport`, Supabase and SQL executors, reports). Dry runs need no env vars and no network. `next.config.ts` traces `data/**` into every server function so seed mode works on Vercel.

**Data (`data/`).**

- `industries.json` (13), `institutions.json` (14), `career-types.plan.json` and 20 files in `career-types/` with 84 pathway steps. Every file's `new_institutions` is empty: all 14 institutions live in `institutions.json`, and a seed test now fails if a `new_institutions` entry comes back.
- `sources/edd-oews.json`, `sources/edd-projections.json`, `sources/onet.json` (dataset extracts with provenance) and `sources/README.md` (each dataset's publisher, release, as-of date and URL; how entry pay, annual openings, `in_demand`, `paid_training` and `education_level` are computed; the O\*NET CC BY 4.0 attribution sentence; what `accessed` means; how to refresh).
- `employers-sweep.csv` (the 20-row sample until Track B delivers), `employer-career-types.csv` (55 links, each with evidence), `members.json`, `featured.json`, `member-profiles.json` (Curri).

**Commands.** All results are from 2026-10-28, after the round 2 audit fixes.

| Command | What it does | Result |
| --- | --- | --- |
| `npx vitest run lib scripts supabase` | Seed tests, source rules, data access, seed and import idempotency, migrations, RLS, search, triggers | Pass: 21 files, 422 tests |
| `npm run db:test` | The six PGlite database test files | Pass: 6 files, 98 tests |
| `npx tsc --noEmit` | Type check | Pass, no output |
| `npx eslint lib scripts supabase next.config.ts --max-warnings=0` | Lint | Pass, no output |
| `npm run lint:colors` | No raw colors | Pass ("no-raw-colors: clean") |
| `npm run seed -- --dry-run` | Validates `data/` and prints the plan, offline (no env vars needed) | 0 errors, 0 warnings; 13 industries, 14 institutions, 20 career types, 84 steps, 20 employers, 45 links, 1 member profile, 1 membership, 1 featured placement; 113 `[CONFIRM]` items |
| `npm run seed -- --dry-run --confirms` | Also prints every `[CONFIRM]` in `data/` as Markdown | 113 items (109 distinct; 4 appear in two files) |
| `npm run import:sweep -- --dry-run` | Validates the sweep only | 20 valid, 20 published, 0 unpublished, 0 rejected; 45 links |
| `npm run seed` | Seeds Supabase with the service role (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`) | Not run: no Supabase project yet |

### Data sources and releases

| Dataset | Publisher | Release | As-of date | Used for |
| --- | --- | --- | --- | --- |
| OEWS, Oxnard-Thousand Oaks-Ventura MSA | California EDD, Labor Market Information Division | 2026 1st Quarter wages (May 2025 employment), published June 2026 | 2026-03-31 | Median and entry (25th percentile) pay |
| Long-Term Occupational Employment Projections, Ventura County | California EDD, Labor Market Information Division | 2023-2033, published April 2026 | 2023-01-01 | Annual openings, in-demand flag, typical education and on-the-job training |
| O\*NET 31.0 Database | National Center for O\*NET Development, U.S. Department of Labor | August 2026 release | 2026-08-01 | RIASEC interest scores, tasks and work context (summarized in our words) |

All three were downloaded on 2026-10-27. The round 2 audit (2026-10-28) found the live files byte-identical to the cached ones and re-derived every extract row from the raw files with no differences. `data/sources/README.md` gives the URLs, the field rules and the O\*NET CC BY 4.0 attribution text for modified data, which career type pages and `/about/data` must show. Pathway steps cite college catalogs and fee pages (VCCCD 2026-2027, CSU Channel Islands, California Lutheran University), VCOE, adult schools, the California DMV, FMCSA and state boards. Employers cite city and county ACFR principal employer tables (FY2024-25), the EDD employer database, SEC 10-Ks and the employers' own sites and job boards.

### Career types seeded

All 20 are published: each has riasec, a summary under 160 characters and 3 or more steps. Pay is the OEWS median and 25th percentile for the first SOC code; openings are a yearly average for 2023-2033.

| Career type | Industry | O\*NET codes | Published | Steps | Education | Pay (median / entry) | Openings a year | In demand | Paid training | Linked employers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| account-manager | sales-marketing | 41-4012.00, 11-2022.00 | yes | 4 | high_school | $78,004 / $58,962 | 293 | no | yes | 0 |
| accountant | finance-business | 13-2011.00 | yes | 5 | bachelor | $91,856 / $74,794 | 207 | no | no | 7 |
| biotech-lab-technician | life-sciences | 19-4021.00 | yes | 4 | bachelor | $59,870 / $48,038 | 13 | no | no | 1 |
| cnc-machinist | manufacturing | 51-4041.00, 51-9161.00 | yes | 4 | high_school | $57,820 / $48,543 | 62 | no | yes | 1 |
| customer-support-specialist | sales-marketing | 43-4051.00 | yes | 4 | high_school | $50,354 / $44,969 | 375 | no | no | 4 |
| data-analyst | technology | 15-2051.00, 15-2051.01 | yes | 4 | bachelor | $129,897 / $97,269 | 44 | no | no | 3 |
| delivery-driver | transportation-logistics | 53-3033.00, 43-5021.00 | yes | 4 | high_school | $45,597 / $40,784 | 306 | yes | no | 0 |
| digital-marketing-specialist | sales-marketing | 13-1161.00 | yes | 5 | bachelor | $81,444 / $63,457 | 147 | yes | no | 1 |
| dispatcher | transportation-logistics | 43-5032.00 | yes | 4 | high_school | $51,685 / $46,003 | 45 | no | yes | 1 |
| electrician | construction-trades | 47-2111.00 | yes | 4 | high_school | $66,597 / $60,259 | 151 | yes | yes | 5 |
| elementary-teacher | education | 25-2021.00 | yes | 5 | bachelor | $102,203 / $68,094 | 173 | no | no | 3 |
| logistics-coordinator | transportation-logistics | 13-1081.00 | yes | 3 | bachelor | $110,158 / $79,431 | 108 | yes | no | 1 |
| medical-assistant | healthcare | 31-9092.00 | yes | 4 | certificate | $51,964 / $48,724 | 290 | yes | no | 3 |
| product-designer | technology | 15-1255.00 | yes | 4 | bachelor | null (EDD does not publish 15-1255 for the MSA) | 19 | no | no | 0 |
| recruiter | finance-business | 13-1071.00 | yes | 5 | bachelor | $81,912 / $65,765 | 154 | no | no | 2 |
| registered-nurse | healthcare | 29-1141.00 | yes | 5 | bachelor | $134,832 / $109,831 | 306 | no | no | 4 |
| sales-representative | sales-marketing | 41-4012.00 | yes | 4 | high_school | $78,004 / $58,962 | 293 | no | yes | 0 |
| software-developer | technology | 15-1252.00 | yes | 4 | bachelor | $163,893 / $130,730 | 162 | yes | no | 5 |
| truck-driver-cdl | transportation-logistics | 53-3032.00 | yes | 4 | certificate | $60,414 / $48,203 | 393 | no | no | 0 |
| warehouse-operations | transportation-logistics | 53-7065.00, 53-7062.00, 53-7051.00 | yes | 4 | high_school | $38,168 / $36,563 | 874 | yes | no | 4 |

### The 20 sample employers

All 20 rows import as `status = basic`, `published = true`. Curri is then seeded as a member (`members.json`) with its founding partner featured placement (`featured.json`).

| Employer | Industry | Sector | Size | County cities | Links | Row source |
| --- | --- | --- | --- | --- | --- | --- |
| Curri (`curri`) | transportation-logistics | private | blank | Ventura | 4 | Curri careers page |
| Haas Automation (`haas-automation`) | manufacturing | private | 1000+ | Oxnard | 4 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Amgen (`amgen`) | life-sciences | private | 1000+ | Thousand Oaks | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| County of Ventura (`county-of-ventura`) | government-public-safety | public | 1000+ | Ventura, Simi Valley, Santa Paula | 7 | County of Ventura ACFR FY2024-25, Principal Employers |
| City of Oxnard (`city-of-oxnard`) | government-public-safety | public | 1000+ | Oxnard | 1 | City of Oxnard ACFR FY2024-25, Principal Employers |
| City of Camarillo (`city-of-camarillo`) | government-public-safety | public | 50-249 | Camarillo | 3 | EDD employer database (Data Axle), Ventura County |
| City of Thousand Oaks (`city-of-thousand-oaks`) | government-public-safety | public | blank | Thousand Oaks | 1 | City of Thousand Oaks website |
| Community Memorial Healthcare (`community-memorial-healthcare`) | healthcare | nonprofit | 1000+ | Ventura, Ojai, Oxnard, Camarillo, Santa Paula, Fillmore | 4 | County of Ventura ACFR FY2024-25, Principal Employers |
| Dignity Health St. John's Regional Medical Center (`dignity-health-st-johns`) | healthcare | nonprofit | 1000+ | Oxnard, Camarillo | 1 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Adventist Health Simi Valley (`adventist-health-simi-valley`) | healthcare | nonprofit | 250-999 | Simi Valley | 2 | EDD Major Employers, Ventura County |
| Oxnard School District (`oxnard-school-district`) | education | public | 1000+ | Oxnard | 2 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Conejo Valley Unified School District (`conejo-valley-unified-school-district`) | education | public | 1000+ | Thousand Oaks | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| Simi Valley Unified School District (`simi-valley-unified-school-district`) | education | public | 1000+ | Simi Valley | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| Moorpark College (`moorpark-college`) | education | public | 250-999 | Moorpark | 6 | EDD Major Employers, Ventura County |
| Limoneira (`limoneira`) | agriculture | private | 50-249 | Santa Paula | 1 | Limoneira Form 10-K, fiscal year 2025 |
| Mission Produce (`mission-produce`) | agriculture | private | 1000+ | Oxnard | 1 | Mission Produce Form 10-K, fiscal year 2025 |
| Port of Hueneme (`port-of-hueneme`) | transportation-logistics | public | 1-49 | Port Hueneme | 0 | EDD employer database (Data Axle), Ventura County |
| Gold Coast Transit District (`gold-coast-transit-district`) | transportation-logistics | public | 50-249 | Oxnard | 1 | Gold Coast Transit District ACFR FY2023-24 |
| The Trade Desk (`the-trade-desk`) | technology | private | blank | Ventura | 3 | The Trade Desk office locations page |
| Harbor Freight Tools (`harbor-freight-tools`) | hospitality-retail | private | 1000+ | Camarillo (HQ Calabasas) | 1 | EDD Major Employers, Ventura County |

Each link in `employer-career-types.csv` names, in `evidence`, the posting or job class seen at its `source_url` and the date. "haas" and "oxnard" both find Haas Automation in seed mode and in the PGlite search tests.

### How the tests prove the acceptance criteria

- **Migrations apply on a fresh project.** `supabase/tests/migrations.test.ts` applies all five files, named the way the Supabase CLI expects, to two fresh PGlite databases and checks that their schemas match. It also applies them with no storage schema, checks the exact table list, RLS and an `updated_at` trigger on every table, `search_path` on SECURITY DEFINER functions, and that anon and authenticated have no TRUNCATE, REFERENCES or TRIGGER. `rls.test.ts` (47 tests) proves what anon, employer users and the service role can read and write, including the `employers_public` view hiding outreach fields and `email_domain`. Caveat: this is PGlite with a Supabase bootstrap, not a real Supabase project.
- **Seed and import are idempotent.** `scripts/seed.test.ts` seeds the real `data/` into freshly migrated PGlite as the service role, then seeds again, and the second run writes nothing. It also shows that a changed summary is updated, extra steps are deleted, and member edits, webhook-owned memberships and an admin pause survive a re-run. `scripts/import-sweep.test.ts` imports twice with identical results, never downgrades a member, lapsed or hidden employer, keeps admin outreach edits, re-imports an employer with 10 links without tripping the max-10 trigger, and reports unpublished and rejected rows.
- **Seed tests pass.** `lib/data/seed-data.test.ts` runs on the real files:
  - Every published career type has riasec (six keys, 0 to 7), a summary under 160 characters and 3 or more steps.
  - Every number has a source and an as-of date. Slug references resolve, slugs are unique, no employer has more than 10 career types, every link has a `source_url` and evidence, and the CSV headers match `data/README.md`.
  - New in this round: step titles start with a capital letter and never with "Or", "And" or "Then"; step bodies have one or two sentences; every `new_institutions` array is empty; summaries and descriptions name no sweep employer.

  `lib/data/sources.test.ts` re-derives every pay, openings, in-demand, education, paid training and riasec value from the extracts, using the rules in `data/sources/README.md`. New in this round, it also checks that `pay_source` and `openings_source` follow the README pattern and name the first SOC code and its EDD title. `lib/data/seed-schema.test.ts` proves each rule rejects bad fictional input.
- **Every [CONFIRM] listed.** The loader collects every `[CONFIRM: ...]` in `data/`: JSON files, CSV cells, the optional CSV `confirm` columns and `data/sources/`. The seed test checks that every file with an item is collected, and `npm run seed -- --dry-run --confirms` prints them. All 113 are below, with the items carried in code.

### Deviations from SPEC section 7, and why

- **Career type cap (SPEC 7 vs 9.3).** SPEC 7 caps an employer at 10 career types; SPEC 9.3 gives Curri 14. The database trigger now binds only employer users (role `authenticated`, the dashboard). Admin writes (service role, seed) may exceed it, and the seed validator and importer exempt employers in `featured.json`. Curri carries all 14 SPEC 9.3 types; the 10 not seen in Curri postings on 2026-10-27 each carry `[CONFIRM: with Curri, SPEC 9.3]`.

1. **Extra columns.**
   - `source_url` on `pathway_steps`, `institutions` and `employer_career_types`, because the data contract carries them.
   - `featured_clicks` and `post_clicks` on `employer_stats_daily`, because the featured click-through rate in SPEC 9.2 needs clicks.
   - `employers.search_text` and `search_vector`, kept current by triggers, so `search_employers` uses one index each instead of joining four tables.
2. **Extra constraints.**
   - A published career type needs riasec and a summary.
   - riasec must have exactly the keys r, i, a, s, e, c, each 0 to 7.
   - Pay needs a source and an as-of date, and so do openings. Pay must be positive.
   - Slugs are lowercase kebab.
   - At most one news post per employer per `period_key`, and a published post needs `published_at`.
3. **Grace rule.** A membership shows posts when active or trialing, or when `status <> 'lapsed'` and `now() <= grace_until`. A membership the webhook has marked lapsed should not keep showing posts.
4. **Stricter than SPEC.**
   - Public news also requires the employer to be published and not hidden.
   - Employers cannot delete a post that moderation hid.
   - The `employers_public` view also filters to published, not-hidden rows.
   - Employer users can read their own team's `employer_users` rows, which the dashboard needs.
5. **No `published` column on `industries` or `institutions`.** SPEC 7 lists none, so all their rows are public.
6. **`claimed_at` stays public.** The view drops only `claim_pending` and `claim_requested_email`. The members-only `description` is not masked in the database; the app shows it by status.
7. **Natural keys.** `stripe_events` (Stripe event id) and `rate_limits` (`key` plus `window_start`) use natural keys instead of a uuid; they keep `created_at`, `updated_at` and the trigger. `quiz_sessions.school_code` is not a foreign key, so a mistyped code cannot make a session insert fail.
8. **Migration order.** Functions come before RLS because the policies call helper functions.
9. **Data contract additions.** Both employer CSVs may carry optional provenance columns that are never imported. `employers-sweep.csv` takes `summary_sources` and `confirm`, and `employer-career-types.csv` takes `evidence` and `confirm`. The audits needed a place for evidence and open questions, and the public `note` column is the wrong place. Track B can leave them out. A pathway step with no program behind it may have `url: null` (dispatcher step 4).
10. **Curri has 4 career types, not the 14 in SPEC 9.3.** Only 4 had a Ventura County posting on 2026-10-27, and SPEC 7 caps an employer at 10. The other 10 wait for Curri's answer (see `[CONFIRM]` below). The max-10 trigger is unchanged.

### Importer report: sweep rows not published

`npm run import:sweep -- --dry-run` on 2026-10-28: 20 valid rows, 20 published, 0 unpublished, 0 rejected, 45 career type links. The unpublished-rows report reads "None: every imported row has a name, a website and a city." No sweep rows need a PROGRESS note under SPEC 11.

### Fixes from the Phase 2 data audits

**Round 1 (2026-10-27), all MUSTs fixed.** Curri cut from 14 unevidenced links to 4 evidenced ones; County and City of Oxnard public safety dispatcher links removed (SOC 43-5031); Adventist bed count and Community Memorial's name corrected; the expired Sergio School of Trucking catalog no longer cited; employer CSVs given `evidence` and `confirm` columns; Amgen sales links removed (SOC 41-4011); redirects updated; "by our math" added to unit-fee totals.

**Round 2 (2026-10-28).** The audit confirmed every number against the raw and live files. Its findings, and what was done. Facts were re-checked live on 2026-10-28 with curl, WebFetch (sec.gov and mycmh.org block scripts) and a browser for the JavaScript-only Haas Paycom board and the CommonSpirit search.

1. **MUST, PROGRESS draft incomplete: fixed.** This section replaces the draft: no placeholder, counts current (84 steps), and all 113 data `[CONFIRM]` items plus the code items are listed below.
2. **MUST, stale employer generator: fixed.** `.cache/employers/build-employers.mjs` now only prints that it is retired and exits 1. The old generator is kept as `build-employers.retired.txt` with a header saying its facts are out of date. `data/sources/README.md` says the employer files are edited directly. The old employers report's "59 links, Curri 14" figures are void; the current figures are in the tables above.
3. **MUST, Mission Produce summary: fixed.** Now "Avocado company headquartered in Oxnard. It farms in Peru and Guatemala, packs fruit in California, Mexico and Peru, and also grows blueberries." This was checked against the FY2025 10-K through WebFetch: it farms in Peru and Guatemala, has packing facilities in Mexico, Peru and California, and has a blueberry farming segment in Peru.
4. **MUST, medical assistant "in Camarillo": fixed, by sourcing the claim, not dropping it.** The audit said the VCOE Career Training: Adults page gives no location. The page fetched on 2026-10-28 has a "Campus Location" block: 465 Horizon Circle, Camarillo, near the Camarillo Airport. The body now says the class runs "at its Camarillo campus". The source label quotes the location and the class times (Mondays and Wednesdays 10 am to 2 pm, Fridays online), and `accessed` is 2026-10-28.
5. **SHOULD, St. John's RN link: fixed.** It now cites RN III ICU at St Johns Regional Medical Center in Oxnard (requisition 2026-498288) and lists four other Oxnard RN postings seen the same day.
   - Found while checking: the hospital's location page says 365 beds, but its job postings say 265.
   - The bed count is now out of the summary, and a new `[CONFIRM]` asks which is right.
6. **SHOULD, school districts and elementary teacher: kept, with a `[CONFIRM]` on each.**
   - EdJoin still returned 502 on 2026-10-28, in curl and in a browser.
   - Oxnard SD and Simi Valley USD now cite their own certificated hiring pages, which link to EdJoin.
   - Conejo's AppliTrack list had four certificated postings that day, none for an elementary classroom.
   - I kept the links because all three districts run elementary schools, and dropping them would leave elementary teacher with no employer. Each row now asks Luke whether to link a district only while an opening is posted.
7. **SHOULD, Haas evidence IDs: re-checked, with the audit's premise not borne out.** The board's keyword search on 2026-10-28 found every cited ID in Oxnard:
   - CNC Operator 3 (46165).
   - CNC Operator 2 (49602, 49634, 50694), each also listed for Henderson, NV.
   - Software Eng 2 (52010).
   - Inventory Assoc 1 Service Parts / E-comm (52030).
   - Cost Accountant (51345).

   The audit had read only the first 20 of 63 postings. The evidence now adds Operator 1 (52043) and Software Test Eng 2 (51757) and says "re-checked 2026-10-28".
8. **SHOULD, Community Memorial: fixed.**
   - The summary now follows the About page: "Nonprofit health system serving Ventura County. It runs hospitals in Ventura and Ojai and health centers for primary and specialty care."
   - `summary_sources` now lists the About page and the job search.
   - Posting 12238 was not gone: on 2026-10-28 it returned Medical Assistant, Ventura, Centers for Family Health Main Street. It was dropped from `summary_sources` anyway, as a posting that will expire.
   - All four CMH link postings (12263, 12238, 11939, 12031) were open and in Ventura, and the evidence says so.
   - The six county cities were all present in that day's postings.
9. **SHOULD, Curri source labels: fixed.**
   - The About and careers labels no longer claim "Ventura headquarters".
   - A new source, the Software Engineer posting, carries "Our headquarters are in Ventura, CA" and the fleet sentence.
   - The sweep row's `summary_sources` now lists that posting.
10. **SHOULD, reading level: partly fixed.**
    - Every career type description is now at grade 10 or below (the audit's FK script), and no description sentence runs 26 words or more. Fifteen sentences were split.
    - Curri's profile description was split the same way.
    - The two electrician bodies were simplified.
    - Declined: the remaining step bodies over grade 12. The two-sentence limit (finding 11) and program names such as "Business Administration 2.0 AS-T" keep them long.
    - Declined: the short government sweep summaries. FK is unreliable on two short sentences full of department names, and rewording them would mean new facts without a source.
11. **SHOULD, step bodies over two sentences: fixed.** All eight are now two sentences, and a seed test enforces the limit.
12. **SHOULD, titles starting with "Or": fixed.** The five titles now start with "Compare", matching the existing Cal Lutheran steps, and a seed test enforces it.
13. **SHOULD, $830: fixed.** All six `cost_text` values now list the three fees and add "($830 a year by our math)". The labels say the same, and the fees were re-checked on Cal Lutheran's page.
14. **SHOULD, facts not on the cited page: fixed.** New `sources` entries were added, each page re-read on 2026-10-28:
    - accountant step 3 and elementary-teacher step 2: the AS-T and AA-T catalog pages ("within 60 units once a student transfers").
    - biotech step 1: the Moorpark fee page ($46.00 per unit).
    - cnc-machinist step 3: the Ventura College fee and financial aid pages.
15. **SHOULD, source string formats: fixed.** Every `pay_source` now reads "<release>, SOC <code> <EDD title>[ (notes)]; entry pay is the 25th percentile", and every `openings_source` reads "<release>, SOC <code> <EDD title>[ (notes)]". `sources.test.ts` checks both patterns against the extracts' titles.
16. **SHOULD, `rules.multi_soc` text: fixed.** It now says the first code decides openings, `in_demand`, `education_level`, `paid_training` and pay, and that riasec averages all the codes.
17. **SHOULD, "may not": fixed.** The elementary teacher `pay_source` now says EDD publishes no hourly wage "because these workers may not work full-time all year-round".
18. **SHOULD, employer names in career copy: fixed.**
    - The dispatcher description no longer has the Gold Coast Transit sentence, and warehouse operations no longer names Harbor Freight Tools and Haas.
    - Their description-only source entries were removed.
    - The dispatcher `[CONFIRM]` about the mention moved to the GCTD link row. Re-checked on 2026-10-28, the class spec still says only MV staff in the On Demand Services transition will be considered.
    - A seed test now fails if a summary or description names a sweep employer.
19. **SHOULD, VCOE Career Education Center city: declined, no change needed.** The institution's `source_url` is the Career Training: Adults page, which on 2026-10-28 gives the campus location as 465 Horizon Circle, Camarillo.
20. **SHOULD, `accessed` dates: fixed by a written convention, not a bulk rewrite.**
    - `data/sources/README.md` now defines `accessed` as the day the entry's fact was last read by the session that wrote or updated it. An audit that only re-reads a page does not edit the files.
    - Entries re-checked and changed in this round carry 2026-10-28. That covers the Cal Lutheran fees, the VCOE adult page, the Sergio pages, the new fee and transfer-degree entries, Curri's About and careers pages and its new Software Engineer posting entry.
    - The truck-driver-cdl label no longer says "Rechecked 2026-10-28" next to an older date. Its Sergio entries were re-read and now carry 2026-10-28, as do the "(checked October 28, 2026)" notes in its and delivery-driver's `duration_text` and `cost_text`.
    - The Sergio home page also says the CDL program can take "as little as four weeks", which is now noted next to "3-5 weeks".
21. **SHOULD, links that did not return 200: partly fixed.**
    - Dispatcher step 4 no longer links the EDD projections page as if it were a program. `url` is null, and `source_url` is the BLS page that defines moderate-term on-the-job training.
    - Noted, unchanged: the bot-blocked pages (bls.gov, dol.gov, sec.gov, haascnc.com, oxnard.gov, mycmh.org home) and the JavaScript-only boards. EdJoin is covered in item 6.

### Next and known gaps

- Apply the migrations to the real Supabase project once it exists (`supabase db push`), then run `npm run seed` and re-run the RLS checks against it.
- Find evidenced Ventura County employers for the five career types with no links: truck-driver-cdl, delivery-driver, product-designer, sales-representative and account-manager. Get Curri's answer on its career types.
- `getActiveFeaturedPlacements()` uses the service role because anon cannot read `featured_placements` (see `[CONFIRM]`).
- The extract build scripts and raw downloads live in `.cache/sources/` (gitignored). `data/sources/README.md` describes how to rebuild without them. Moving the scripts into the repo would mean rewriting them as TypeScript, because `eslint .` would reject the CommonJS build script.
- Three institutions are not used by any step yet: moorpark-adult-school, oxnard-adult-school and charter-college-oxnard.
- Re-check EdJoin (Oxnard SD, Simi Valley USD) once it is back up.
- Notes for later phases, from the schema work:
  - The seed has to look up Curri's membership and featured row by `employer_id`, because they have no Stripe id or unique key.
  - Employer updates must not `select *` on `employers`; use `employers_public` or list the columns.
  - Compute `period_key` in a Server Action, never from the client.
  - Sanitize or rasterize SVG logos before upload.

### [CONFIRM] items

113 items in `data/` (109 distinct, printed by `npm run seed -- --dry-run --confirms`) plus the items carried in code. They are grouped by topic, and each item names the file or files that carry it.

#### Curri: career types, membership and featured placement (5)

- `employer-career-types.csv`: [CONFIRM: Curri's route performance associate is the closest Ventura posting to logistics coordinator (O*NET 13-1081, logisticians). Keep this link?]
- `employers-sweep.csv`: [CONFIRM: Curri. SPEC 9.3 lists 14 career types for Curri, but on 2026-10-27 only 4 had a posting tied to Ventura County (customer support specialist, software developer, recruiter, logistics coordinator), so only those 4 are linked. Which of these does Curri hire for in Ventura County as employees: truck driver (CDL), delivery driver, dispatcher, warehouse operations, sales representative, account manager, data analyst, product designer, digital marketing specialist, accountant? Its drivers sign up as gig drivers and carrier owners, which reads as contract work, and its sales reps are posted in other states. SPEC 7 allows at most 10 career types per employer (a database trigger enforces it), so either pick 10 or decide to raise the cap for admin-set links.]
- `employers-sweep.csv`: [CONFIRM: Curri's size band. No source gives its headcount, so size is blank.]
- `featured.json`: [CONFIRM: Curri featured placement term and whether it is billed (SPEC 9.3, 15 item 2)]
- `members.json`: [CONFIRM: Curri's membership tier, term and whether it is billed (SPEC 15 item 2). Seeded as an active Weekly membership with no Stripe subscription.]

#### Employers in the sweep and their career type links (15)

- `employer-career-types.csv`: [CONFIRM: Oxnard School District had no general elementary classroom opening when checked (EdJoin, 2026-10-27; EdJoin was down on 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Conejo Valley USD had no general elementary classroom opening when checked (2026-10-27 and 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Simi Valley USD had no elementary classroom opening when checked (EdJoin, 2026-10-27; EdJoin was down on 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Limoneira's only accounting posting is a director role. Does Limoneira hire staff accountants in Santa Paula?]
- `employer-career-types.csv`: [CONFIRM: Gold Coast Transit District's Dispatcher/Reservationist (ACCESS rides, which fits O*NET 43-5032) is open only to MV staff going through the On Demand Services transition; other applications are not considered. Keep this link, which rests on the district employing dispatchers, or drop it until the job opens to the public?]
- `employers-sweep.csv`: [CONFIRM: Haas Automation headquarters. Its careers site describes a new Haas headquarters under construction in Henderson, Nevada, and its Oxnard job board posts some roles that move to Henderson after training, while Ventura County Star coverage (via AOL) says Oxnard stays the headquarters. Keep hq_city Oxnard?]
- `employers-sweep.csv`: [CONFIRM: haascnc.com answers scripts with 403, so the company website was not re-checked. The summary uses the Haas job board instead.]
- `employers-sweep.csv`: [CONFIRM: Size band for the City of Camarillo. 50-249 is EDD's figure for the Camarillo City Hall site only, not all city staff. Should size mean all local staff?]
- `employers-sweep.csv`: [CONFIRM: Legal name of Community Memorial. Its website and job posts say Community Memorial Healthcare, the same posts say Community Memorial Health System was formed in 2005, and the County ACFR lists Community Memorial Hospital. Listed as Community Memorial Healthcare; cities are the six county cities in its job posts.]
- `employers-sweep.csv`: [CONFIRM: St. John's website now redirects from dignityhealth.org to commonspirit.org, so the claim email domain is commonspirit.org. Which domain do St. John's staff emails use (dignityhealth.org or commonspirit.org)?]
- `employers-sweep.csv`: [CONFIRM: St. John's bed count. Its CommonSpirit location page says 365 beds, but its job postings (for example RN III ICU, requisition 2026-498288, seen 2026-10-28) say 265. The summary leaves the number out until the hospital confirms it.]
- `employers-sweep.csv`: [CONFIRM: Moorpark College's six career type links rest on Ventura County Community College District job descriptions, which cover all three colleges. Are these roles staffed at Moorpark College, or should the listing be the district (VCCCD) instead?]
- `employers-sweep.csv`: [CONFIRM: Which email domain would Moorpark College staff use to claim the listing: moorparkcollege.edu (derived from the website) or vcccd.edu?]
- `employers-sweep.csv`: [CONFIRM: Size band for Mission Produce. 1000+ counts about 3,800 employees worldwide; its 10-K puts about 500 in the U.S. (Peru 2,100, Mexico 800). If size means U.S. or local staff, it becomes 250-999.]
- `employers-sweep.csv`: [CONFIRM: The Trade Desk's size band. No source gives its Ventura headcount, so size is blank.]

#### Data rules, O*NET code choices and attribution (27)

- `career-types.plan.json`: [CONFIRM: Luke picks the first 20]
- `career-types/account-manager.json`: [CONFIRM: account-manager averages 41-4012.00 and 11-2022.00 (Sales Managers) for riasec. Use only 41-4012.00 for an entry-level account role?]
- `career-types/account-manager.json`: [CONFIRM: Pay, openings, education_level and paid_training all use 41-4012 (first code, multi_soc rule). Sales Managers (11-2022) earn a median $109,527 with a 25th percentile of $76,136 and typically need a bachelor's degree. Is high_school with paid on-the-job training right for account manager?]
- `career-types/account-manager.json`, `sources/edd-projections.json`: [CONFIRM: Luke OK with the first-code rule for multi-SOC career types]
- `career-types/biotech-lab-technician.json`: [CONFIRM: Moorpark's program trains biomanufacturing workers, while O*NET 19-4021 (Biological Technicians) also covers field sampling and animal care. Should this type also map a manufacturing technician code?]
- `career-types/cnc-machinist.json`: [CONFIRM: CNC machinist maps to two SOC codes. Pay, openings, in_demand, education_level and paid_training use Machinists (51-4041) under the first-code rule. The two codes together would show 123 openings a year. OK?]
- `career-types/customer-support-specialist.json`: [CONFIRM: The plan calls this "Customer support specialist"; O*NET and EDD data are for 43-4051 Customer Service Representatives (phone, counter and online service). O*NET 31.0 Job Titles lists "Customer Support Specialist" under both 43-4051.00 and 15-1232.00 Computer User Support Specialists; the second may fit support at a software company like Curri better. Keep 43-4051.00, or should tech support be a separate type?]
- `career-types/data-analyst.json`: [CONFIRM: Pay and openings use SOC 15-2051 Data Scientists, the only EDD code covering this career type. O*NET's 'Data Analyst' title also sits under Business Intelligence Analysts (15-2051.01), which EDD does not report separately. OK to show data scientist pay and openings for 'Data analyst'?]
- `career-types/data-analyst.json`: [CONFIRM: riasec averages 15-2051.00 and 15-2051.01 (see data/sources/onet.json). Use only one?]
- `career-types/delivery-driver.json`: [CONFIRM: delivery-driver averages O*NET 53-3033.00 (Light Truck Drivers) and 43-5021.00 (Couriers and Messengers) for riasec. Curri-style drivers in their own pickup or van may be 53-3033.00 alone.]
- `career-types/delivery-driver.json`: [CONFIRM: Pay, openings, in_demand and education use the first code, 53-3033 Light Truck Drivers, under the multi_soc rule in data/sources/edd-projections.json. Luke OK with the first-code rule?]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: EDD pay and openings for 13-1161 cover market research analysts and marketing specialists together, and the EDD wage tool prints an unexplained asterisk after this title. OK to show them for digital marketing?]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: 13-1161.01 Search Marketing Strategists was considered and not used; keep 13-1161.00 alone?]
- `career-types/logistics-coordinator.json`: [CONFIRM: logistics-coordinator uses 13-1081.00 (Logisticians, job zone 4), so pay ($110,158 median) and the bachelor's education level describe logisticians. Entry-level coordinator jobs may match 43-5011.00 (Cargo and Freight Agents, job zone 1-2) better. Keep 13-1081.00?]
- `career-types/product-designer.json`: [CONFIRM: product-designer uses 15-1255.00 (digital UX/UI). The exact O*NET title 'Product Designer' is under 27-1021.00 (commercial and industrial designers, physical products). Keep 15-1255.00?]
- `career-types/recruiter.json`: [CONFIRM: O*NET has no separate recruiter code; 13-1071 Human Resources Specialists covers recruiters and general HR work, so pay, openings and riasec are for all HR specialists. OK?]
- `career-types/sales-representative.json`: [CONFIRM: sales-representative uses 41-4012.00 (wholesale and manufacturing, the soc_hint). Should it be 41-3091.00 (sales reps of services), closer to how Curri sells delivery services? EDD rows for 41-3091 are not in the extracts yet.]
- `career-types/truck-driver-cdl.json`: [CONFIRM: The O*NET 31.0 interest scores for 53-3032.00 are dated 02/2026 and come from O*NET's machine learning and expert method, not worker surveys. Should the page say so next to the quiz match?]
- `career-types/warehouse-operations.json`: [CONFIRM: Pay, openings and in_demand use the first code, 53-7065 Stockers and Order Fillers, under the multi_soc rule. That makes the type in demand and puts median pay at $38,168, though hand material movers (53-7062) and forklift operators (53-7051) are not in demand and earn more. Keep the first-code rule here?]
- `sources/onet.json`: [CONFIRM: Credit line names 'vccareer.com' as the party that modified O*NET data; is that the right name, or should it be the operating organization?]
- `sources/onet.json`: [CONFIRM: sales-representative uses 41-4012.00 (wholesale and manufacturing, the soc_hint). Should it be 41-3091.00 (sales reps of services), closer to how Curri sells delivery services?]
- `sources/onet.json`: [CONFIRM: logistics-coordinator uses 13-1081.00 (Logisticians, job zone 4). Entry-level coordinator jobs may match 43-5011.00 (Cargo and Freight Agents, job zone 1-2) better. Keep 13-1081.00?]
- `sources/onet.json`: [CONFIRM: product-designer uses 15-1255.00 (Web and Digital Interface Designers, digital UX/UI). If the type should include physical product design, add 27-1021.00.]
- `sources/onet.json`: [CONFIRM: data-analyst averages 15-2051.00 (Data Scientists) and 15-2051.01 (Business Intelligence Analysts). Use only one?]
- `sources/onet.json`: [CONFIRM: account-manager averages 41-4012.00 and 11-2022.00 (Sales Managers). Use only 41-4012.00 for an entry-level account role?]
- `sources/onet.json`: [CONFIRM: delivery-driver averages 53-3033.00 (Light Truck Drivers) and 43-5021.00 (Couriers and Messengers). Curri-style drivers in their own pickup or van may be 53-3033.00 alone.]
- `sources/README.md`: [CONFIRM: the credit line names "vccareer.com" as the party that modified the data; should it name the operating organization instead?]

#### Career types: rule outcomes (in demand, education level, pay and openings shown) (12)

- `career-types/accountant.json`: [CONFIRM: Accountant is not in demand only because growth (+4.33%) is below the all-jobs rate (+5.96%), even with 207 openings a year. Keep the rule as is?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: Ventura County has few of these jobs in EDD's data: about 80 workers in the MSA (employment RSE 19.9%, so rough) and 13 openings a year. OK to publish?]
- `career-types/customer-support-specialist.json`: [CONFIRM: in_demand is false because EDD projects a -9.06% change for 43-4051 in Ventura County even with 375 openings a year. Keep the rule as is?]
- `career-types/data-analyst.json`: [CONFIRM: Not in demand only because Ventura County projects 44 openings a year, under the 50 minimum, even though growth is +27.08%. Keep the 50-openings rule for this type?]
- `career-types/delivery-driver.json`: [CONFIRM: OEWS pay covers wage and salary workers only, not the self-employed. If Curri and similar apps use independent contractor drivers, the page should say the pay shown does not describe them.]
- `career-types/electrician.json`: [CONFIRM: education_level is 'high_school' under the EDD rule, but O*NET's education survey shows 61.7% of electricians say a post-secondary certificate is required. Keep 'high_school'?]
- `career-types/product-designer.json`: [CONFIRM: EDD's 2026 1st Quarter OEWS release does not publish SOC 15-1255 for the Oxnard-Thousand Oaks-Ventura MSA, so pay is null. Use the 2025 1st Quarter values instead (median $106,426, 25th percentile $71,738, as of 2025-03-31, in edd-oews.json prior_release), keep null, or switch codes?]
- `career-types/product-designer.json`: [CONFIRM: Only 19 openings a year and 0% projected growth in Ventura County. OK to publish this type as is?]
- `career-types/recruiter.json`: [CONFIRM: in_demand is false by a small margin: EDD projects +5.81% for 13-1071 vs +5.96% for all jobs (154 openings a year). Keep the strict rule?]
- `career-types/registered-nurse.json`: [CONFIRM: education_level is 'bachelor' from the EDD/BLS typical-entry rule, but data/README.md's example shows 'associate' and the local route to an RN license is an associate degree at Ventura College or Moorpark College. Keep 'bachelor'?]
- `career-types/registered-nurse.json`: [CONFIRM: Registered nurse is not in demand under the rule (+5.32% growth vs +5.96% for all jobs) despite 306 openings a year. Keep the rule as is?]
- `career-types/sales-representative.json`: [CONFIRM: in_demand is false: EDD projects 0% change for 41-4012 in Ventura County (293 openings a year). Keep?]

#### Career types: setting, schedule and training years (12)

- `career-types/account-manager.json`: [CONFIRM: setting is office, judged from 11-2022 work context; 41-4012 alone would read as mixed. Which fits the account managers you have in mind?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: training_years is 4 to 4: a bachelor's degree (EDD's typical entry education) on Moorpark's four-year biomanufacturing plan. Moorpark's 39-unit Biotechnology certificate says it prepares students for entry-level biotech jobs, and CSUCI also posts five- and six-year biology plans. Should the min or max change?]
- `career-types/dispatcher.json`: [CONFIRM: schedule is regular (61.3% regular in O*NET), although the irregular share is flagged low precision and many dispatch desks run long hours. OK?]
- `career-types/electrician.json`: [CONFIRM: schedule 'regular' rests on O*NET Work Schedules values flagged low precision (67% regular, 33% irregular). OK?]
- `career-types/electrician.json`: [CONFIRM: training_years_max of 6 assumes the optional 10-month Conejo Valley Adult Education course before the 5-year apprenticeship. OK, or use 5 for both?]
- `career-types/elementary-teacher.json`: [CONFIRM: schedule is 'regular' per O*NET (98.75% regular), although teachers follow the school year. Keep 'regular', or use 'seasonal'?]
- `career-types/medical-assistant.json`: [CONFIRM: training_years_min of 0.5 uses Simi Institute's fall 2026 session (about 5 months). OK to show half a year?]
- `career-types/product-designer.json`: [CONFIRM: training_years 4 to 4 assumes a full-time bachelor's degree; the CSUCI and Cal Lutheran design pages do not state a length, and the CSUCI catalog (catalog.csuci.edu) blocked automated reading.]
- `career-types/registered-nurse.json`: [CONFIRM: schedule is 'shifts' based on the BLS Occupational Outlook Handbook (hospital nurses work round-the-clock shifts), while O*NET Work Schedules reports 87% 'regular'. OK?]
- `career-types/sales-representative.json`: [CONFIRM: Steps 3 and 4 (AS-T and bachelor's) are optional for this high-school-entry job; training_years_max is 4 to cover them. Use 1 instead?]
- `career-types/truck-driver-cdl.json`: [CONFIRM: schedule is set to shifts because O*NET shows 60.89% of heavy truck drivers on irregular schedules. OK?]
- `career-types/warehouse-operations.json`: [CONFIRM: setting is mixed because one code is mostly indoors (stockers) and two are mostly outdoors every day (hand movers, forklift operators). OK?]

#### Career types: pathway steps, programs, costs and institutions (38)

- `career-types/accountant.json`: [CONFIRM: California CPA licensure rules change on January 1, 2027 (AB 1175: the 150-unit and extra accounting-study requirements drop, 3 ethics units are added for the exam, and the experience rule changes). Step 5 describes the current rules; update it in January 2027.]
- `career-types/accountant.json`: [CONFIRM: Does CSU Channel Islands accept Moorpark's Business Administration 2.0 AS-T for the B.S. in Business, Accounting Emphasis? The 60-units-after-transfer duration in step 3 depends on it.]
- `career-types/accountant.json`: [CONFIRM: The CBA FAQ also lists a $49 hard-copy fingerprint processing fee, and the CPA Exam section fees paid to NASBA were not looked up. Both are left out of cost_text. Add them?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: CSUCI does not list a biotechnology emphasis for the B.S. in Biology on its program pages, and catalog.csuci.edu blocked automated reading. Keep step 4 as a general biology option?]
- `career-types/cnc-machinist.json`: [CONFIRM: Is the VCOE Product Innovation & Design course free to high school students? cost_text is null until confirmed.]
- `career-types/cnc-machinist.json`, `career-types/medical-assistant.json`: [CONFIRM: Simi Institute's pages show two names, 'Simi Institute for Careers & Education' and 'Simi Institute for Careers & Technology' (page titles). Which is current for institutions.json?]
- `career-types/cnc-machinist.json`: [CONFIRM: Simi Institute's NIMS page does not list testing fees or hours. Add them if the school confirms.]
- `career-types/customer-support-specialist.json`: [CONFIRM: The pathway has 4 steps from the VCCCD 2026-2027 catalog and the VACE Business Administration flyer; class schedules for this term were not checked.]
- `career-types/customer-support-specialist.json`: [CONFIRM: VACE lists office jobs (administrative assistant, business support specialist, front office/receptionist) as outcomes of its Business Administration program, not customer service by name. Keep it as a customer support step?]
- `career-types/data-analyst.json`: [CONFIRM: CSUCI's M.S. in Business Analytics overview shows an unlabeled '$21,000', while its Tuition and Fees page says total estimated tuition is under $25,000. Step 4 uses the Tuition and Fees wording. Is $21,000 the actual program tuition?]
- `career-types/data-analyst.json`: [CONFIRM: No associate degree for transfer in data science was found at the VCCCD colleges. Which transfer degree should step 1 point to for CSUCI's Data Science B.S. (for example Moorpark's Mathematics 2.0 AS-T)?]
- `career-types/delivery-driver.json`, `career-types/truck-driver-cdl.json`: [CONFIRM: Sergio School of Trucking's home page advertises Class A training for $1,900 in 3 to 5 weeks, but its newest catalog (for 2025, now expired) listed $4,925 and 6 to 8 weeks. The pathway step quotes the home page. Ask the school for its 2026 catalog and what the $1,900 covers.]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: Ventura College's catalog URL still says social-media-marketing-coa while the program is now titled Digital Marketing; check the link stays stable.]
- `career-types/digital-marketing-specialist.json`, `career-types/recruiter.json`: [CONFIRM: Programs are from the VCCCD 2026-2027 catalog, CSUCI and Cal Lutheran pages; class schedules were not checked.]
- `career-types/dispatcher.json`: [CONFIRM: Step 4 (paid on-the-job training) names no institution and links no program page, because the training happens at the employer (url is null; source_url is the BLS page that defines moderate-term on-the-job training). OK to keep a step like this?]
- `career-types/electrician.json`: [CONFIRM: The apprenticeship wage list ($25.47 an hour in year 1 to $48.10 in year 5, $56.59 for a journeyman) has no date on electricalcareersvc.com (footer says Copyright 2023). Is it current?]
- `career-types/electrician.json`: [CONFIRM: The Ventura County Electrical Apprenticeship says it is revising its selection procedure and has no date for its next application period. Re-check before launch.]
- `career-types/electrician.json`: [CONFIRM: Is Ventura College's Electrician Trainee proficiency award an approved school for DIR electrician trainee registration? Not checked.]
- `career-types/elementary-teacher.json`: [CONFIRM: CSUCI's credential page says candidates must satisfy the Basic Skills requirement, but the CTC leaflet CL-561C (updated Oct 1, 2026) does not list one for the preliminary credential. Which is current? The copy does not mention Basic Skills.]
- `career-types/elementary-teacher.json`: [CONFIRM: The VCOE Teacher Induction Program page lists no cost to the teacher. Is induction free through the hiring district? cost_text is null until confirmed.]
- `career-types/elementary-teacher.json`: [CONFIRM: Steps 4 and 5 have institution null because the CTC and the VCOE Teacher Induction Program are not in institutions.json (and VCOE's only entry is the Career Education Center). Add VCOE as an institution?]
- `career-types/elementary-teacher.json`: [CONFIRM: CSUCI tuition figures are Spring 2027 per-semester totals for California residents before financial aid. OK to show, or show 'see CSUCI tuition page'?]
- `career-types/logistics-coordinator.json`: [CONFIRM: CSU Channel Islands has no supply chain or logistics emphasis; its BS in Business emphases are accounting, entrepreneurship, finance, management and marketing. Recommend one (management?) in step 3?]
- `career-types/logistics-coordinator.json`: [CONFIRM: No LOGI course is on the Business Administration 2.0 AS-T major list; only its 3 to 4 free elective units could take one. Is the 18-unit certificate still worth recommending before transfer, since it adds about a semester?]
- `career-types/logistics-coordinator.json`: [CONFIRM: The CSUCI cost is the Spring 2027 rate; CSU tuition changes by term.]
- `career-types/medical-assistant.json`: [CONFIRM: CCBMA's first-attempt CACMA exam fee is in a fee table we could not read as text (only the $250 retake fee is in the page text). Add the first-attempt fee to step 4?]
- `career-types/medical-assistant.json`: [CONFIRM: Ventura College's certificate page still names the older CCMA-A, CCMA-C and CCMA-AC exams; CCBMA says the CACMA exam replaced them on December 31, 2023. The copy uses CACMA. OK?]
- `career-types/medical-assistant.json`: [CONFIRM: The VCOE flyer lists no fee for the high school ROP Medical Assisting course. Is it free to students? cost_text is null until confirmed.]
- `career-types/product-designer.json`: [CONFIRM: CSUCI has no UX or graphic design degree; step 3 uses its Art B.A. (Studio Art emphasis) as the closest CSU option. Keep it?]
- `career-types/registered-nurse.json`: [CONFIRM: The VCOE CNA flyer lists no fee for high school students. Is the course free to them? Step 1 cost_text says no fee is listed and gives only Ventura College's adult CNA estimate until confirmed.]
- `career-types/registered-nurse.json`: [CONFIRM: Moorpark College's nursing application page does not mention a CNA requirement, while Ventura College requires one. Step 1 says only that Ventura College requires it. OK?]
- `career-types/registered-nurse.json`: [CONFIRM: The CSUCI Extended University fee page ($450 per unit, $13,500 estimate) shows no date. Is it current for 2026-2027?]
- `career-types/sales-representative.json`: [CONFIRM: Programs are from the VCCCD 2026-2027 catalog and CSUCI pages; whether Sales Techniques runs this term was not checked.]
- `career-types/software-developer.json`: [CONFIRM: Does CSU Channel Islands accept the Computer Science AS-T as 'similar' to its B.S. in Computer Science? The 60-units-after-transfer promise in step 3 depends on it, and the CSU ADT search tool needs an interactive lookup.]
- `career-types/software-developer.json`: [CONFIRM: Which Ventura County high schools have Moorpark College partnership dual enrollment classes in computer science? Step 1 points students to their counselor because the partnership class list is not public.]
- `career-types/truck-driver-cdl.json`: [CONFIRM: The FMCSA Training Provider Registry also lists Easy CDL Ventura, Maatson Trucking School, Ventura County Trucking Academy and AGT Trucking School (all in Ventura) for public Class A training. Add any of them to institutions.json?]
- `career-types/warehouse-operations.json`: [CONFIRM: No public forklift class turned up at the VCCCD colleges or the five adult schools in institutions.json, and the workforce board's pages do not name a forklift course, so step 3 points to employer training under Cal/OSHA rules. Is there a local forklift course to add?]
- `career-types/warehouse-operations.json`: [CONFIRM: Step 2 names America's Job Center of California (run with the Workforce Development Board of Ventura County) with institution null, because institutions.json has no type for a public job center. Add a type, or keep it as a step without an institution?]


#### Database and data access (Phase 2 code) (4)

- `supabase/migrations/20261027000500_storage.sql`: [CONFIRM: 1 MB logo upload limit]
- `supabase/migrations/20261027000300_functions.sql` (`rollup_employer_stats`): [CONFIRM: stats days in county local time rather than UTC]
- `supabase/migrations/20261027000200_tables.sql` (one post per period): [CONFIRM: does a hidden post use up the period's post?] Deleting a published post frees its period; Phase 5 decides whether employers may delete published posts.
- `lib/data/employers.ts` (`getActiveFeaturedPlacements`): [CONFIRM: add a narrow anon policy on featured_placements (active rows: employer_id, weight, notes) so this can use the anon client like every other public read (SPEC 5)?]

#### Curri items carried in code (3)

- `supabase/migrations/20261027000200_tables.sql` (`featured_placements.notes`): [CONFIRM: term and whether billed] (same question as `featured.json`; SPEC 15 item 2)
- `lib/site.ts`: [CONFIRM: Curri founding partner wording, logo files and approval]
- `components/layout/Footer.tsx`: [CONFIRM: Curri logo files and approval]

#### Product, legal and launch (carried in code from earlier phases; SPEC section 15)

- `lib/billing/tiers.ts`, `components/ui/PricingTier.tsx`, `app/styleguide/page.tsx`, `.env.example`: [CONFIRM: prices for each tier and the featured add-on (SPEC 15 item 1)]
- `lib/billing/tiers.ts`: [CONFIRM: which tiers can buy it] (the featured add-on)
- `lib/quiz/featured.ts`, `.env.example`: [CONFIRM: attorney review of SPEC 9.5; counsel may prefer no featured card in school sessions at all]
- `lib/analytics.ts`: [CONFIRM: analytics choice, Vercel only or add Plausible (SPEC 15 item 6)]
- `.env.example`: [CONFIRM: provider and notification address] (email)

Not Phase 2: the public careers ingest work (`ingest/gov/`, `docs/public-careers/`) and its records request drafts carry their own `[CONFIRM]` list in `docs/public-careers/ingest.md` and `docs/public-careers/requests.md`. Those are not repeated here, and this phase did not touch `data/public/`.

## Phase 1: Design foundation and components

### What was built

Components in `components/ui/`, one per file, named exports, Server Components unless marked client:

| Component | File | Notes |
| --- | --- | --- |
| Button, `buttonClasses()` | `components/ui/Button.tsx` | primary, accent, secondary, ghost, on-ink; sm, md, lg. With `href` an anchor (`next/link` inside the site), without it a `<button type="button">`. Other components style links and submit controls with `buttonClasses()`. |
| Tag, TagGroup | `components/ui/Tag.tsx` | Static Tags are spans; filter Tags are `<button aria-pressed>` at least 44px wide, in a `TagGroup` (`role="group"`). |
| CareerCard | `components/ui/CareerCard.tsx` | One link card. At most four Tags and one highlight Tag (Top match drops the consumer's highlight Tags). A null stat says `Not published`. |
| QuizOption (client) | `components/ui/QuizOption.tsx` | `role="radio"` tiles in a `role="radiogroup"`, roving tabindex, arrow keys and letter shortcuts. |
| LikertScale (client) | `components/ui/LikertScale.tsx` | Five points as radios, number and arrow keys. |
| SearchInput, Field | `components/ui/SearchInput.tsx`, `components/ui/Field.tsx` | SearchInput is a GET `<form role="search">` named by its label, with an optional `resultsStatus` live region for the Phase 4 count. Field: label, help and error with `aria-describedby` and `aria-invalid`. |
| Pathway, PathwayStep | `components/ui/PathwayStep.tsx` | Rail layout, and a columns layout for the home How it works strip. |
| ResourceRow | `components/ui/ResourceRow.tsx` | |
| Callout | `components/ui/Callout.tsx` | highlight, brand, accent, ink. |
| EmployerCard | `components/ui/EmployerCard.tsx` | featured (`Featured employer`), member, basic. A basic listing requires `claimHref` and links to the claim flow on Join. |
| NewsCard, `formatNewsDate()` | `components/ui/NewsCard.tsx` | Dates in Pacific time, with the year when older than 11 months. |
| PricingTier | `components/ui/PricingTier.tsx` | `price: null` shows `Price coming soon`. |

Layout primitives in `components/layout/`: `Container`, `Band`, `SectionHeader`, `Header`, `NavLinks` (client), `MobileDrawer` (client, focus trap, Escape, scroll lock), `Footer`, `Progress` (`progressbar` with `aria-valuetext` "Question n of total").

- Unit tests sit next to each component (`*.test.tsx`, Testing Library in jsdom).
- `/styleguide` (`app/styleguide/page.tsx`, `parts.tsx` and three client demos) has one section per component. Each section opens with a live copy of the brand preview, then shows the other states, with forced hover and focus specimens marked inert. Layout, type and color sections follow. The page is `noindex` and returns 404 when `VERCEL_ENV` is `production`.
- `e2e/styleguide.spec.ts` checks every section renders and is not indexed, axe (WCAG 2.0 and 2.1 A and AA), and a visible focus ring when tabbing to a Button, a filter Tag, a quiz option and a field input. `e2e/smoke.spec.ts` opens Menu first under 768px, where the header nav moves into MobileDrawer.
- `npm run lint:colors` now also scans `.svg` files. `app/icon.svg` is allowlisted by name: it is `brand/assets/Logos/favicon.svg` copied unchanged.

### How to run the comparison

```
npm run build
npx next start -p 3401        # leave running
npm run visual:compare        # then open .cache/visual/compare.html
```

`scripts/visual/brand-previews.mjs` shoots each `brand/components/<Name>/preview.html` at 1100px, with the site's tokens and `bundle.css` injected. It saves the shots to `.cache/visual/brand/`. It then shoots each `/styleguide` section and its preview frame at 1150px, so the frame is 1100px wide inside, into `.cache/visual/styleguide/`. Finally it writes the pairs side by side to `.cache/visual/compare.html`. `npm run visual:compare -- brand` needs no server. `BASE_URL` points it at another server.

Result on 2026-10-27: every component matches its preview apart from the deviations below. Element boxes were measured in both. NewsCard, PathwayStep, PricingTier, CareerCard and Callout match to the pixel. EmployerCard's name and meta block now matches (74px).

### Deviations from the previews

1. Heading levels: Callout and PathwayStep titles default to h3 (the previews use h4) so they fit under a band's h2. A prop sets the level and the style does not change. ResourceRow keeps h4.
2. QuizOption: the styleguide question uses `type-h2` (32px). The preview sets 28px by hand. Only the demo is affected.
3. SearchInput: the inline Search button is 44px tall (36px in the preview) to meet the 44px target.
4. Filter Tags are at least 44px wide, so the `All` chip is 44px rather than 42px and the chips after it shift 2px.
5. PricingTier: an excluded row shows a minus in `ink-muted` and the hidden words `Not included:`. The preview shows a check in `--line` (1.36:1, fails WCAG 1.4.11).
6. Static Tags may wrap (`max-w-full whitespace-normal`) where bundle.css makes them `nowrap`. The change only shows when a Tag is wider than its column. At 320px, the PathwayStep Tag `Promise program covers tuition` used to break out of the step (WCAG 1.4.10).
7. NewsCard: the excerpt is never clamped, as in the preview, so the employer's words are not cut. The README calls it a "two-line excerpt". The Phase 5 composer must enforce the 160-character limit. The employer name and date are one flex item, so a long name wraps beside the avatar and the date follows it.
8. Inherited line-height: the app's body line-height is 1.55, and the previews have none (`normal`). Elements that set no line-height of their own are 4 to 5px taller, so an EmployerCard is 8px taller than the preview. These are the employer `Hiring for` label, the card foot lines and the NewsCard link line.
9. Tag icons are 16px (14px for small Tags), following the Tag README, bundle.css and the preview. SPEC section 4 says 20px "in buttons/tags". Buttons use 20px, and Tags stay at 16px. Do not change this.
10. Card focus: CareerCard, EmployerCard, QuizOption and Likert points draw the focus ring as a 2px outline 2px out, the same geometry as the two-ring shadow, because bundle.css gives them a box-shadow on focus or when selected.

### Upstream bundle.css issues

Report these to the brand owner. Each one is worked around with utilities in the component; `styles/vcc-components.css` is still an unchanged copy.

- `.vcc-root :focus-visible` sets `border-radius: var(--radius-md)` on every focused element. Pills, large Buttons and cards restate their radius.
- `.vcc-card:focus-visible`, `.vcc-employer:focus-visible`, `.vcc-quiz-option[aria-checked="true"]` and `.vcc-likert__opt[aria-checked="true"]` set `box-shadow`, which replaces the two-ring focus.
- `.vcc-callout svg` resizes every SVG inside a Callout, including Button and Tag icons.
- `.vcc-employer__meta` has no margin reset, so the preview shows the browser's 14px paragraph margins (reproduced with `my-3.5`).
- `.vcc-tag` is `white-space: nowrap`, which breaks reflow at 320px.
- There is no `.vcc-field__help` class. Field help uses `type-body-sm text-ink-muted`.
- `.vcc-tier__list li.off svg` is `--line`, 1.36:1 against the tier.
- `.vcc-btn:disabled` (45%) compounds with a disabled container at 45%. The SearchInput button keeps full opacity inside its dimmed bar.

### [CONFIRM] items

No new items. PricingTier (prices, item 1) and Footer (Curri logo files, item 2) carry the existing items in code comments.

### Not done here

- `app/page.tsx` and the skip link in `app/layout.tsx` (Phase 0 files) still hand-write `vcc-btn` classes. The home page's large Buttons lack the `focus-visible:rounded-lg` restatement. Switch them to `Button` or `buttonClasses()` when the home page is built.

## Phase 0: Scaffold

- Next.js 15.5.28 (App Router, TypeScript strict with `noUncheckedIndexedAccess`), React 19.3, Tailwind CSS 4.3, npm.
- `app/globals.css` holds the SPEC section 4 tokens verbatim (light and dark), the non-color tokens bundle.css references (`--space-*`, `--border-*`, `--container`, `--measure`), and the Tailwind theme: token colors only (the default palette is removed), brand radii, the three brand shadows, a 480px `xs` breakpoint and `max-w-content` / `max-w-measure` / `max-w-quiz`.
- Type scale as utilities: `type-display-xl`, `type-display-lg`, `type-h1` to `type-h4`, `type-stat`, `type-body-lg`, `type-body`, `type-body-sm`, `type-caption`, `type-eyebrow`, `type-button`, `type-button-sm`, `type-label` (mobile sizes first, desktop from 768px).
- Fonts through `next/font/google`: Bricolage Grotesque with the `opsz` axis (`--font-display`) and Figtree (`--font-sans`).
- `styles/vcc-components.css` is `brand/components/bundle.css` copied unchanged into the `components` layer, so React components can use the `vcc-` class contracts.
- `lib/tokens.ts` reads `brand/tokens.json` for places CSS variables cannot reach (theme-color meta, next/og, manifest). `lib/tokens.test.ts` checks every color and shadow in `globals.css` against `tokens.json` in both themes.
- `scripts/check-raw-colors.mjs` (`npm run lint:colors`) fails on hex, rgb() or hsl() colors anywhere outside `app/globals.css`.
- `lib/env.ts` parses every SPEC section 5 env var with zod; all optional so the site builds without secrets. `.env.example` documents them.
- Supabase clients: `lib/supabase/client.ts` (browser, employer and admin sign-in), `lib/supabase/server.ts` (cookie-bound and cookieless anon), `lib/supabase/admin.ts` (service role, server-only).
- Stripe: `lib/billing/stripe.ts`, lazily created, refuses a live key outside production.
- Header (logo, five-section nav, accent `Take the quiz`), Footer (reverse logo, sections, legal links, founding partner line, footer line), skip link, favicon, apple icon and default OG image from `brand/assets/Logos`.
- `npm run check` = typecheck, eslint, no-raw-colors, vitest, next build. `npm run test:e2e` = Playwright smoke plus axe (mobile and desktop). CI in `.github/workflows/ci.yml` runs both.
- Dev server: `npm run dev` on port 3400 (preview config `vccareer-dev`).

## Assumptions

- Next.js 15 because SPEC section 5 names it (15.5.28 is the maintained `backport` line; 16.4 is npm `latest`).
- Locally Playwright drives the installed Google Chrome (`channel: "chrome"`), so no browser download is needed; CI installs Playwright Chromium.

## Open [CONFIRM] items

From SPEC section 15, still open:

1. Prices for Annual, Quarterly, Monthly, Weekly and the featured add-on; which tiers can buy the add-on; whether public agencies list free.
2. Curri: founding partner wording, whether the featured placement is billed, logo files and approval (the footer shows the name only until then), the career types Curri hires for.
3. Attorney review: featured-placement disclosure, SOPIPA/COPPA posture for school sessions, Privacy, Terms, Employer terms.
4. Legal name and tax line for footer and About.
5. Email provider (Resend?) and the notification address.
6. Analytics: Vercel only, or add Plausible.
7. O*NET Web Services API key.
8. The first 20 career types and the first 25 outreach targets.
9. County proposal PDF author; who to name on `/about/schools`.
10. Launch offer for the first 25 members.

## Not yet verified

- CI green on GitHub and the Vercel preview: no remote repository or Vercel project exists yet.
