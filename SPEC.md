# venturacountycareers.com Build Spec

**Product:** VC Careers (Ventura County Careers). A free career quiz and employer directory for students and early-career people in Ventura County, funded by employers who pay for membership: a directory listing, the right to post news at a chosen cadence, and an optional featured slot in quiz results.
**Tagline:** Start Local. Stay Local.
**Owner:** Luke Erickson (luke@startupventura.com)
**Founding partner:** Curri
**Stack:** Next.js (App Router) + TypeScript + Tailwind CSS + Supabase (Postgres, Auth) + Stripe Billing + Vercel
**Sections:** Quiz · Directory · News · Join · About
**Version:** 2.0 of this spec, October 2026 (replaces 1.0 entirely)

---

## 0. How to use this file with Claude Code

1. Create the repo (`vccareer`), copy this file to the root as `SPEC.md`, unzip `vc-careers-brand-kit.zip` into `/brand/` (logos, icons, `tokens.json`, `components/bundle.css`, the brand book `README.md`, `patterns.md`).
2. Create `CLAUDE.md` at the root:

   ```
   Read SPEC.md before any work. Build it phase by phase (section 14), in order; a phase is not done until its acceptance criteria pass.
   Brand rules: /brand/README.md and /brand/patterns.md. Tokens: /brand/tokens.json. Use tokens by name, never raw hex.
   Never invent statistics, employer facts, prices or program names. A number carries a source and an as-of date or is null. Anything unverified gets [CONFIRM: question] in code comments and in PROGRESS.md.
   Paid placement is always labeled "Featured employer", fit-gated, one per result set. Never rank a paying employer as a match. See SPEC.md section 9.
   Keep PROGRESS.md current: done, next, open [CONFIRM] items.
   Run `npm run check` (typecheck, lint, tests, build) before declaring a phase done.
   ```
3. Start Claude Code with `Read SPEC.md and CLAUDE.md. Start Phase 0. Report when its acceptance criteria pass.` Then `Start Phase 1`, and so on. Luke reviews each phase on the Vercel preview.
4. Track B (the employer sweep, section 11) runs in parallel in a Claude chat session, not in Claude Code; its output is a CSV the seed script imports.

---

## 1. What we are building and why

Students in Ventura County pick careers by accident and leave the county by default. Employers in Ventura County can't find them. VC Careers sits between the two: a quiz that tells a 17-year-old what kinds of work fit them and which local employers hire for it, and a directory where those employers pay to be found, post news, and be featured.

**The three jobs in v1**

1. **Quiz:** 40 questions, about six minutes, no account. Output: three career types that fit, what each takes (education, time, pay), and the local employers hiring for them.
2. **Directory:** every employer we can find in Ventura County, public and private, seeded from a sweep. Unclaimed listings are basic; paying members get a full profile, news posting and the quiz placement.
3. **News:** member posts (openings, updates, events) at the cadence their tier allows, shown in a public feed, on their profile and in quiz results.

Plus **Join** (membership tiers and Stripe checkout) and **About** (mission, how featured results work, and the pitch to the County of Ventura and the Ventura County Office of Education to make the quiz standard in every county school).

**Success in the first 6 months** (instrument from day one):

| Side | Metric | Target |
| --- | --- | --- |
| Students | Quizzes completed | 3,000 (70%+ completion once started) |
| Students | Clicks out to employers | 1,500 |
| Schools | Campuses with a school code in use | 5 |
| Employers | Listings in directory at launch | 400 (sweep) |
| Employers | Paying members | 25 |
| Employers | Featured placements sold (beyond Curri) | 3 |
| Site | Lighthouse mobile (perf, a11y, SEO) | 90+ |

---

## 2. Audiences

| Audience | Comes to | Must be true |
| --- | --- | --- |
| High school students (14 to 18), usually on a phone, often sent by a teacher | Take the quiz, see what fits, see who hires | Fast on a slow phone, 9th-grade reading level, no account, no email gate, every paid thing labeled |
| College and trade-school students (18 to 24) | Quiz plus real pay and the programs that lead there | Named local programs, sourced pay, employer profiles with careers links |
| Early-career workers (0 to 5 years) | Switch or move up without leaving | Pathways that start from "already working", openings in News |
| Counselors, teachers, parents | Something credible to hand a student | Sources on every number, printable results, a school code so a campus can use it |
| Employers (private and public) | Get found by local talent, post openings, be featured | Claim a listing in minutes, pay online, post in under two minutes, see simple stats |
| County and VCOE decision makers | Evaluate adoption across schools | A proposal page, privacy posture a district can sign off on, aggregate data by school |

---

## 3. Non-goals for v1

- No student accounts or profiles. "Save" is local storage plus a shareable results link.
- No job board with individual postings in a structured form; openings are news posts with a link out.
- No employer self-serve beyond listing, news and billing. No applicant tracking, no messaging.
- No native app. No AI-generated content. The quiz is deterministic and explainable.
- No Spanish at launch (keep all copy in components, not the database, so it can be added).

---

## 4. Brand and design system

Full system (brand book, tokens, twelve components with live previews, logos, icons) is the Claude Design System artifact: https://claude.ai/code/artifact/f19ad624-225b-4a75-917e-241aa8513c84. The same files ship in `/brand/`. Read `/brand/README.md` first: it is written as rules for whoever builds with it. `/brand/patterns.md` lays out every page in sections 8 to 12 band by band.

**Voice:** you and we, sentence case, job first then path then help, concrete sourced numbers, named places and employers, short sentences, no jargon, no emoji, no exclamation points in UI, one highlighted phrase per page. Paid placement is always labeled.

**Tokens:** implement the CSS variables below in `app/globals.css` and expose them to Tailwind as theme colors (`bg-surface`, `text-ink`, `bg-brand`...). Ship light only; keep the dark block so it is a toggle later.

```css
:root, [data-theme="light"] {
  --surface: #ffffff; --surface-warm: #fff7ed; --surface-raised: #ffffff; --surface-ink: #0b1c3f;
  --ink: #0b1c3f; --ink-muted: #4b5670; --ink-on-dark: #f6f3ec; --ink-muted-on-dark: #b9c2d6;
  --line: #d9dde8; --line-strong: #0b1c3f;
  --brand: #2454f0; --brand-deep: #1a3fc2; --brand-tint: #e5ebff; --on-brand: #ffffff;
  --accent: #f55f1f; --accent-deep: #ad3d0c; --accent-tint: #ffeadf; --on-accent: #0b1c3f;
  --highlight: #ffd54a; --highlight-tint: #fff3c4; --on-highlight: #0b1c3f;
  --success: #0b6b53; --success-tint: #d6f3e8; --danger: #b92f23; --danger-tint: #ffe8e5;
  --focus: #2454f0; --focus-on-dark: #ffd54a; --link: #1a3fc2; --overlay: #0b1c3f99;
  --shadow-sm: 0 1px 2px #0b1c3f14; --shadow-md: 0 12px 32px #0b1c3f1f; --shadow-pop: 4px 4px 0 #0b1c3f;
}
[data-theme="dark"] {
  --surface: #0b1529; --surface-warm: #121f38; --surface-raised: #172543; --surface-ink: #060d1c;
  --ink: #f6f3ec; --ink-muted: #b9c2d6; --ink-on-dark: #f6f3ec; --ink-muted-on-dark: #b9c2d6;
  --line: #2b3a5c; --line-strong: #f6f3ec;
  --brand: #7a98ff; --brand-deep: #a3b8ff; --brand-tint: #1b2c5e; --on-brand: #0b1529;
  --accent: #ff8a57; --accent-deep: #ffa985; --accent-tint: #3a2318; --on-accent: #0b1529;
  --highlight: #ffd54a; --highlight-tint: #3d3414; --on-highlight: #0b1529;
  --success: #4fd3a8; --success-tint: #123a30; --danger: #ff8a80; --danger-tint: #4a1f1b;
  --focus: #ffd54a; --focus-on-dark: #ffd54a; --link: #a3b8ff; --overlay: #00000099;
  --shadow-sm: 0 1px 2px #00000066; --shadow-md: 0 12px 32px #00000099; --shadow-pop: 4px 4px 0 #7a98ff;
}
```

Every text/ground pair meets WCAG AA in both themes (ratios in `/brand/tokens.json`). Two rules that are easy to break: never `brand` on `surface-ink`; never `accent` as text under 24px (use `accent-deep`). Focus ring everywhere: `0 0 0 2px var(--surface), 0 0 0 4px var(--focus)`.

**Type:** Bricolage Grotesque (display, 500 to 800, `opsz` axis) and Figtree (body/UI, 400 to 700) via `next/font/google`. Scale (desktop / under 768px): `display-xl` 72/56 800; `display-lg` 56/44 800; `h1` 44/34 800; `h2` 32/26 700; `h3` 24 700; `h4` 20 700; `stat` 40 800; `body-lg` 19; `body` 16; `body-sm` 14; `caption` 12 500; `eyebrow` 13 700 uppercase 0.08em; `button` 16 700; `button-sm` 14 700; `label` 14 600. Implement as Tailwind utilities so components never hardcode sizes.

**Spacing, radius, borders, shadows:** 4px grid (`space-1` 4 to `space-24` 96); container 1200px with 24px gutters (16px under 768px); `radius-md` 12 (buttons, inputs), `radius-lg` 20 (cards, callouts, photos), `radius-xl` 28 (quiz tiles, pricing tiers, stat tiles), `radius-pill`; 1px `line` at rest, 2px `line-strong` for the sticker state; `shadow-pop` is the hover lift on cards and the selected quiz tile. No gradients, no glass, no colored left-border cards.

**Logo:** `/brand/assets/Logos/`. Header: `vc-careers-logo-horizontal-no-tagline.svg` at 36px (mark alone at 28px under 480px). Footer: the reverse lockup. Favicon, apple-touch and app icons, and `vc-careers-og-image-1200x630.png` as the default OG image. Curri's logo appears as `Founding partner: Curri` in the hero caption and footer at 24px tall [CONFIRM: Curri logo files and approval].

**Icons:** `lucide-react`, 2px stroke, 20px in buttons and tags, 24px standalone. The mark is a logo, never an icon.

**Components (Phase 1):** Button, Tag, CareerCard, QuizOption, LikertScale, SearchInput (+ Field), PathwayStep, ResourceRow, Callout, EmployerCard (featured | member | basic), NewsCard, PricingTier, plus layout primitives `Container`, `Band`, `SectionHeader`, `Header`, `Footer`, `MobileDrawer`, and `Progress`. Match `/brand/components/bundle.css` and each component's `README.md`. Keep a dev-only `/styleguide` route showing every state.

---

## 5. Tech stack and setup

- **Next.js 15, App Router, TypeScript strict, Server Components by default.** Client components only for the quiz, filters, search, drawer, forms, and the employer dashboard.
- **Tailwind CSS v4** with the tokens as the theme; a `no-raw-colors` grep in `npm run check`.
- **Supabase**: Postgres for all content and transactions; Auth (magic link) for employer users and admins only; RLS per section 7; service role only in Server Actions and route handlers.
- **Stripe Billing**: Products and Prices for the four tiers and the featured add-on; Stripe Checkout for purchase; Customer Portal for card changes and cancellation; webhooks drive `memberships` and `featured_placements`. Test mode until launch.
- **Data access** only in `lib/data/*.ts`; pages never query Supabase directly. Quiz questions and scoring in `lib/quiz/` (code, versioned, unit-tested).
- **Rendering**: career type pages, employer profiles and news posts are ISR (`revalidate = 600`); directory and news index render on the server from URL params; quiz is client-side; dashboard and admin are dynamic.
- **Search**: Postgres full-text plus `pg_trgm` on employer name, industry, city, career types; RPC `search_employers(q, filters)`.
- **Forms**: Server Actions + `zod`; honeypot + rate limit; no CAPTCHA.
- **Email**: transactional via Resend [CONFIRM]: magic links (Supabase SMTP), membership receipts (Stripe), "listing claimed", "post published", "membership lapsing in 14 days", admin notifications for inquiries.
- **Analytics**: Vercel Analytics plus a cookieless event tracker (Plausible or Vercel custom events) [CONFIRM]. Events in section 13.4.
- **Testing**: Vitest for `lib/` (scoring, featured gating, posting quotas, Stripe webhook handlers with fixtures); Playwright smoke for the five sections, checkout in Stripe test mode, and the dashboard; `axe-core` in Playwright.
- **CI**: GitHub Actions on every PR: `npm run check` = `tsc --noEmit`, `eslint`, `vitest run`, `next build`, Playwright smoke. Vercel preview per PR; `main` to production.
- **Env**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_PRICE_*` (one per tier and the add-on), `RESEND_API_KEY`, `ADMIN_EMAILS`, `NEXT_PUBLIC_SITE_URL`, `FEATURED_IN_SCHOOL_SESSIONS` (default `true`; see section 9.5). Document in `.env.example`.
- **Repo layout**

```
app/                 routes (section 6)
components/          ui/ (the twelve), layout/, quiz/, directory/, news/, join/, dashboard/, admin/
lib/data/            typed data access
lib/quiz/            questions.ts (v1), scoring.ts, explain.ts, featured.ts (+ tests)
lib/billing/         stripe.ts, webhooks.ts, quotas.ts (+ tests)
lib/seo/             metadata, JSON-LD
supabase/migrations/ SQL
data/                seed JSON and the sweep CSV (career_types, industries, employers-sweep.csv, institutions)
scripts/seed.ts      idempotent upsert by slug; scripts/import-sweep.ts
brand/               the design system files (read-only; source of truth is the artifact)
public/              favicons, manifest, og default, county-proposal.pdf
PROGRESS.md
```

---

## 6. Information architecture

Primary nav: **Quiz · Directory · News · Join · About**. Header right: accent Button `Take the quiz`; for signed-in employers, `Dashboard`.

| Route | Page | Render |
| --- | --- | --- |
| `/` | Home | static |
| `/quiz` | Intro + the 40 questions | client |
| `/quiz/results/[sessionId]` | Results (shareable, noindex) | server |
| `/quiz/careers` | All career types (index) | ISR |
| `/quiz/careers/[slug]` | Career type page | ISR |
| `/directory` | Employer directory (search, filters) | server, URL params |
| `/directory/[slug]` | Employer profile | ISR |
| `/directory/industries/[slug]` | Industry page: employers + career types | ISR |
| `/news` | News feed (filters) | server, URL params |
| `/news/[slug]` | Post page | ISR |
| `/join` | Membership tiers, claim-your-listing, FAQ | static |
| `/join/checkout` | Creates a Stripe Checkout session (route handler) | dynamic |
| `/join/welcome` | Post-checkout onboarding | dynamic |
| `/dashboard` | Employer: listing, news composer, billing, stats | dynamic, auth |
| `/dashboard/posts/new`, `/dashboard/posts/[id]` | Composer | dynamic, auth |
| `/about` | Mission, how it works, who we are | static |
| `/about/schools` | For Ventura County schools and the County proposal | static + form |
| `/about/featured` | How featured results work (disclosure) | static |
| `/about/data` | Data and sources | static |
| `/contact` | Contact form | static + action |
| `/privacy`, `/terms`, `/employer-terms` | Legal | static |
| `/admin/*` | Admin (allowlisted emails) | dynamic, auth |
| `/s/[schoolCode]` | Redirects to `/quiz?school=code` and sets the attribution cookie | dynamic |
| `/api/stripe/webhook` | Stripe webhooks | route handler |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` | generated | |
| `/styleguide` | dev only | |

Footer: the five sections, Contact, Privacy, Terms, Employer terms, How featured results work, `Founding partner: Curri`, the line `Keeping Ventura County talent in Ventura County.`

---

## 7. Data model (Supabase)

Every table: `id uuid pk default gen_random_uuid()`, `created_at`, `updated_at`. Slugs unique. `published` gates public reads where present.

**industries**: `slug`, `name`, `description`, `icon`, `sort_order`.

**career_types** (the quiz's output vocabulary, ~45 rows): `slug`, `title`, `industry_id`, `summary` (under 160 chars), `description` (markdown), `day_in_life text[]`, `skills text[]`, `onet_codes text[]`, `riasec jsonb` (`{r,i,a,s,e,c}` 0 to 7 from O*NET Interests), `education_level` enum (`high_school`, `certificate`, `associate`, `bachelor`, `graduate`), `training_years_min`, `training_years_max`, `paid_training boolean`, `setting` enum (`field`, `workshop_lab`, `clinic_classroom`, `office`, `mixed`), `schedule` enum (`regular`, `shifts`, `seasonal`), `median_pay_annual`, `entry_pay_annual`, `pay_source`, `pay_as_of date`, `openings_annual`, `openings_source`, `in_demand boolean`, `related_slugs text[]`, `published`.

**pathway_steps**: `career_type_id`, `position`, `title`, `body`, `duration_text`, `cost_text`, `institution_id` nullable, `url`.

**institutions**: `slug`, `name`, `type` enum (`community_college`, `university`, `apprenticeship`, `training_provider`, `high_school_program`, `adult_school`), `city`, `url`.

**employers**: `slug`, `name`, `website`, `careers_url`, `industry_id`, `sector` enum (`private`, `public`, `nonprofit`), `size` enum (`1-49`, `50-249`, `250-999`, `1000+`), `hq_city`, `cities text[]` (where they have sites), `region` enum[] (`west`, `east`, `santa_clara_valley`) derived from cities, `summary` (under 160 chars), `description` (markdown, members only), `logo_url`, `status` enum (`basic`, `member`, `lapsed`, `hidden`), `claimed_at`, `email_domain` (for claim verification), `source` (sweep source), `source_url`, `published`.
Outreach fields (admin only): `outreach_status` enum (`not_contacted`, `contacted`, `interested`, `declined`, `member`), `contact_name`, `contact_title`, `contact_email`, `contact_phone`, `last_contacted_at`, `next_followup_at`, `outreach_notes`, `priority int`.

**employer_career_types**: `employer_id`, `career_type_id`, `note` (e.g. `hires new grads from Ventura College`). Max 10 per employer, set by the employer in the dashboard or by admin.

**employer_users**: `employer_id`, `user_id` (Supabase auth), `role` enum (`owner`, `editor`), `invited_at`, `accepted_at`.

**memberships**: `employer_id`, `tier` enum (`annual`, `quarterly`, `monthly`, `weekly`), `stripe_customer_id`, `stripe_subscription_id`, `status` enum (`trialing`, `active`, `past_due`, `canceled`, `lapsed`), `current_period_start`, `current_period_end`, `cancel_at`, `grace_until` (period end + 14 days).

**featured_placements**: `employer_id`, `stripe_subscription_item_id`, `status` (`active`, `paused`, `ended`), `starts_at`, `ends_at`, `weight int default 1`, `notes`. Curri's row is created by seed with `notes = 'Founding partner'` [CONFIRM: term and whether billed].

**news_posts**: `employer_id`, `slug`, `type` enum (`opening`, `update`, `event`), `title` (under 80), `excerpt` (under 160, plain text), `body` (markdown, no HTML), `link_url`, `link_label`, `event_starts_at`, `event_location`, `status` enum (`draft`, `published`, `hidden`), `published_at`, `period_key` (e.g. `2026-W44`, `2026-11`, `2026-Q4`, `2026`; set at publish from the tier; enforces the quota), `reported_count`.

**quiz_sessions**: `id`, `quiz_version int`, `answers jsonb`, `scores jsonb` (interest vector, practical signals), `result_slugs text[]` (top 3 + 3 more), `featured_employer_id` nullable (which featured card was shown, for billing stats), `employer_slugs_shown text[]`, `school_code` nullable, `region` nullable, `current_status` nullable, `created_at`. No IP, no user agent, no email. Insert via Server Action; select by id only.

**school_codes**: `code` (slug, e.g. `oxnard-high`), `school_name`, `district`, `contact_name`, `contact_email`, `active boolean`. Aggregates (sessions per code per month, top career types) are computed in admin; nothing per student.

**subscribers**: `email` unique lowercased, `zip`, `audience` enum (`high_school`, `college`, `early_career`, `parent_counselor`, `employer`), `source`, `consent_at`, `confirmed`, `unsubscribed_at`.

**school_inquiries**, **contact_messages**, **employer_inquiries**: `name`, `organization`, `role`, `email`, `message`, `created_at`.

**employer_stats_daily** (materialized nightly or on read): `employer_id`, `date`, `profile_views`, `results_appearances`, `featured_appearances`, `outbound_clicks`, `post_views`.

**RLS**: `anon` selects `published` rows of `industries`, `career_types`, `pathway_steps`, `institutions`, `employers` (public columns only, via a view `employers_public` that excludes outreach fields and `email_domain`), `employer_career_types`, `news_posts` where `status = published` and the employer's membership is `active` or within `grace_until`, `quiz_sessions` by id, `school_codes.active`. Employer users select and update their own `employers` row (public columns), `employer_career_types`, `news_posts`, and read their `memberships` and `employer_stats_daily`. Admin (`ADMIN_EMAILS`) through the service role in Server Actions. Everything else denied.

**Seed data sources** (cite in `*_source`, store the as-of date): California EDD Labor Market Information (OES wages for the Oxnard-Thousand Oaks-Ventura MSA; Ventura County occupational projections); O*NET for occupation profiles and RIASEC interest scores (free API key [CONFIRM: Luke registers]); VCCCD, CSU Channel Islands and VCOE Career Education Center catalogs for pathway steps; the employer sweep (section 11) for `employers`. Nothing is typed from memory.

---

## 8. Quiz

### 8.1 Flow

- Intro: h1 `Find careers that fit you`, `40 quick questions. About 6 minutes. No account, no email.`, accent Button `Start`. If the URL has `?school=` or the attribution cookie, a `caption` shows `Taking this for {school name}` with a link to clear it.
- Three blocks with a one-screen interstitial between them (`Nice. Now, how you like to work.`). One question per screen; LikertScale for statements, QuizOption for multiple choice; progress bar and `Question n of 40`; Back; number keys; selecting advances after 250ms. Progress survives refresh (`sessionStorage`).
- On the last answer: score client-side (`lib/quiz/scoring.ts`), pick employers (`lib/quiz/featured.ts` + `lib/data/employers`), call `saveQuizSession(...)`, redirect to `/quiz/results/[id]`. If the insert fails, show results from state and log.
- Results page per `/brand/patterns.md`: top three career types (CareerCards with `Why this fits` bullets), three more to explore, `Employers hiring for these here` with the featured card first when one qualifies, members next, basic listings last, then Share, Print, Retake, optional newsletter, and the disclosure line linking to `/about/featured`.

### 8.2 Questions (version 1, 40 items)

**Block A, Interests (24 statements, LikertScale 1 to 5, `Not for me` to `Sounds great`).** Each statement loads one dimension.

R: 1 Fix a bike, car or engine · 2 Build something out of wood or metal · 3 Work outdoors on a farm, a job site or a boat · 4 Operate heavy equipment or big machines
I: 5 Run a lab experiment to test an idea · 6 Learn how the body fights a disease · 7 Write code to solve a puzzle · 8 Dig through data to find a pattern nobody noticed
A: 9 Design a poster, logo or app screen · 10 Shoot and edit a video · 11 Write a story, script or song · 12 Plan the look of a room, a stage or an event
S: 13 Help a patient feel calm before a procedure · 14 Teach a kid to read · 15 Coach a team · 16 Talk someone through a hard day
E: 17 Pitch an idea to a room full of people · 18 Run a small business · 19 Negotiate a deal · 20 Lead a crew to finish a job on time
C: 21 Keep a budget balanced to the dollar · 22 Organize files, schedules or inventory so nothing is missed · 23 Check paperwork for errors · 24 Follow a precise procedure the same way every time

**Block B, Work style (8 statements, LikertScale).** Secondary loads: 25 `I like a routine where I know what each day looks like` (routine +1 per point above 3; C+0.5) · 26 `I'd rather be moving around than sitting at a desk` (setting lean field/mixed; R+0.5) · 27 `I'm happiest working with a team all day` (S+0.5, E+0.5) · 28 `I want to be the one in charge someday` (E+1) · 29 `I'd take a lower starting wage for a job that trains me and pays more later` (paid_training_pref when 4+) · 30 `I'd rather be outside in the sun than in an air-conditioned office` (setting lean field) · 31 `I like helping people even when it's messy or stressful` (S+1; clinic tolerance) · 32 `I want work I could do from anywhere with a laptop` (setting lean office; I+0.5, C+0.5)

**Block C, Practical (8 multiple choice, QuizOption).**
33 `Right now you are` A In high school · B In college or trade school · C Working · D Between things (`current_status`; drives results copy)
34 `School after high school you're up for` A None, I want to start working (edu_max 0, R+1) · B A short certificate, under a year (1) · C A two-year degree (2) · D A four-year degree (3, I+1) · E As much as it takes (4, I+1)
35 `What matters most about your first job's pay` A Getting paid while I train (paid_training_pref) · B A clear ladder (C+1, E+1) · C The highest ceiling even if it takes longer (I+1, E+1) · D A steady schedule (C+2, routine +1)
36 `Where do you want to spend most of the day` A Outside or on a job site (field, R+2) · B A lab, clinic or hospital (clinic_classroom; I+1, S+1) · C At a desk with good headphones (office; I+1, C+1) · D Moving around a building talking to people (mixed; S+1, E+1) · E A shop, studio or kitchen (workshop_lab; R+1, A+1)
37 `Where could you get to for work` A West County: Ventura, Oxnard, Port Hueneme, Camarillo (region west) · B East County: Thousand Oaks, Simi Valley, Moorpark (east) · C The valley: Santa Paula, Fillmore, Ojai (santa_clara_valley) · D Anywhere in the county (null)
38 `When do you want to start working` A Now · B Within a year · C In 2 to 4 years · D Not sure (`start_horizon`; results copy and the openings filter)
39 `Blood, heights and dirt` A All fine, that's the job (R+1, S+1) · B Dirt and heights fine, no blood (R+2; exclude clinic_classroom from top 3) · C Blood fine, keep me indoors (S+1, I+1) · D I'd rather a clean, quiet place (C+1, I+1; office)
40 `Would you rather have` A The same solid routine every day (C+2, routine +1) · B A different problem every day (I+2, routine -1) · C New people every day (S+1, E+1, routine -1) · D A project you can show off at the end (A+2)

Copy rules: statements are activities a 15-year-old can picture; the five scale labels never change; multiple-choice options are parallel in form; hints name concrete job families.

Version 2 adds Block D (10 skill self-ratings) to reach 50; the data model already stores `quiz_version`.

### 8.3 Scoring

```
interest[d] = mean(Likert answers for d) - 3            // -2..+2 per dimension, Block A
interest[d] += secondary loads from Blocks B and C       // the + values above, scaled by 0.5
user = normalize(clamp(interest, 0, +))                  // negatives floor at 0 before normalizing
for each published career_type with riasec:
  ct = normalize(riasec)
  fit = cosine(user, ct)                                 // 0..1
  if ct.education_level > edu_max: fit *= 0.6            // shown, tagged "With more school"
  if paid_training_pref and ct.paid_training: fit *= 1.15
  if setting_pref and ct.setting == setting_pref: fit *= 1.10
  if routine == +1 and ct.schedule == regular: fit *= 1.05
  if routine == -1 and ct.schedule == shifts: fit *= 1.05
  if excluded_setting and ct.setting == excluded_setting: fit *= 0.5
  if ct.in_demand: fit *= 1.05
rank by fit; top3 = first 3; more = next 3 from industries not in top3 where possible
```

Ties break by `openings_annual desc`. Unit tests: all-R profile returns trades first; `edu_max 0` never places a graduate-level type in the top 3 unless fit > 0.95; identical answers produce identical results; every published career type has a valid `riasec`; the exclusion rule works; scores are reproducible from `answers` alone (regression fixture).

`Why this fits` bullets (two or three per career type): one line per top-two dimension where the type scores 5+ (`You picked hands-on work; electricians spend most of the day building and fixing.`), an education line naming the local institution from the first pathway step, and a pay or openings line only when the data exists.

---

## 9. Employers in results, and featured placement

### 9.1 Matching employers to results

For the taker's top five career types, select employers from `employer_career_types` where `employers.status in (member, basic)` and `published`. If the taker picked a region, prefer employers with a site in it (sort first), but never drop employers with sites countywide. Order: featured card (if any, section 9.2) → members (sorted by number of matching career types desc, then recent news) → basic listings (same sort). Show up to 9; `See all in the directory` links to `/directory?career_type=...`.

### 9.2 The featured slot (paid add-on)

- **Fit gate.** A featured employer appears only when at least one of its `employer_career_types` is in the taker's top five career types. Tested: a featured employer with no overlap is never shown.
- **Label.** The card is `EmployerCard` variant `featured` with the Tag `Featured employer`, exactly that text, first in the employers section, never inside the career type matches, never more than one per result set.
- **Rotation.** When more than one active featured employer qualifies, pick by weighted round robin keyed on the session id (`weight` in `featured_placements`); log `featured_employer_id` on the session so appearances are billable and auditable.
- **Disclosure.** Every results page ends with `Featured employers pay for placement and appear only when they hire for your top career types.` linking to `/about/featured`, which explains the gate in plain words and lists current featured employers.
- **Stats.** Featured employers see appearances, clicks and click-through rate in their dashboard.

### 9.3 Curri

Curri is the founding partner and the first featured placement. To appear in as many result sets as the gate allows, Curri's `employer_career_types` should include every type it hires for: Truck driver (CDL), Delivery and courier driver, Logistics coordinator, Dispatcher, Warehouse operations, Customer support specialist, Sales representative, Account manager, Software developer, Data analyst, Product designer, Digital marketing specialist, Recruiter, Accountant [CONFIRM: with Curri]. With that set, Curri qualifies for the large majority of result profiles. Curri also gets the `Founding partner` line in the hero caption and footer, independent of the quiz.

### 9.4 Why not an unlabeled top result

Most quiz takers are minors. An unlabeled paid result would be an undisclosed ad to children and would end the County conversation on page one. The labeled, fit-gated slot gets Curri in front of nearly every taker and survives a district's review.

### 9.5 School sessions and the law [CONFIRM: attorney review before the County pitch]

California's K-12 student privacy law (SOPIPA) and COPPA restrict targeted advertising on services used for school purposes. Selecting a paid card using a student's quiz answers may be read as targeting. The build includes a switch `FEATURED_IN_SCHOOL_SESSIONS` (sessions with a `school_code`): when `false`, school sessions show the featured card only when it is the sole option that fits by career type, with no answer-level data used beyond the top career types, or not at all, per counsel. Student data is never sold or shared; sessions hold no identifiers; the privacy page says so. Resolve this before `/about/schools` goes live.

---

## 10. Membership, Join, News

### 10.1 Tiers (prices [CONFIRM])

Every tier includes the full directory listing (logo, description, hiring-for career types, website and careers links, profile stats) and placement in quiz results when the employer fits. Tiers differ by news cadence:

| Tier | Posts | Billing |
| --- | --- | --- |
| Annual | 1 post per year | yearly |
| Quarterly | 1 post per quarter (4/yr) | yearly |
| Monthly | 1 post per month (12/yr) | yearly |
| Weekly | 1 post per week (52/yr) | yearly |

**Featured placement add-on**: available on Quarterly and above [CONFIRM], billed monthly or yearly [CONFIRM], one slot per result set shared by rotation (section 9.2). **Public agencies and schools**: free Annual-equivalent listing [CONFIRM]. Unused posts do not roll over.

### 10.2 Join flow

1. `/join`: hero, live stat tiles, four PricingTiers (Monthly marked popular), Callout on the featured add-on, Callout for public agencies, `Already listed? Claim your listing` search, FAQ.
2. `Join at this level` → `/join/checkout?tier=monthly&employer=<slug?>` creates a Stripe Checkout session (subscription mode, the tier Price, optional add-on line item, `client_reference_id = employer slug or new`, customer email). Success URL `/join/welcome?session_id=...`.
3. Webhook `checkout.session.completed`: create or attach `memberships`, set `employers.status = member`, `claimed_at`, create the Supabase user by email if new and send the magic link, create `employer_users` owner. For a claim on an existing basic listing: if the customer's email domain matches `employers.email_domain` (derived from `website`), attach immediately; otherwise create the membership and flag `claim_pending` for admin approval within one business day (the employer can still complete onboarding).
4. `/join/welcome` → onboarding in the dashboard: logo upload (Supabase Storage, 512px, PNG/SVG), summary, description, hiring-for career types (max 10), cities, website and careers URL. `Publish listing`.
5. Webhooks `customer.subscription.updated|deleted`, `invoice.payment_failed`: update `memberships.status`; on `canceled` or unpaid past `grace_until`, set `employers.status = lapsed` (listing shows as basic, posts hidden, placement ended). Email at 14 days before period end and on lapse.

### 10.3 News

- Composer at `/dashboard/posts/new`: title, type, excerpt (auto from body if blank), body (markdown, limited: paragraphs, lists, links), link URL and label, event date and location when type is event. The Callout shows posts remaining this period (`period_key` from the tier). `Publish` is disabled when the quota is used, with the date the next period opens. Members can edit a published post within its period; edits do not consume a new post.
- Moderation: posts go live immediately for members; readers can `Report` (increments `reported_count`; admin sees a queue; 3 reports auto-hides pending review). Admin can hide any post. Employer terms forbid discriminatory language, MLM and unpaid "internship" ads; the composer shows the rule.
- Feed `/news`: NewsCards newest first, filters by type and industry, 24 per page; events hide after their date; posts from lapsed memberships hide.

### 10.4 Dashboard

`/dashboard`: listing status and a `View public profile` link; `Edit listing`; `Posts` (list, remaining this period, `New post`); `Billing` (tier, renewal date, `Manage billing` → Stripe Customer Portal, `Add featured placement`); `Stats` (last 30 days: profile views, results appearances, featured appearances, outbound clicks, post views); `Team` (invite an editor by email).

### 10.5 Admin

`/admin` (Supabase Auth, `ADMIN_EMAILS`): Employers table (search, filters by status and outreach_status, inline edit of outreach fields, CSV export and import), claim-pending queue, Memberships (status from Stripe, link to Stripe), Featured placements (add, pause, weight), News moderation queue, Quiz stats (sessions per day, completion rate, top career types, sessions per school code), School codes (create, deactivate), Inquiries. Nothing fancy: tables, forms, Server Actions.

---

## 11. Track B: the employer sweep (runs in parallel, outside Claude Code)

Goal: 400 employer listings at launch, public and private, each with name, website, industry, sector, size band, cities, a one-sentence summary, a source URL, and a best-guess contact for outreach. This is research, not code; do it in a Claude chat session with web search, one industry at a time, and save to `data/employers-sweep.csv` with the columns in section 7 (`employers` public fields plus `contact_*`, `source`, `source_url`, `priority`).

Sources to work through: EDD's major employers list for Ventura County; the County's and each city's largest-employers tables in their annual financial reports; chamber of commerce member directories (Ventura, Oxnard, Camarillo, Thousand Oaks, Simi Valley, Moorpark, Santa Paula, Fillmore, Ojai, Port Hueneme); Economic Development Collaborative of Ventura County; public sector (County of Ventura departments, the ten cities, school districts, VCCCD, CSUCI, Naval Base Ventura County civilian hiring, Port of Hueneme, Gold Coast Transit, Ventura County Fire and Sheriff); hospitals and health systems; agriculture (Limoneira, Mission Produce, Calavo, Reiter, Driscoll's growers in the county [CONFIRM each]); manufacturing (Haas Automation, Procter & Gamble Oxnard, aerospace suppliers near Camarillo and Moorpark); tech (The Trade Desk, Curri, Amgen, biotech in Thousand Oaks and Camarillo); the top 20 employers in each city by headcount from LinkedIn company pages. Every row needs a `source_url`; no row without one.

Priority for outreach (`priority` 1 to 3): 1 = hires entry-level in volume and has a careers page; 2 = mid-size, hires early-career occasionally; 3 = everyone else. `scripts/import-sweep.ts` upserts by slug, sets `status = basic`, `published = true` for rows with name, website and city, and leaves the rest unpublished with a note in `PROGRESS.md`.

Outreach then runs from the admin table (or exported to the Notion CRM): contacted → interested → member, with `next_followup_at`. The first outreach email offers a free 60-day Monthly membership to the first 25 employers [CONFIRM: offer].

---

## 12. About and the County push

- `/about`: mission in Luke's voice (section 1), how it works for students and for employers (two PathwayStep columns), the founding partner line, who is behind it (VC Careers, with the Startup Ventura connection [CONFIRM: exact wording]), contact.
- `/about/schools`: the pitch to make VC Careers the standard career exploration tool in every Ventura County school. Content: the problem (talent leaves, students choose by accident), what a school gets (a campus link `/s/<code>`, a counselor results view with print packs, aggregate interest data for the campus, zero cost, no student accounts, no PII), what the County and VCOE get (county-wide interest data by district, a direct pipeline from classrooms to local employers, a standard that every campus can adopt in a semester), what we ask (a letter of support, a pilot with 5 campuses in spring, adoption as a VCOE-recommended tool), privacy posture (section 9.5), and two Buttons: `Bring VC Careers to your school` (form → `school_inquiries`) and `Read the County proposal` (`/county-proposal.pdf` [CONFIRM: Luke writes it from this outline]). Named targets, with roles verified at build time: the Ventura County Board of Supervisors, the Ventura County Office of Education, the Workforce Development Board of Ventura County, and each district superintendent [CONFIRM: who to name publicly].
- `/about/featured`: how featured results work, in plain words, with the current list of featured employers.
- `/about/data`: sources, what "median" means, update cadence, and how an employer or school can correct a listing.

---

## 13. SEO, performance, accessibility, privacy

### 13.1 SEO
Unique titles and descriptions from `lib/seo`; canonical URLs; `sitemap.xml` with every career type, employer profile, industry, news post and static page; `robots.txt` disallows `/quiz/results/`, `/dashboard`, `/admin`, `/styleguide`. JSON-LD: `Organization` (site), `Occupation` (career types, `estimatedSalary` only with data), `Organization` with `address` (employer profiles), `JobPosting` is not used (posts are not structured postings), `Event` for event posts, `BreadcrumbList`. Target queries: `careers in Ventura County`, `employers in Ventura County hiring`, `[employer] careers Ventura`, `how to become a [career type] in Ventura County`, `career quiz for high school students Ventura County`.

### 13.2 OG images
`next/og` for career types (navy ground, reverse logo, title, median pay when it exists) and employer profiles (logo on a brand-tint tile, name, `Hiring in Ventura County`). Default elsewhere: the brand OG image.

### 13.3 Performance
LCP under 2.5s on a mid-range phone; CLS under 0.1; content pages under 150 KB JS gzipped (quiz and dashboard have their own chunks). `next/font`, `next/image` with sizes, no third-party scripts except analytics and Stripe on checkout pages.

### 13.4 Analytics events
`quiz_start`, `quiz_block_complete` (block), `quiz_complete` (top slug, has_school_code), `career_type_view`, `employer_view` (slug, from: results | directory | news | featured), `featured_impression` (employer), `featured_click` (employer), `outbound_click` (host, employer), `post_view`, `post_click`, `directory_search` (query length, results), `filter_apply`, `join_view`, `checkout_start` (tier, add-on), `checkout_complete` (tier), `listing_claimed`, `newsletter_subscribe`, `school_inquiry`, `share`. No PII.

### 13.5 Accessibility
WCAG 2.1 AA. Keyboard everything; visible focus ring; `radiogroup` quiz; `aria-pressed` filters; `aria-live` counts; alt on every logo (`{Employer} logo`); 44px targets; `prefers-reduced-motion`; `axe` clean in CI; manual screen reader pass of the quiz, a results page, the directory and the composer before launch.

### 13.6 Privacy
Students: no accounts, no identifiers in quiz sessions, no third-party ad trackers, cookieless analytics preferred, school attribution is a code, not a person. Employers: standard account data, Stripe holds cards, we store no card numbers. Newsletter double opt-in. Plain-language Privacy, Terms and Employer terms (who can post what, refunds, lapse rules) [CONFIRM: attorney review]. CCPA request route via `/contact`.

---

## 14. Build order and acceptance criteria

Each phase is one or more PRs; done means every criterion passes and `PROGRESS.md` is updated. Suggested Claude Code prompts are in quotes.

### Phase 0: Scaffold (half a day)
"Start Phase 0 of SPEC.md: scaffold the Next.js app, Tailwind theme from /brand/tokens.json, fonts, Supabase and Stripe clients (test mode), env example, check scripts, GitHub Actions, and a hello-world Header/Footer with the five-section nav."
Done when: `npm run check` passes; `/` shows the header with the logo and the five sections; CI green; Vercel preview up; `.env.example` complete.

### Phase 1: Design foundation and components (1 to 2 days)
"Start Phase 1: implement the twelve components and layout primitives from /brand (section 4), the type scale utilities, /styleguide with every state, and the no-raw-colors check."
Done when: `/styleguide` matches `/brand/components/*/preview.html` in light theme; focus rings everywhere; axe passes; no hex outside `globals.css`.

### Phase 2: Data (1 day)
"Start Phase 2: migrations, RLS and the employers_public view from section 7; seed script; seed JSON for industries, institutions and the first 20 career types with pathway steps; the sweep importer reading data/employers-sweep.csv (use a 20-row sample until Track B delivers)."
Done when: migrations apply on a fresh project; seed and import are idempotent; seed tests pass (every published career type has riasec, a summary under 160, 3+ steps); every `[CONFIRM]` listed.

### Phase 3: Quiz (2 to 3 days)
"Start Phase 3: lib/quiz (questions v1, scoring, explain, featured gating) with full unit tests; the /quiz flow with blocks and interstitials; saveQuizSession; /quiz/results/[id]; /quiz/careers and /quiz/careers/[slug] with metadata and JSON-LD; school code attribution via /s/[code]."
Done when: scoring and gating tests pass; keyboard-only completion works; refresh keeps progress; results URL opens in a private window and is noindex; the featured card shows only when the gate passes and is labeled; appearances are logged on the session; print works on one page.

### Phase 4: Directory (1 to 2 days)
"Start Phase 4: /directory with URL-driven search and filters, /directory/[slug] profiles (member vs basic), /directory/industries/[slug], the claim-this-listing path into Join, and employer OG images."
Done when: filters round-trip through the URL; `oxnard` and `haas` find Haas Automation; basic listings show the claim Callout; member profiles show description, hiring-for and news; Lighthouse mobile 90+ on a profile.

### Phase 5: Join, billing, dashboard, news (3 days)
"Start Phase 5: /join with PricingTiers from env Price ids, Stripe Checkout and Customer Portal, webhooks with signature verification and fixtures, Supabase Auth magic links for employer users, the claim flow with domain matching and admin approval, /join/welcome onboarding, /dashboard (listing, posts with quotas, billing, stats, team), /news feed and post pages, moderation reports, lapse handling, and the transactional emails."
Done when: a test-mode purchase creates a member and a signed-in owner; a claim with a matching domain attaches instantly and a mismatch lands in the admin queue; the quota blocks a second Monthly post in the same month and reopens next month (tests with frozen time); a canceled subscription lapses to basic after grace and hides posts; webhooks are idempotent on replay; emails send in test; axe passes on the composer.

### Phase 6: Home, About, County pitch, admin (1 to 2 days)
"Start Phase 6: /, /about, /about/schools with the school inquiry form, /about/featured, /about/data, /contact, legal pages, /admin per section 10.5, sitemap, robots, manifest, analytics events, 404."
Done when: home stats are live counts; every page has unique metadata; admin can edit outreach fields and export CSV; school codes create and attribute sessions; the disclosure page lists active featured employers automatically; sitemap validates.

### Phase 7: QA and launch (1 day)
"Start Phase 7: run the launch checklist in SPEC.md section 14."
Checklist: Lighthouse mobile 90+ on `/`, `/quiz`, a results page, `/directory`, a profile, `/news`, `/join`; axe clean; keyboard and screen reader pass on the quiz, results, directory, composer; Stripe live keys and webhook endpoint verified with a real $1 test and refund; every `[CONFIRM]` resolved or hidden; readability check on quiz copy and career type summaries; every employer URL in the sweep returns 200 or is unpublished; domain `venturacountycareers.com` on Vercel with HTTPS and `www` redirect; Search Console and analytics verified; Privacy, Terms and Employer terms reviewed; Curri's featured placement and founding partner line live; `PROGRESS.md` final.

**Phase 2 backlog:** counselor results view and print packs per school code; Spanish; Block D of the quiz (50 questions); employer messaging to quiz takers who opt in; structured openings; Notion CRM sync for outreach; district-level dashboards for the County; API for schools' LMS.

---

## 15. Open items for Luke [CONFIRM]

1. Prices for Annual, Quarterly, Monthly, Weekly and the featured add-on; which tiers can buy the add-on; whether public agencies list free.
2. Curri's terms: founding partner wording, whether the featured placement is billed, logo files and approval, and the full list of career types Curri hires for.
3. Attorney review of the featured-placement disclosure, SOPIPA/COPPA posture for school sessions, Privacy, Terms and Employer terms.
4. Legal name and tax line for the footer and About (VC Careers as a business, the Startup Ventura relationship, EIN or not).
5. Email provider (Resend?) and the notification address for inquiries, claims and reports.
6. Analytics choice (Vercel only, or add Plausible).
7. O*NET Web Services API key for RIASEC seeding.
8. The first 20 career types to seed and the first 25 outreach targets from the sweep.
9. Who writes the County proposal PDF from the section 12 outline, and who to name publicly on `/about/schools`.
10. The launch offer for the first 25 members (free 60 days Monthly?).
