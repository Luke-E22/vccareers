# Seed data contract

Everything in `data/` is seed input for `scripts/seed.ts` (upsert by slug into Supabase) and, when no Supabase project is configured, the read-only source for `lib/data`. Nothing here is typed from memory (SPEC section 7, CLAUDE.md): every number carries a source and an as-of date or is `null`, and anything unverified carries a `[CONFIRM: question]` entry.

## Files

| File | Written by | Shape |
| --- | --- | --- |
| `industries.json` | hand (taxonomy) | `[{ slug, name, description, icon (lucide name), sort_order }]` |
| `career-types.plan.json` | hand | every planned career type (the first 20 plus 21 approved 2026-11-09), its industry and SOC hints; a planned type with no file yet is only a warning, and `hold: true` keeps a built type unpublished until its employers land |
| `career-types/<slug>.json` | research | one career type with its pathway steps (below) |
| `institutions.json` | research | `[{ slug, name, type, city, url, source_url }]`, `type` in `community_college`, `university`, `apprenticeship`, `training_provider`, `high_school_program`, `adult_school` |
| `sources/*.json` | research | extracts of the bulk datasets with provenance (below); `sources/README.md` has the datasets, the rules that turn them into career type fields, the O*NET attribution and how to refresh |
| `employers-sweep.csv` | research (the first 20 rows, then 227 from the 2026-11-10 sweep; PROGRESS.md, Employer research) | SPEC section 11 columns (below) |
| `employer-career-types.csv` | research / admin | `employer_slug,career_type_slug,note,source_url`, then optional `evidence,confirm` (below) |
| `members.json` | hand | seeded memberships: `[{ employer_slug, tier, status, confirm: string[] }]` |
| `member-profiles.json` | research | member-only profile fields: `{ "<employer_slug>": { description (markdown), careers_url, logo_url, sources: [...] } }` |
| `featured.json` | hand | `[{ employer_slug, status, weight, notes }]` |

## `career-types/<slug>.json`

```jsonc
{
  "slug": "registered-nurse",               // matches career-types.plan.json
  "title": "Registered nurse",              // sentence case
  "industry": "healthcare",                 // industries.json slug
  "summary": "...",                         // under 160 characters, 9th-grade reading level, local when it can be sourced
  "description": "...",                     // markdown, 2 to 4 short paragraphs, plain words, no hype
  "day_in_life": ["..."],                   // 3 to 5 short lines, activities a 15-year-old can picture
  "skills": ["..."],                        // 3 to 6 plain-language skills
  "onet_codes": ["29-1141.00"],             // O*NET-SOC codes used for riasec and tasks
  "riasec": { "r": 2.1, "i": 4.5, "a": 1.6, "s": 6.4, "e": 2.3, "c": 3.4 },   // O*NET Interests, OI scale (1 to 7); null if not published
  "riasec_source": "O*NET 30.0 Database, Interests (OI), 29-1141.00",
  "education_level": "associate",          // high_school | certificate | associate | bachelor | graduate (typical entry-level, sourced)
  "training_years_min": 2, "training_years_max": 4,
  "paid_training": false,                   // rule in sources/README: apprenticeship or moderate/long-term OJT
  "setting": "clinic_classroom",            // field | workshop_lab | clinic_classroom | office | mixed
  "schedule": "shifts",                     // regular | shifts | seasonal
  "median_pay_annual": 0,                   // integer USD or null
  "entry_pay_annual": 0,                    // integer USD (25th percentile) or null
  "pay_source": "California EDD LMI, OEWS, Oxnard-Thousand Oaks-Ventura MSA, <release>; entry pay is the 25th percentile",
  "pay_as_of": "2025-03-31",                // ISO date of the survey reference period
  "openings_annual": 0,                     // integer or null: average annual openings in the county projection
  "openings_source": "California EDD LMI, Long-Term Occupational Projections 2022-2032, Ventura County",
  "openings_as_of": "2022-01-01",           // ISO date of the projection base period
  "in_demand": true,                        // rule in sources/README, computed from the projection
  "in_demand_basis": "...",                 // the numbers behind it
  "related_slugs": ["medical-assistant"],   // other career type slugs from the plan
  "published": true,                        // false if riasec is null, there are fewer than 3 pathway steps, or the plan marks the type "hold"
  "pathway_steps": [
    {
      "position": 1,
      "title": "Take prerequisites at Ventura, Oxnard or Moorpark College",   // starts with a verb, names the local institution
      "body": "...",                        // one or two sentences
      "duration_text": "1 to 2 years",      // sourced or null
      "cost_text": "...",                   // sourced or null (e.g. California College Promise Grant waives fees for eligible students)
      "institution": "ventura-college",     // institutions.json slug or null
      "url": "https://...",                 // the program page, or null for a step with no program (on-the-job training)
      "source_url": "https://..."           // where duration/cost/program name were verified, if different from url
    }
  ],
  "new_institutions": [],                   // institutions this file needs that are not in institutions.json yet (same shape); merge them into institutions.json and leave this empty (a seed test checks)
  "sources": [{ "field": "pathway_steps[1]", "label": "...", "url": "https://...", "accessed": "2026-10-27" }],   // accessed: the day this entry's fact was last read there (sources/README.md)
  "confirm": ["[CONFIRM: ...]"]            // open questions for Luke
}
```

## `sources/*.json`

Each file is `{ "dataset": "...", "publisher": "...", "url": "...", "release": "...", "as_of": "YYYY-MM-DD", "accessed": "YYYY-MM-DD", "notes": "...", "rows": { "<SOC or O*NET-SOC code>": { ... } } }`. Raw downloads are cached in `.cache/sources/` (gitignored) so the extracts can be re-derived.

## `employers-sweep.csv`

Header, in this order:

```
slug,name,website,careers_url,industry,sector,size,hq_city,cities,summary,source,source_url,priority,contact_name,contact_title,contact_email,contact_phone,outreach_notes
```

- `industry`: an `industries.json` slug. `sector`: `private` | `public` | `nonprofit`. `size`: `1-49` | `50-249` | `250-999` | `1000+` (from the source; blank if unknown).
- `cities`: semicolon-separated Ventura County cities where the employer has sites (canonical names in `lib/geo.ts`). `hq_city` may be outside the county.
- `summary`: under 160 characters, factual: what they do, where.
- `source` and `source_url`: required on every row. `priority`: 1 to 3 per SPEC section 11.
- Contact columns are blank on every row so far. Filling them is a separate outreach step; they never reach public pages.

Two optional columns may follow `outreach_notes`. They are provenance only and are never imported:

- `summary_sources`: semicolon-separated URLs of the pages that back the summary (and cities) when they are not `source_url`.
- `confirm`: open questions about the row, each written `[CONFIRM: question]`. `npm run seed -- --dry-run --confirms` lists them.

The importer derives `email_domain` from `website` and `region` from `cities`, sets `status = basic`, and publishes rows that have name, website and city.

## `employer-career-types.csv`

```
employer_slug,career_type_slug,note,source_url,evidence,confirm
```

- One row per employer and career type it hires for in Ventura County, at most 10 per employer (SPEC 7; a database trigger enforces it).
- `note` is public (anyone can read it, and pages may show it), for example `hires new grads from Ventura College`. Leave it blank rather than guess.
- `source_url`: the posting, job board or job class page that shows the hiring.
- `evidence` (optional column, not imported): the posting or job class title seen at `source_url`, where it is based, and the date it was seen. Once the column exists, a blank cell is a warning.
- `confirm` (optional column, not imported): `[CONFIRM: question]` items. Questions never go in `note`.
