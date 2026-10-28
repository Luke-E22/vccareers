-- vccareer.com schema, part 4: the employers_public view, grants and row level security
-- (SPEC section 7, "RLS").
--
-- Model
-- * anon (students, the public) and authenticated (employer users) read published public data.
-- * Employer users (authenticated with an accepted employer_users row, see is_employer_user) read
--   and update their own listing's public profile columns, manage their own
--   employer_career_types and news_posts, and read their memberships, featured_placements and
--   employer_stats_daily.
-- * Admin works through the service role, which has BYPASSRLS. Everything else is denied.
--
-- Supabase's default privileges grant ALL on new tables, views and functions in public to anon
-- and authenticated (TRUNCATE included, which RLS does not cover). This file starts by revoking
-- all of it and then grants back exactly what each role needs. A later migration that adds a
-- table must do the same: enable RLS, revoke all from anon and authenticated, then grant.

-- ---------------------------------------------------------------------------------------------
-- employers_public: the only employer shape anon should use.
-- Excludes outreach fields (outreach_status, contact_*, last_contacted_at, next_followup_at,
-- outreach_notes, priority), email_domain, the claim fields (claim_pending,
-- claim_requested_email) and the internal search columns. security_invoker = true means the
-- caller's column grants and RLS on employers apply, so the view cannot widen access; the WHERE
-- clause keeps its meaning ("what the public sees") even for the service role.
-- ---------------------------------------------------------------------------------------------

create view public.employers_public
with (security_invoker = true)
as
select
  e.id,
  e.created_at,
  e.updated_at,
  e.slug,
  e.name,
  e.website,
  e.careers_url,
  e.industry_id,
  e.sector,
  e.size,
  e.hq_city,
  e.cities,
  e.region,
  e.summary,
  e.description,
  e.logo_url,
  e.status,
  e.claimed_at,
  e.source,
  e.source_url,
  e.published
from public.employers as e
where e.published and e.status <> 'hidden';

comment on view public.employers_public is
  'Public employer columns only (no outreach, contact, email_domain or claim fields). security_invoker; published, non-hidden rows.';

-- ---------------------------------------------------------------------------------------------
-- Baseline: revoke everything from the client roles, keep the service role whole.
-- ---------------------------------------------------------------------------------------------

grant usage on schema public to anon, authenticated, service_role;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------------------------
-- Row level security on every table
-- ---------------------------------------------------------------------------------------------

alter table public.industries enable row level security;
alter table public.institutions enable row level security;
alter table public.career_types enable row level security;
alter table public.pathway_steps enable row level security;
alter table public.employers enable row level security;
alter table public.employer_career_types enable row level security;
alter table public.employer_users enable row level security;
alter table public.memberships enable row level security;
alter table public.featured_placements enable row level security;
alter table public.news_posts enable row level security;
alter table public.quiz_sessions enable row level security;
alter table public.school_codes enable row level security;
alter table public.subscribers enable row level security;
alter table public.school_inquiries enable row level security;
alter table public.contact_messages enable row level security;
alter table public.employer_inquiries enable row level security;
alter table public.employer_stats_daily enable row level security;
alter table public.employer_events enable row level security;
alter table public.stripe_events enable row level security;
alter table public.rate_limits enable row level security;

-- ---------------------------------------------------------------------------------------------
-- industries, institutions: public reference data (neither table has a published column)
-- ---------------------------------------------------------------------------------------------

grant select on public.industries to anon, authenticated;
create policy industries_select_all on public.industries
  for select to anon, authenticated
  using (true);

grant select on public.institutions to anon, authenticated;
create policy institutions_select_all on public.institutions
  for select to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------------------------
-- career_types, pathway_steps: published only
-- ---------------------------------------------------------------------------------------------

grant select on public.career_types to anon, authenticated;
create policy career_types_select_published on public.career_types
  for select to anon, authenticated
  using (published);

grant select on public.pathway_steps to anon, authenticated;
create policy pathway_steps_select_published on public.pathway_steps
  for select to anon, authenticated
  using (exists (
    select 1 from public.career_types as ct
    where ct.id = pathway_steps.career_type_id and ct.published
  ));

-- ---------------------------------------------------------------------------------------------
-- employers: column grants + RLS. Neither the table nor employers_public exposes outreach,
-- contact, email_domain or claim columns to anon or authenticated. search_text and
-- search_vector are granted because search_employers() is SECURITY INVOKER and reads them; they
-- hold only public words (name, industry, career titles, cities).
-- ---------------------------------------------------------------------------------------------

grant select (
  id, created_at, updated_at, slug, name, website, careers_url, industry_id, sector, size,
  hq_city, cities, region, summary, description, logo_url, status, claimed_at, source,
  source_url, published, search_text, search_vector
) on public.employers to anon, authenticated;

-- Employer users edit only the public profile columns. status, published, slug, name, outreach
-- and claim fields stay with admin (service role). region and the search columns are rewritten
-- by the employers_derive trigger.
grant update (
  summary, description, logo_url, website, careers_url, cities, hq_city, industry_id, size
) on public.employers to authenticated;

create policy employers_select_public on public.employers
  for select to anon, authenticated
  using (published and status <> 'hidden');

create policy employers_select_own on public.employers
  for select to authenticated
  using (public.is_employer_user(id));

create policy employers_update_own on public.employers
  for update to authenticated
  using (public.is_employer_user(id))
  with check (public.is_employer_user(id));

grant select on public.employers_public to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- employer_career_types: public for published, non-hidden employers; employer users manage own
-- ---------------------------------------------------------------------------------------------

grant select on public.employer_career_types to anon, authenticated;
grant insert (employer_id, career_type_id, note) on public.employer_career_types to authenticated;
grant update (career_type_id, note) on public.employer_career_types to authenticated;
grant delete on public.employer_career_types to authenticated;

create policy employer_career_types_select_public on public.employer_career_types
  for select to anon, authenticated
  using (exists (
    select 1 from public.employers as e
    where e.id = employer_career_types.employer_id and e.published and e.status <> 'hidden'
  ));

create policy employer_career_types_select_own on public.employer_career_types
  for select to authenticated
  using (public.is_employer_user(employer_id));

create policy employer_career_types_insert_own on public.employer_career_types
  for insert to authenticated
  with check (public.is_employer_user(employer_id));

create policy employer_career_types_update_own on public.employer_career_types
  for update to authenticated
  using (public.is_employer_user(employer_id))
  with check (public.is_employer_user(employer_id));

create policy employer_career_types_delete_own on public.employer_career_types
  for delete to authenticated
  using (public.is_employer_user(employer_id));

-- ---------------------------------------------------------------------------------------------
-- employer_users: a user sees their own rows and their teammates' rows (dashboard Team tab).
-- Invitations and acceptance go through the service role.
-- ---------------------------------------------------------------------------------------------

grant select on public.employer_users to authenticated;

create policy employer_users_select_own on public.employer_users
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_employer_user(employer_id));

-- ---------------------------------------------------------------------------------------------
-- memberships, featured_placements, employer_stats_daily: employer users read their own
-- ---------------------------------------------------------------------------------------------

grant select on public.memberships to authenticated;
create policy memberships_select_own on public.memberships
  for select to authenticated
  using (public.is_employer_user(employer_id));

grant select on public.featured_placements to authenticated;
create policy featured_placements_select_own on public.featured_placements
  for select to authenticated
  using (public.is_employer_user(employer_id));

grant select on public.employer_stats_daily to authenticated;
create policy employer_stats_daily_select_own on public.employer_stats_daily
  for select to authenticated
  using (public.is_employer_user(employer_id));

-- ---------------------------------------------------------------------------------------------
-- news_posts: public when published, published_at has passed, the employer is public and its
-- membership is active, trialing or in grace. Employer users manage their own posts; the
-- news_posts_guard trigger stops them hiding or unhiding posts, and column grants keep
-- reported_count and employer_id (on update) out of reach.
-- ---------------------------------------------------------------------------------------------

grant select on public.news_posts to anon, authenticated;
grant insert (
  employer_id, slug, type, title, excerpt, body, link_url, link_label, event_starts_at,
  event_location, status, published_at, period_key
) on public.news_posts to authenticated;
grant update (
  slug, type, title, excerpt, body, link_url, link_label, event_starts_at, event_location,
  status, published_at, period_key
) on public.news_posts to authenticated;
grant delete on public.news_posts to authenticated;

create policy news_posts_select_public on public.news_posts
  for select to anon, authenticated
  using (
    status = 'published'
    and published_at <= now()
    and public.employer_has_active_membership(employer_id)
    and exists (
      select 1 from public.employers as e
      where e.id = news_posts.employer_id and e.published and e.status <> 'hidden'
    )
  );

create policy news_posts_select_own on public.news_posts
  for select to authenticated
  using (public.is_employer_user(employer_id));

create policy news_posts_insert_own on public.news_posts
  for insert to authenticated
  with check (public.is_employer_user(employer_id));

create policy news_posts_update_own on public.news_posts
  for update to authenticated
  using (public.is_employer_user(employer_id))
  with check (public.is_employer_user(employer_id));

-- A post hidden by moderation stays as a record for admin; the employer cannot delete it.
create policy news_posts_delete_own on public.news_posts
  for delete to authenticated
  using (public.is_employer_user(employer_id) and status <> 'hidden');

-- ---------------------------------------------------------------------------------------------
-- quiz_sessions: no table access for anon or authenticated. Inserts come from a Server Action
-- with the service role; reads go through get_quiz_session(p_id).
-- ---------------------------------------------------------------------------------------------

-- (RLS enabled above, no grants, no policies.)

-- ---------------------------------------------------------------------------------------------
-- school_codes: active codes, public columns only (no contact_name, contact_email)
-- ---------------------------------------------------------------------------------------------

grant select (code, school_name, district, active) on public.school_codes to anon, authenticated;
create policy school_codes_select_active on public.school_codes
  for select to anon, authenticated
  using (active);

-- ---------------------------------------------------------------------------------------------
-- Service role only (RLS enabled, no grants to anon or authenticated, no policies):
-- subscribers, school_inquiries, contact_messages, employer_inquiries, employer_events,
-- stripe_events, rate_limits, quiz_sessions.
-- ---------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------
-- Functions. Postgres grants EXECUTE to PUBLIC by default and Supabase adds anon and
-- authenticated through default privileges, so service-role utilities are revoked explicitly.
-- Functions that policies, check constraints or the client call are granted explicitly.
-- ---------------------------------------------------------------------------------------------

revoke execute on function public.rollup_employer_stats(date, date) from public, anon, authenticated;
revoke execute on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;

-- Trigger functions cannot be called directly; revoked for tidiness (triggers still fire).
revoke execute on function
  public.set_updated_at(),
  public.employers_derive(),
  public.employer_career_types_refresh_search(),
  public.industries_refresh_search(),
  public.career_types_refresh_search(),
  public.enforce_employer_career_type_limit(),
  public.memberships_set_grace_until(),
  public.subscribers_normalize_email(),
  public.news_posts_guard()
from public, anon, authenticated;

grant execute on function
  public.search_employers(text, jsonb),
  public.get_quiz_session(uuid),
  public.is_employer_user(uuid),
  public.employer_has_active_membership(uuid),
  public.employer_logo_path_allowed(text),
  public.county_city_regions(),
  public.region_for_city(text),
  public.regions_for_cities(text[]),
  public.is_slug(text),
  public.is_valid_riasec(jsonb)
to anon, authenticated;
