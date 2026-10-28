-- vccareer.com schema, part 1: extensions and enum types (SPEC section 7).
--
-- Supabase installs extensions into the `extensions` schema. The schema exists on every Supabase
-- project; creating it here (if missing) lets the same file apply on the PGlite test bootstrap.
-- Objects that use pg_trgm reference it schema-qualified (extensions.gin_trgm_ops,
-- extensions.word_similarity) so they work whatever the caller's search_path is.

create schema if not exists extensions;

-- Trigram matching for employer search (SPEC section 5, "Search").
create extension if not exists pg_trgm with schema extensions;

-- gen_random_uuid() is built into Postgres 13+, so pgcrypto is not needed.

-- ---------------------------------------------------------------------------------------------
-- Enums. Values are exactly the ones listed in SPEC section 7.
-- ---------------------------------------------------------------------------------------------

-- career_types.education_level: typical entry-level education.
create type public.education_level as enum ('high_school', 'certificate', 'associate', 'bachelor', 'graduate');

-- career_types.setting. Named career_setting because "setting" reads like a keyword in SQL.
create type public.career_setting as enum ('field', 'workshop_lab', 'clinic_classroom', 'office', 'mixed');

-- career_types.schedule.
create type public.career_schedule as enum ('regular', 'shifts', 'seasonal');

-- employers.region[] and quiz_sessions.region. Declared in the same order as REGIONS in lib/geo.ts
-- so that ordering by the enum matches regionsForCities().
create type public.region as enum ('west', 'east', 'santa_clara_valley');

create type public.employer_sector as enum ('private', 'public', 'nonprofit');

create type public.size_band as enum ('1-49', '50-249', '250-999', '1000+');

create type public.employer_status as enum ('basic', 'member', 'lapsed', 'hidden');

-- Admin-only outreach pipeline (SPEC section 7 and 11).
create type public.outreach_status as enum ('not_contacted', 'contacted', 'interested', 'declined', 'member');

create type public.institution_type as enum (
  'community_college',
  'university',
  'apprenticeship',
  'training_provider',
  'high_school_program',
  'adult_school'
);

create type public.employer_user_role as enum ('owner', 'editor');

create type public.membership_tier as enum ('annual', 'quarterly', 'monthly', 'weekly');

create type public.membership_status as enum ('trialing', 'active', 'past_due', 'canceled', 'lapsed');

create type public.featured_status as enum ('active', 'paused', 'ended');

create type public.news_type as enum ('opening', 'update', 'event');

create type public.news_status as enum ('draft', 'published', 'hidden');

create type public.audience as enum ('high_school', 'college', 'early_career', 'parent_counselor', 'employer');

-- Addition (not in SPEC section 7): the kinds of raw employer_events rows that roll up into
-- employer_stats_daily. Mirrors the analytics events in SPEC section 13.4 that belong to an employer.
create type public.employer_event_kind as enum (
  'profile_view',
  'results_appearance',
  'featured_appearance',
  'featured_click',
  'outbound_click',
  'post_view',
  'post_click'
);
