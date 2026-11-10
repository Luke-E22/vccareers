# Data sources and how the numbers are made

Every number on a career type page comes from one of the three public datasets below. Each dataset has an extract in this folder. The extract keeps only the rows the plan needs, plus provenance (publisher, release, as-of date, URL, date accessed). Each career type file in `data/career-types/` copies its numbers from these extracts using the rules on this page. `lib/data/sources.test.ts` re-derives every one of those numbers from the extracts and fails if a file and its extract disagree.

Nothing here is typed from memory. A number carries a source and an as-of date, or it is `null`.

## Datasets

| Extract | Dataset | Publisher | Release | As-of date | Where |
| --- | --- | --- | --- | --- | --- |
| `edd-oews.json` | Occupational Employment and Wage Statistics (OEWS), Oxnard-Thousand Oaks-Ventura MSA (Ventura County) | California Employment Development Department (EDD), Labor Market Information Division | OEWS Employment and Wages, 2026 1st Quarter, published June 2026 (May 2025 employment, wages updated to 2026 Q1) | 2026-03-31 | [page](https://labormarketinfo.edd.ca.gov/data/oes-employment-and-wages.html), [xlsx](https://labormarketinfo.edd.ca.gov/file/occup$/oeswages/CA-OEWS-Oxnard-Thousand%20Oaks-Ventura%20MSA-2026.xlsx), [Wages Data Search Tool](https://labormarketinfo.edd.ca.gov/cgi/dataanalysis/areaselection.asp?tablename=oeswage) |
| `edd-projections.json` | Long-Term Occupational Employment Projections 2023-2033, Oxnard-Thousand Oaks-Ventura MSA (Ventura County) | California EDD, Labor Market Information Division | 2023-2033 Occupational Employment Projections, published April 2026 | 2023-01-01 (start of the base year) | [page](https://labormarketinfo.edd.ca.gov/data/employment-projections.html), [xlsx](https://labormarketinfo.edd.ca.gov/file/occproj/vent$OccProj.xlsx) |
| `onet.json` | O\*NET 31.0 Database (text files): Career Interest Types, Occupation Data, Job Zones, Task Statements, Task Ratings, Work Context, Education | National Center for O\*NET Development, U.S. Department of Labor | O\*NET 31.0 (August 2026 release) | 2026-08-01 (O\*NET gives the month only; the day is set to the 1st) | [database page](https://www.onetcenter.org/database.html), [zip](https://www.onetcenter.org/dl_files/database/db_31_0_text.zip) |

All three were downloaded and checked on 2026-10-27. The annual wages for the codes added to the plan on 2026-11-09 were read from the Wages Data Search Tool that day. The Phase 2 data audit on 2026-10-28 downloaded them again and found the live files byte-identical to the cached ones, and re-derived every extract row from the raw files with no differences. Each extract's `notes` field lists the details: flags EDD prints instead of numbers, rounding, and which columns came from which file.

Pathway steps (programs, lengths and costs) do not come from these datasets. Each step names its own page in `url` or `source_url`, and the career type file's `sources` list says what was checked there and when. Those pages are college catalogs and fee pages (VCCCD, CSU Channel Islands, California Lutheran University), the VCOE Career Education Center, adult schools, the California DMV, the FMCSA Training Provider Registry and state licensing boards. A step with no program behind it (for example on-the-job training) has `url: null` and cites its definition in `source_url`.

**What `accessed` means.** In every `sources` entry, `accessed` is the day the fact in that entry was last read at that URL by the person or session that wrote or updated the entry. An audit that re-reads a page and finds no change does not edit the files; its report records what it checked. When you change an entry, or re-check it on purpose and want the date to show it, set `accessed` to that day. Dates shown to readers inside `duration_text` or `cost_text` (for example "checked October 28, 2026") follow the same rule and must match the entry's `accessed`.

## How each career type field is computed

A career type maps to one or more O\*NET-SOC codes (`onet_codes`; the choice is recorded in `onet.json` under `career_type_map`). EDD publishes six-digit SOC codes, so `29-1141.00` is looked up as `29-1141`. Where EDD publishes one combined code for several O\*NET codes, `career_type_map` names it in `edd_code` (teaching assistants: 25-9045).

**One code decides the numbers.** When a career type lists more than one code, the first code in `onet_codes` decides pay, openings, `in_demand`, `education_level` and `paid_training`. `in_demand_basis` names the other codes. `riasec` is the exception: it averages all the codes (see below).

| Field | Rule |
| --- | --- |
| `median_pay_annual` | OEWS annual median wage for the first code, whole dollars as published. The xlsx has no annual percentile columns, so the annual median and 25th percentile come from the EDD Wages Data Search Tool (2026 1st quarter, Oxnard-Thousand Oaks-Ventura MSA, all industries). The tool and the xlsx agree on every field both publish. `null` if EDD does not publish the wage. |
| `entry_pay_annual` | OEWS annual 25th percentile wage for the first code. "Entry pay" on the site means the 25th percentile: a quarter of workers in the county earn less. |
| `pay_source`, `pay_as_of` | `pay_source` is "California EDD LMI, OEWS, Oxnard-Thousand Oaks-Ventura MSA, 2026 1st Quarter wages (May 2025 employment), SOC `<code>` `<EDD title>`", then any notes in parentheses (for example "(first code; ...)" with the other codes' wages), then "; entry pay is the 25th percentile". When EDD does not publish the wage, it ends ": not published for this MSA in this release, so pay is null" instead. `pay_as_of` is 2026-03-31, the end of the quarter the wages are aged to. |
| `openings_annual` | Average yearly openings in the county projection for the first code: total openings for 2023-2033 divided by 10, rounded to a whole number. Total openings = exits (people who leave the workforce) + transfers (people who move to another occupation) + new jobs from growth. |
| `openings_source`, `openings_as_of` | `openings_source` is "California EDD LMI, Long-Term Occupational Employment Projections 2023-2033, Ventura County, SOC `<code>` `<EDD title>`", then any notes in parentheses, such as "(first code)" for a career type with several codes. `openings_as_of` is 2023-01-01. `sources.test.ts` checks both source patterns. |
| `in_demand` | `true` when both hold for the first code: (1) its projected growth rate, new jobs divided by 2023 jobs, is at least the rate for all occupations in the county (21,360 / 358,490 = 5.9583%, compared unrounded), and (2) it has at least 50 openings a year. Otherwise `false`. `in_demand_basis` states the numbers, for example "+5.31% growth vs +5.96% for all jobs (below); 393 openings a year". |
| `paid_training` | `true` when the typical on-the-job training EDD prints for the first code is Apprenticeship, Long-term on-the-job training or Moderate-term on-the-job training. `false` for None, Short-term on-the-job training and Internship/residency. These are BLS national categories as printed in the EDD projections file. |
| `education_level` | The typical entry-level education EDD prints for the first code (a BLS national category), mapped as below. |
| `riasec` | O\*NET Career Interest Types, Occupational Interest (OI) level on the 1 to 7 scale, for each of R, I, A, S, E, C. For a career type with several codes, the unweighted mean of the codes, rounded to 2 decimals (not weighted by employment). `riasec_source` names the release and codes. |
| `training_years_min`, `training_years_max` | Judged per career type from the program lengths in its pathway steps and the BLS training category, rounded to one decimal. Each file explains its two numbers in a `sources` entry for `training_years`. |
| `setting`, `schedule` | Judged per career type from O\*NET Work Context percentages (indoors or outdoors, sitting, schedule type), recorded in that file's `sources`. Close calls carry a `[CONFIRM]`. |
| `published` | `true` only when `riasec` is set, there are 3 or more pathway steps, and the plan does not mark the career type `hold` (built but kept off the site until its employers land). `sources.test.ts` enforces it, and so does a database check (a published career type needs riasec and a summary). |

Education mapping:

| EDD typical entry-level education | `education_level` |
| --- | --- |
| No formal educational credential | `high_school` |
| High school diploma or equivalent | `high_school` |
| Postsecondary non-degree award | `certificate` |
| Some college, no degree | `certificate` |
| Associate's degree | `associate` |
| Bachelor's degree | `bachelor` |
| Master's degree | `graduate` |
| Doctoral or professional degree | `graduate` |

A value outside this table would be stored as `null` with a `[CONFIRM]`. None of the career types needs that today.

## Limits to keep in mind

- OEWS counts wage and salary workers only, not the self-employed or independent contractors. App-based delivery drivers who work as contractors are not in the pay figures.
- EDD ages the May 2025 survey wages to 2026 Q1 with the U.S. Employment Cost Index. EDD says these aged wages are not official BLS figures.
- EDD rounds wages below the state minimum up to the minimum. The projections leave out occupations with fewer than 50 jobs in 2023.
- 2023-2033 is the newest projection EDD publishes for Ventura County. The statewide file already covers 2024-2034.
- Every O\*NET interest profile used here is dated 02/2026 and comes from O\*NET's machine learning and expert method, not from worker surveys.
- Education and training categories are national (BLS), not specific to Ventura County.

## O\*NET attribution

O\*NET data is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([O\*NET license terms](https://www.onetcenter.org/license_db.html)). Because we average interest scores for some career types and summarize tasks in our own words, pages that show O\*NET-based content (career type pages, quiz results and `/about/data`) must carry the attribution for modified data, word for word:

> This page includes information from the O\*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license. O\*NET® is a trademark of USDOL/ETA. venturacountycareers.com has modified all or some of this information. USDOL/ETA has not approved, endorsed, or tested these modifications.

Cite the version as "O\*NET 31.0 Database". Use O\*NET as an adjective ("information from the O\*NET database"), never possessive or plural. Task statements in `onet.json` (`top_tasks`) are kept for reference only and are never published as our copy. [CONFIRM: the credit line names "venturacountycareers.com" as the party that modified the data; should it name the operating organization instead?]

## Employer data

Employer facts come from `employers-sweep.csv`, `employer-career-types.csv`, `members.json`, `featured.json` and `member-profiles.json` (see `data/README.md`). Each sweep row cites a `source_url` (a city or county ACFR principal employers table, the EDD employer database, an SEC 10-K or the employer's own site). The optional `summary_sources` column lists the pages that back the summary when they differ. Each employer and career type link cites a `source_url` and records in `evidence` the posting or job class seen there and the date ("Seen 2026-10-27", plus "re-checked <date>" when a later check confirmed it). Open questions go in the optional `confirm` columns, never in the public `note`. Career type copy (descriptions and steps) does not name employers; employers reach a career type page only through `employer-career-types.csv` and the ranking rules in SPEC section 9. The old one-off generator for the employer files, `.cache/employers/build-employers.mjs`, is retired: the CSVs and `member-profiles.json` are edited directly.

## Refreshing the data

Do this when EDD publishes a new OEWS release or a new Ventura County projection, or when O\*NET publishes a new database release.

1. **Download the raw files** from the links in the table above into `.cache/sources/` (gitignored): the OEWS MSA xlsx, the projections xlsx and the O\*NET text zip. For annual wages, use the EDD Wages Data Search Tool for the same quarter and area. The xlsx has hourly percentiles only.
2. **Rebuild the extracts.** On this machine the build scripts live next to the raw files: `node .cache/sources/edd/scripts/build.js` writes `edd-oews.json` and `edd-projections.json` (it needs the `xlsx` package in `.cache/tools`: `npm --prefix .cache/tools install xlsx`), and `node .cache/sources/onet/scripts/build-onet.mjs .cache/sources/onet/text/db_31_0_text data/career-types.plan.json data/sources/onet.json` writes `onet.json`. Without those scripts, rebuild by hand: keep the same row keys and fields, update `release`, `as_of` and `accessed`, and copy flags as printed (never fill a missing number).
3. **Update the career type files** with the rules above: pay, openings, `in_demand` and `in_demand_basis`, `education_level`, `paid_training`, `riasec`, and the release names in `pay_source`, `openings_source` and `riasec_source`. Re-check `training_years_*`, `setting` and `schedule` if the categories moved.
4. **Re-check the pathway steps.** Program names, lengths and costs change with each catalog year. Open every `url` and `source_url`, update `cost_text` and `duration_text`, and set `accessed` in `sources` to the day you checked. Every fact in a step needs a `sources` entry for that step (`pathway_steps[n]`) whose page actually shows it; if the fact sits on another page (a fee page, a transfer degree page), add an entry for that page. Write any total you compute yourself as your own math (for example "32 units come to $1,472 by our math", or "$830 a year by our math" for three fees the page lists separately). Set a figure to `null` and add a `[CONFIRM]` when no current page supports it.
5. **Run the checks:** `npx vitest run lib/data` (this file's rules in `sources.test.ts` and the seed tests in `seed-data.test.ts`), then `npm run seed -- --dry-run`, which validates everything in `data/` without a database or env vars and prints the counts and the `[CONFIRM]` list (`--confirms`). Then run `npm run seed` against Supabase. It is idempotent: rows that already match are not rewritten.
6. **Update the dates on this page** (the table above and "All three were downloaded and checked on ...") and in `data/README.md` if a release name changed.
