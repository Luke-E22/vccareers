-- vccareer.com schema, part 2: tables, constraints and indexes (SPEC section 7).
--
-- Conventions
-- * Every table has id uuid primary key default gen_random_uuid(), created_at and updated_at,
--   with updated_at kept current by public.set_updated_at(). Two tables use a natural key instead
--   of a uuid, noted where they are defined (stripe_events, rate_limits).
-- * Slugs are unique and lowercase-kebab.
-- * Lengths that SPEC states as "under N" are enforced as char_length(...) < N.
-- * Columns marked "Addition" are not in SPEC section 7; each says which later phase needs it.
-- * Grants, RLS and policies live in 20261027000400_rls.sql. Triggers that derive data live in
--   20261027000300_functions.sql.

-- ---------------------------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Lowercase kebab slug: a-z, 0-9 and single hyphens.
create function public.is_slug(p text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p ~ '^[a-z0-9]+(-[a-z0-9]+)*$';
$$;

-- RIASEC vector from O*NET Interests: an object with exactly the keys r, i, a, s, e, c, each a
-- number from 0 to 7 (SPEC section 7). O*NET publishes the OI scale as 1 to 7; 0 is allowed so a
-- hand-normalized vector still validates.
create function public.is_valid_riasec(p jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select jsonb_typeof(p) = 'object'
    and (select count(*) from jsonb_object_keys(p)) = 6
    and p ?& array['r', 'i', 'a', 's', 'e', 'c']
    and not exists (
      select 1
      from jsonb_each(p) as kv(k, v)
      where jsonb_typeof(kv.v) <> 'number' or (kv.v)::numeric < 0 or (kv.v)::numeric > 7
    );
$$;

-- ---------------------------------------------------------------------------------------------
-- industries
-- ---------------------------------------------------------------------------------------------

create table public.industries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  name text not null,
  description text,
  icon text, -- lucide-react icon name
  sort_order integer not null default 0
);

-- ---------------------------------------------------------------------------------------------
-- institutions
-- ---------------------------------------------------------------------------------------------

create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  name text not null,
  type public.institution_type not null,
  city text,
  url text,
  -- Addition (Phase 2 seed, data/README.md): where the institution's name and type were verified.
  source_url text
);

-- ---------------------------------------------------------------------------------------------
-- career_types: the quiz's output vocabulary
-- ---------------------------------------------------------------------------------------------

create table public.career_types (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  title text not null,
  industry_id uuid references public.industries (id) on delete restrict,
  summary text check (char_length(summary) < 160),
  description text, -- markdown
  day_in_life text[] not null default '{}',
  skills text[] not null default '{}',
  onet_codes text[] not null default '{}',
  riasec jsonb check (riasec is null or public.is_valid_riasec(riasec)),
  -- Addition (Phase 2 seed, data/README.md): the O*NET release and code the riasec values came from.
  riasec_source text,
  education_level public.education_level,
  training_years_min numeric(4, 1) check (training_years_min >= 0),
  training_years_max numeric(4, 1) check (training_years_max >= 0),
  paid_training boolean not null default false,
  setting public.career_setting,
  schedule public.career_schedule,
  median_pay_annual integer check (median_pay_annual > 0),
  entry_pay_annual integer check (entry_pay_annual > 0),
  pay_source text,
  pay_as_of date,
  openings_annual integer check (openings_annual >= 0),
  openings_source text,
  -- Addition (Phase 2 seed): base date of the projection behind openings_annual.
  openings_as_of date,
  in_demand boolean not null default false,
  -- Addition (Phase 2 seed): the numbers behind in_demand, so the flag is explainable.
  in_demand_basis text,
  related_slugs text[] not null default '{}',
  published boolean not null default false,
  constraint career_types_training_years_order
    check (training_years_min is null or training_years_max is null or training_years_min <= training_years_max),
  -- A number carries a source and an as-of date or is null (CLAUDE.md).
  constraint career_types_pay_sourced
    check ((median_pay_annual is null and entry_pay_annual is null) or (pay_source is not null and pay_as_of is not null)),
  constraint career_types_openings_sourced
    check (openings_annual is null or (openings_source is not null and openings_as_of is not null)),
  -- The quiz scores only published types, so a published type needs a riasec vector and a
  -- summary (SPEC 8.3 "every published career type has a valid riasec").
  constraint career_types_published_complete
    check (not published or (riasec is not null and summary is not null))
);

create index career_types_industry_id_idx on public.career_types (industry_id);

-- ---------------------------------------------------------------------------------------------
-- pathway_steps
-- ---------------------------------------------------------------------------------------------

create table public.pathway_steps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  career_type_id uuid not null references public.career_types (id) on delete cascade,
  position integer not null check (position >= 1),
  title text not null,
  body text,
  duration_text text,
  cost_text text,
  institution_id uuid references public.institutions (id) on delete set null,
  url text,
  -- Addition (Phase 2 seed, data/README.md): where duration, cost or the program name were verified.
  source_url text,
  -- Addition: one step per position, so the seed can upsert on (career_type_id, position).
  constraint pathway_steps_career_type_id_position_key unique (career_type_id, position)
);

create index pathway_steps_institution_id_idx on public.pathway_steps (institution_id);

-- ---------------------------------------------------------------------------------------------
-- employers
-- ---------------------------------------------------------------------------------------------

create table public.employers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  name text not null,
  website text,
  careers_url text,
  industry_id uuid references public.industries (id) on delete set null,
  sector public.employer_sector,
  size public.size_band,
  hq_city text, -- may be outside the county
  cities text[] not null default '{}', -- Ventura County cities with a site, canonical names from lib/geo.ts
  -- Derived from cities by the employers_derive trigger (20261027000300_functions.sql); any value
  -- written here is replaced.
  region public.region[] not null default '{}',
  summary text check (char_length(summary) < 160),
  description text, -- markdown, shown for members only
  logo_url text,
  status public.employer_status not null default 'basic',
  claimed_at timestamptz,
  email_domain text, -- for claim verification; never public
  source text, -- sweep source
  source_url text,
  published boolean not null default false,

  -- Outreach fields: admin only, never selectable by anon or employer users (SPEC section 7).
  outreach_status public.outreach_status not null default 'not_contacted',
  contact_name text,
  contact_title text,
  contact_email text,
  contact_phone text,
  last_contacted_at timestamptz,
  next_followup_at timestamptz,
  outreach_notes text,
  priority integer check (priority between 1 and 3),

  -- Addition (Phase 5 claim flow, SPEC 10.2 step 3): a claim whose email domain did not match
  -- email_domain waits for admin approval. Admin only.
  claim_pending boolean not null default false,
  claim_requested_email text,

  -- Addition (Phase 4 search): denormalized text of name, industry name, career type titles,
  -- cities and hq_city, kept current by triggers, so search_employers() can use one trigram index
  -- and one full-text index instead of matching across four tables. Not part of employers_public.
  search_text text not null default '',
  search_vector tsvector not null default ''::tsvector
);

create index employers_industry_id_idx on public.employers (industry_id);
create index employers_status_published_idx on public.employers (status, published);
create index employers_region_idx on public.employers using gin (region);
create index employers_cities_idx on public.employers using gin (cities);
create index employers_name_trgm_idx on public.employers using gin (name extensions.gin_trgm_ops);
create index employers_search_text_trgm_idx on public.employers using gin (search_text extensions.gin_trgm_ops);
create index employers_search_vector_idx on public.employers using gin (search_vector);

-- Trigram indexes on the other searchable names (directory filters, admin lookups).
create index industries_name_trgm_idx on public.industries using gin (name extensions.gin_trgm_ops);
create index career_types_title_trgm_idx on public.career_types using gin (title extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------------------------
-- employer_career_types: who hires for what (max 10 per employer, trigger in part 3)
-- ---------------------------------------------------------------------------------------------

create table public.employer_career_types (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  career_type_id uuid not null references public.career_types (id) on delete cascade,
  note text, -- e.g. "hires new grads from Ventura College"
  -- Addition (Phase 2 seed, data/employer-career-types.csv): where the hiring fact was verified.
  source_url text,
  -- Addition: an employer lists a career type once.
  constraint employer_career_types_employer_id_career_type_id_key unique (employer_id, career_type_id)
);

create index employer_career_types_career_type_id_idx on public.employer_career_types (career_type_id);

-- ---------------------------------------------------------------------------------------------
-- employer_users: Supabase Auth users who manage an employer listing
-- ---------------------------------------------------------------------------------------------

create table public.employer_users (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.employer_user_role not null default 'editor',
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint employer_users_employer_id_user_id_key unique (employer_id, user_id)
);

create index employer_users_user_id_idx on public.employer_users (user_id);

-- ---------------------------------------------------------------------------------------------
-- memberships (driven by Stripe webhooks)
-- ---------------------------------------------------------------------------------------------

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  tier public.membership_tier not null,
  stripe_customer_id text,
  -- Addition: unique, so webhook handlers can upsert on it.
  stripe_subscription_id text unique,
  status public.membership_status not null,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at timestamptz,
  grace_until timestamptz -- current_period_end + 14 days, set by trigger when left null
);

create index memberships_employer_id_idx on public.memberships (employer_id);

-- ---------------------------------------------------------------------------------------------
-- featured_placements (SPEC section 9.2)
-- ---------------------------------------------------------------------------------------------

create table public.featured_placements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  stripe_subscription_item_id text unique,
  status public.featured_status not null default 'active',
  starts_at timestamptz,
  ends_at timestamptz,
  weight integer not null default 1 check (weight >= 1),
  notes text -- Curri's seed row: 'Founding partner' [CONFIRM: term and whether billed]
);

create index featured_placements_employer_id_idx on public.featured_placements (employer_id);

-- ---------------------------------------------------------------------------------------------
-- news_posts (SPEC section 10.3)
-- ---------------------------------------------------------------------------------------------

create table public.news_posts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  slug text not null unique check (public.is_slug(slug)),
  type public.news_type not null,
  title text not null check (char_length(title) < 80),
  excerpt text check (char_length(excerpt) < 160), -- plain text
  body text not null default '', -- markdown, no HTML
  link_url text,
  link_label text,
  event_starts_at timestamptz,
  event_location text,
  status public.news_status not null default 'draft',
  published_at timestamptz,
  period_key text, -- e.g. 2026-W44, 2026-11, 2026-Q4, 2026; set at publish from the tier
  reported_count integer not null default 0 check (reported_count >= 0),
  constraint news_posts_published_has_date check (status <> 'published' or published_at is not null)
);

create index news_posts_employer_id_idx on public.news_posts (employer_id);
create index news_posts_feed_idx on public.news_posts (status, published_at desc);

-- Addition: period_key "enforces the quota" (SPEC section 7). Every tier allows one post per period
-- (SPEC 10.1), so one post per employer per period_key. Drafts have no period_key yet. A post
-- hidden by moderation keeps its period_key, so it still counts [CONFIRM: does a hidden post use up
-- the period's post?]. Deleting a published post frees the period; Phase 5 should decide whether
-- employers may delete published posts.
create unique index news_posts_one_per_period_idx
  on public.news_posts (employer_id, period_key)
  where period_key is not null;

-- ---------------------------------------------------------------------------------------------
-- quiz_sessions: no IP, no user agent, no email (SPEC section 7 and 13.6)
-- ---------------------------------------------------------------------------------------------

create table public.quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  quiz_version integer not null check (quiz_version >= 1),
  answers jsonb not null,
  scores jsonb not null, -- interest vector, practical signals
  result_slugs text[] not null default '{}', -- top 3 + 3 more
  featured_employer_id uuid references public.employers (id) on delete set null,
  employer_slugs_shown text[] not null default '{}',
  -- Not a foreign key: a mistyped or retired code must never make the insert fail (SPEC 8.1).
  school_code text,
  region public.region,
  current_status text -- Q33: in high school, in college or trade school, working, between things
);

create index quiz_sessions_created_at_idx on public.quiz_sessions (created_at);
create index quiz_sessions_school_code_idx on public.quiz_sessions (school_code) where school_code is not null;

-- ---------------------------------------------------------------------------------------------
-- school_codes
-- ---------------------------------------------------------------------------------------------

create table public.school_codes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  code text not null unique check (public.is_slug(code)), -- e.g. oxnard-high
  school_name text not null,
  district text,
  contact_name text, -- admin only
  contact_email text, -- admin only
  active boolean not null default true
);

-- ---------------------------------------------------------------------------------------------
-- subscribers (newsletter, double opt-in)
-- ---------------------------------------------------------------------------------------------

create table public.subscribers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text not null unique check (email = lower(btrim(email))), -- lowercased by trigger
  zip text,
  audience public.audience,
  source text,
  consent_at timestamptz,
  confirmed boolean not null default false,
  unsubscribed_at timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- Inquiry inboxes (service role only)
-- ---------------------------------------------------------------------------------------------

create table public.school_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  organization text,
  role text,
  email text not null,
  message text not null
);

create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  organization text,
  role text,
  email text not null,
  message text not null
);

create table public.employer_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  organization text,
  role text,
  email text not null,
  message text not null
);

-- ---------------------------------------------------------------------------------------------
-- employer_stats_daily (rolled up from employer_events by public.rollup_employer_stats)
-- ---------------------------------------------------------------------------------------------

create table public.employer_stats_daily (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  date date not null,
  profile_views integer not null default 0,
  results_appearances integer not null default 0,
  featured_appearances integer not null default 0,
  outbound_clicks integer not null default 0,
  post_views integer not null default 0,
  -- Addition (Phase 5 dashboard, SPEC 9.2 "Stats"): featured clicks for click-through rate, and
  -- post clicks, so every employer_event_kind has a column.
  featured_clicks integer not null default 0,
  post_clicks integer not null default 0,
  constraint employer_stats_daily_employer_id_date_key unique (employer_id, date)
);

-- ---------------------------------------------------------------------------------------------
-- Addition: employer_events, the raw input for employer_stats_daily. No PII: no IP, no user
-- agent, no session id. Written by the service role from route handlers.
-- ---------------------------------------------------------------------------------------------

create table public.employer_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  employer_id uuid not null references public.employers (id) on delete cascade,
  kind public.employer_event_kind not null,
  news_post_id uuid references public.news_posts (id) on delete set null
);

create index employer_events_employer_id_created_at_idx on public.employer_events (employer_id, created_at);
create index employer_events_created_at_idx on public.employer_events (created_at);

-- ---------------------------------------------------------------------------------------------
-- Addition: stripe_events, for webhook idempotency (Phase 5 "webhooks are idempotent on replay").
-- The primary key is the Stripe event id (evt_...), not a uuid: insert ... on conflict do nothing
-- tells the handler whether it has seen the event.
-- ---------------------------------------------------------------------------------------------

create table public.stripe_events (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- Addition: rate_limits, fixed-window counters for form rate limiting (SPEC 5 "Forms"). The key is
-- a form name plus a hash, never a raw IP or email. Natural primary key, no uuid. Use
-- public.rate_limit_hit() rather than writing rows directly.
-- ---------------------------------------------------------------------------------------------

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (key, window_start)
);

-- ---------------------------------------------------------------------------------------------
-- updated_at triggers on every table
-- ---------------------------------------------------------------------------------------------

create trigger set_updated_at before update on public.industries for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.institutions for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.career_types for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.pathway_steps for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employers for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employer_career_types for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employer_users for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.memberships for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.featured_placements for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.news_posts for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.quiz_sessions for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.school_codes for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.subscribers for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.school_inquiries for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.contact_messages for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employer_inquiries for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employer_stats_daily for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.employer_events for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.stripe_events for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.rate_limits for each row execute function public.set_updated_at();
