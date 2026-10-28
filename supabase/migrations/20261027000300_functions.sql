-- vccareer.com schema, part 3: functions and triggers.
--
-- * Geography: the city-to-region mapping. It must match CITY_REGION in lib/geo.ts exactly;
--   supabase/tests/geo-parity.test.ts compares the two for every city.
-- * Derived data: employers.region and the search columns, the max-10 career types rule,
--   memberships.grace_until, lowercase subscriber emails.
-- * Guards: what employer users may not do to news_posts.
-- * SECURITY DEFINER helpers used by RLS policies (part 4): is_employer_user,
--   employer_has_active_membership, employer_logo_path_allowed.
-- * RPCs: get_quiz_session, search_employers, plus service-role utilities rollup_employer_stats
--   and rate_limit_hit.
--
-- Every SECURITY DEFINER function sets search_path = public, pg_temp and schema-qualifies
-- everything else (auth.uid(), extensions.*).

-- ---------------------------------------------------------------------------------------------
-- Geography (lib/geo.ts)
-- ---------------------------------------------------------------------------------------------

-- Every known Ventura County place name (lowercase) and its region. Keep in the same order as
-- CITY_REGION in lib/geo.ts.
create function public.county_city_regions()
returns table (city text, region public.region)
language sql
immutable
set search_path = public, pg_temp
as $$
  values
    ('ventura', 'west'::public.region),
    ('san buenaventura', 'west'),
    ('oxnard', 'west'),
    ('port hueneme', 'west'),
    ('camarillo', 'west'),
    ('saticoy', 'west'),
    ('el rio', 'west'),
    ('somis', 'west'),
    ('point mugu', 'west'),
    ('channel islands beach', 'west'),
    ('thousand oaks', 'east'),
    ('newbury park', 'east'),
    ('westlake village', 'east'),
    ('oak park', 'east'),
    ('simi valley', 'east'),
    ('moorpark', 'east'),
    ('santa rosa valley', 'east'),
    ('bell canyon', 'east'),
    ('santa paula', 'santa_clara_valley'),
    ('fillmore', 'santa_clara_valley'),
    ('piru', 'santa_clara_valley'),
    ('ojai', 'santa_clara_valley'),
    ('oak view', 'santa_clara_valley'),
    ('meiners oaks', 'santa_clara_valley')
$$;

-- regionForCity() in lib/geo.ts: trim, lowercase, look up; unknown places return null.
create function public.region_for_city(p_city text)
returns public.region
language sql
immutable
set search_path = public, pg_temp
as $$
  select m.region from public.county_city_regions() as m where m.city = lower(btrim(p_city));
$$;

-- regionsForCities() in lib/geo.ts: distinct regions in enum order (west, east, santa_clara_valley);
-- unknown places are ignored.
create function public.regions_for_cities(p_cities text[])
returns public.region[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct r order by r), '{}'::public.region[])
  from (select public.region_for_city(c) as r from unnest(coalesce(p_cities, '{}'::text[])) as c) as s
  where r is not null;
$$;

-- ---------------------------------------------------------------------------------------------
-- employers: derived region and search columns
-- ---------------------------------------------------------------------------------------------

-- Runs as the owner so the search document is the same whoever writes the row (an employer user
-- cannot see unpublished career types, the service role can).
create function public.employers_derive()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_industry text;
  v_careers text;
  v_places text;
begin
  new.region := public.regions_for_cities(new.cities);

  select i.name into v_industry from public.industries as i where i.id = new.industry_id;

  select string_agg(ct.title, ' ' order by ct.title)
    into v_careers
    from public.employer_career_types as ect
    join public.career_types as ct on ct.id = ect.career_type_id
   where ect.employer_id = new.id;

  v_places := concat_ws(' ', array_to_string(new.cities, ' '), new.hq_city);

  new.search_text := lower(concat_ws(' ', new.name, v_industry, v_careers, v_places));
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.name, '')), 'A')
    || setweight(to_tsvector('english', concat_ws(' ', v_industry, v_careers)), 'B')
    || setweight(to_tsvector('simple', coalesce(v_places, '')), 'C');
  return new;
end;
$$;

create trigger employers_derive
  before insert or update on public.employers
  for each row execute function public.employers_derive();

-- Touching search_text re-runs employers_derive, which rebuilds it from the current joins.
create function public.employer_career_types_refresh_search()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and new.employer_id = old.employer_id
     and new.career_type_id = old.career_type_id then
    return null; -- a note-only change does not affect search
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    update public.employers set search_text = '' where id = old.employer_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.employers set search_text = '' where id = new.employer_id;
  end if;
  return null;
end;
$$;

create trigger employer_career_types_refresh_search
  after insert or update or delete on public.employer_career_types
  for each row execute function public.employer_career_types_refresh_search();

create function public.industries_refresh_search()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.employers set search_text = '' where industry_id = new.id;
  return null;
end;
$$;

create trigger industries_refresh_search
  after update of name on public.industries
  for each row when (new.name is distinct from old.name)
  execute function public.industries_refresh_search();

create function public.career_types_refresh_search()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.employers
     set search_text = ''
   where id in (select ect.employer_id from public.employer_career_types as ect where ect.career_type_id = new.id);
  return null;
end;
$$;

create trigger career_types_refresh_search
  after update of title on public.career_types
  for each row when (new.title is distinct from old.title)
  execute function public.career_types_refresh_search();

-- ---------------------------------------------------------------------------------------------
-- employer_career_types: max 10 per employer (SPEC section 7)
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER so the count includes rows the writer cannot see. The advisory lock serializes
-- concurrent inserts for one employer so two sessions cannot both add the tenth row.
-- The cap binds employer users (role authenticated, the dashboard). Admin writes through the
-- service role or plain SQL may exceed it, e.g. the founding partner list in SPEC 9.3.
create function public.enforce_employer_career_type_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if tg_op = 'UPDATE' and new.employer_id = old.employer_id then
    return new;
  end if;
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('employer_career_types:' || new.employer_id::text, 0));
  select count(*) into v_count from public.employer_career_types where employer_id = new.employer_id;
  if v_count >= 10 then
    raise exception 'An employer can list at most 10 career types'
      using errcode = 'check_violation', hint = 'Remove one before adding another.';
  end if;
  return new;
end;
$$;

create trigger employer_career_types_limit
  before insert or update of employer_id on public.employer_career_types
  for each row execute function public.enforce_employer_career_type_limit();

-- ---------------------------------------------------------------------------------------------
-- memberships.grace_until = current_period_end + 14 days (SPEC section 7)
-- ---------------------------------------------------------------------------------------------

-- Fills grace_until when it is left null on insert, and moves it when current_period_end changes
-- and the same statement did not set grace_until itself (so admin overrides stick).
create function public.memberships_set_grace_until()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.grace_until is null and new.current_period_end is not null then
      new.grace_until := new.current_period_end + interval '14 days';
    end if;
  elsif new.current_period_end is distinct from old.current_period_end
        and new.grace_until is not distinct from old.grace_until then
    new.grace_until := new.current_period_end + interval '14 days';
  end if;
  return new;
end;
$$;

create trigger memberships_set_grace_until
  before insert or update on public.memberships
  for each row execute function public.memberships_set_grace_until();

-- ---------------------------------------------------------------------------------------------
-- subscribers.email: lowercased and trimmed (SPEC section 7)
-- ---------------------------------------------------------------------------------------------

create function public.subscribers_normalize_email()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.email := lower(btrim(new.email));
  return new;
end;
$$;

create trigger subscribers_normalize_email
  before insert or update of email on public.subscribers
  for each row execute function public.subscribers_normalize_email();

-- ---------------------------------------------------------------------------------------------
-- news_posts guard: employer users cannot hide or unhide a post, change reported_count, or move a
-- post to another employer. Column grants (part 4) already keep reported_count and employer_id out
-- of their UPDATE; this trigger also covers status, which they do need for draft -> published.
-- SECURITY INVOKER on purpose: current_user is the caller's role (anon or authenticated through
-- PostgREST; service_role or postgres for admin paths, which are not restricted).
-- ---------------------------------------------------------------------------------------------

create function public.news_posts_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'hidden' then
      raise exception 'Only an admin can hide a post' using errcode = 'insufficient_privilege';
    end if;
    if new.reported_count <> 0 then
      raise exception 'reported_count is set by moderation only' using errcode = 'insufficient_privilege';
    end if;
  else
    if new.status is distinct from old.status and (new.status = 'hidden' or old.status = 'hidden') then
      raise exception 'Only an admin can hide or unhide a post' using errcode = 'insufficient_privilege';
    end if;
    if new.reported_count is distinct from old.reported_count then
      raise exception 'reported_count is set by moderation only' using errcode = 'insufficient_privilege';
    end if;
    if new.employer_id is distinct from old.employer_id then
      raise exception 'A post cannot move to another employer' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

create trigger news_posts_guard
  before insert or update on public.news_posts
  for each row execute function public.news_posts_guard();

-- ---------------------------------------------------------------------------------------------
-- SECURITY DEFINER helpers for RLS policies
-- ---------------------------------------------------------------------------------------------

-- True when the signed-in user has accepted an invitation to manage this employer.
create function public.is_employer_user(p_employer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.employer_users as eu
    where eu.employer_id = p_employer_id
      and eu.user_id = (select auth.uid())
      and eu.accepted_at is not null
  );
$$;

-- True when the employer's posts are publicly visible: a membership that is active or trialing,
-- or one that has not lapsed and is still inside grace_until (SPEC 7 RLS, 10.2 step 5).
create function public.employer_has_active_membership(p_employer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.memberships as m
    where m.employer_id = p_employer_id
      and (
        m.status in ('active', 'trialing')
        or (m.status <> 'lapsed' and m.grace_until is not null and now() <= m.grace_until)
      )
  );
$$;

-- Storage: logo objects live at '<employer id>/<file>' in the employer-logos bucket; an employer
-- user may write only under their own employer's folder (part 5).
create function public.employer_logo_path_allowed(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_folder text := split_part(coalesce(p_name, ''), '/', 1);
begin
  if position('/' in coalesce(p_name, '')) = 0
     or v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.is_employer_user(v_folder::uuid);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- quiz_sessions: select by id only (SPEC section 7). anon has no table access; this returns the
-- one row for a known id, so sessions cannot be listed or enumerated.
-- ---------------------------------------------------------------------------------------------

create function public.get_quiz_session(p_id uuid)
returns setof public.quiz_sessions
language sql
stable
security definer
set search_path = public, pg_temp
rows 1
as $$
  select * from public.quiz_sessions where id = p_id;
$$;

-- ---------------------------------------------------------------------------------------------
-- search_employers(q, filters): directory search (SPEC section 5 "Search", Phase 4)
--
-- Full-text (search_vector) plus trigram (search_text) over employer name, industry name, career
-- type titles, cities and hq_city. filters keys, all optional:
--   industry (industry slug), city, size ('1-49' | '50-249' | '250-999' | '1000+'),
--   region ('west' | 'east' | 'santa_clara_valley'), career_type (career type slug),
--   members_only (true), hiring_now (true: an opening post published in the last 30 days that the
--   public can see).
-- Returns the employers_public columns plus rank, members first, then rank, then name. A blank q
-- returns every employer that matches the filters (rank 0). Unknown filter values match nothing
-- rather than raising. SECURITY INVOKER: the caller's grants and RLS apply, and the function also
-- filters to public rows itself so a service-role caller gets the same result set as anon.
-- Paginate with PostgREST range headers (supabase-js .range()).
-- ---------------------------------------------------------------------------------------------

create function public.search_employers(q text default '', filters jsonb default '{}'::jsonb)
returns table (
  id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  slug text,
  name text,
  website text,
  careers_url text,
  industry_id uuid,
  sector public.employer_sector,
  size public.size_band,
  hq_city text,
  cities text[],
  region public.region[],
  summary text,
  description text,
  logo_url text,
  status public.employer_status,
  claimed_at timestamptz,
  source text,
  source_url text,
  published boolean,
  rank real
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with raw as (
    select
      nullif(btrim(coalesce(search_employers.q, '')), '') as term,
      coalesce(search_employers.filters, '{}'::jsonb) as f
  ),
  p as (
    select
      raw.term,
      case when raw.term is null then null else websearch_to_tsquery('english', raw.term) end as tsq,
      case when raw.term is null then null
           else '%' || replace(replace(replace(lower(raw.term), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      end as pattern,
      nullif(btrim(coalesce(raw.f ->> 'industry', '')), '') as industry,
      nullif(btrim(coalesce(raw.f ->> 'city', '')), '') as city,
      nullif(btrim(coalesce(raw.f ->> 'size', '')), '') as size,
      nullif(btrim(coalesce(raw.f ->> 'region', '')), '') as region,
      nullif(btrim(coalesce(raw.f ->> 'career_type', '')), '') as career_type,
      lower(coalesce(raw.f ->> 'members_only', '')) in ('true', '1', 'yes') as members_only,
      lower(coalesce(raw.f ->> 'hiring_now', '')) in ('true', '1', 'yes') as hiring_now
    from raw
  )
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
    e.published,
    case
      when p.term is null then 0::real
      else (
        ts_rank(e.search_vector, p.tsq)
        + extensions.word_similarity(p.term, e.name)
        + 0.5 * extensions.word_similarity(p.term, e.search_text)
      )::real
    end as rank
  from public.employers as e
  cross join p
  where e.published
    and e.status <> 'hidden'
    and (
      p.term is null
      or e.search_vector @@ p.tsq
      or e.search_text like p.pattern
      or lower(p.term) operator(extensions.<%) e.search_text
    )
    and (p.industry is null or exists (
      select 1 from public.industries as i where i.id = e.industry_id and i.slug = p.industry
    ))
    and (p.city is null or exists (
      select 1 from unnest(e.cities) as c(city) where lower(c.city) = lower(p.city)
    ))
    and (p.size is null or e.size::text = p.size)
    and (p.region is null or p.region = any (e.region::text[]))
    and (p.career_type is null or exists (
      select 1
      from public.employer_career_types as ect
      join public.career_types as ct on ct.id = ect.career_type_id
      where ect.employer_id = e.id and ct.slug = p.career_type and ct.published
    ))
    and (not p.members_only or e.status = 'member')
    and (not p.hiring_now or exists (
      select 1
      from public.news_posts as np
      where np.employer_id = e.id
        and np.type = 'opening'
        and np.status = 'published'
        and np.published_at <= now()
        and np.published_at > now() - interval '30 days'
        and public.employer_has_active_membership(e.id)
    ))
  order by (e.status = 'member') desc, rank desc, e.name asc, e.id asc;
$$;

-- ---------------------------------------------------------------------------------------------
-- Service-role utilities
-- ---------------------------------------------------------------------------------------------

-- Recounts employer_events into employer_stats_daily for each Ventura County calendar day
-- (America/Los_Angeles) from p_from to p_to (default p_from) [CONFIRM: stats days in county local
-- time rather than UTC]. Safe to re-run: it overwrites the day's counts with a recount.
-- Returns the number of (employer, day) rows written. Schedule nightly (pg_cron or a Vercel cron
-- calling it with the service role) or call on read.
create function public.rollup_employer_stats(p_from date, p_to date default null)
returns integer
language sql
volatile
set search_path = public, pg_temp
as $$
  with agg as (
    select
      ev.employer_id,
      (ev.created_at at time zone 'America/Los_Angeles')::date as day,
      count(*) filter (where ev.kind = 'profile_view')::integer as profile_views,
      count(*) filter (where ev.kind = 'results_appearance')::integer as results_appearances,
      count(*) filter (where ev.kind = 'featured_appearance')::integer as featured_appearances,
      count(*) filter (where ev.kind = 'featured_click')::integer as featured_clicks,
      count(*) filter (where ev.kind = 'outbound_click')::integer as outbound_clicks,
      count(*) filter (where ev.kind = 'post_view')::integer as post_views,
      count(*) filter (where ev.kind = 'post_click')::integer as post_clicks
    from public.employer_events as ev
    where ev.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
      and ev.created_at < ((coalesce(p_to, p_from) + 1)::timestamp at time zone 'America/Los_Angeles')
    group by 1, 2
  ),
  up as (
    insert into public.employer_stats_daily as s (
      employer_id, date, profile_views, results_appearances, featured_appearances,
      featured_clicks, outbound_clicks, post_views, post_clicks
    )
    select
      employer_id, day, profile_views, results_appearances, featured_appearances,
      featured_clicks, outbound_clicks, post_views, post_clicks
    from agg
    on conflict (employer_id, date) do update set
      profile_views = excluded.profile_views,
      results_appearances = excluded.results_appearances,
      featured_appearances = excluded.featured_appearances,
      featured_clicks = excluded.featured_clicks,
      outbound_clicks = excluded.outbound_clicks,
      post_views = excluded.post_views,
      post_clicks = excluded.post_clicks
    returning 1
  )
  select count(*)::integer from up;
$$;

-- Fixed-window rate limit. Counts one hit for p_key in the current window of p_window_seconds and
-- returns true while the count is within p_limit. Old windows for the key are deleted as it goes.
create function public.rate_limit_hit(p_key text, p_window_seconds integer, p_limit integer)
returns boolean
language plpgsql
volatile
set search_path = public, pg_temp
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_key is null or p_window_seconds is null or p_window_seconds <= 0 or p_limit is null or p_limit < 1 then
    raise exception 'rate_limit_hit: key, a positive window and a limit of at least 1 are required';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  delete from public.rate_limits where key = p_key and window_start < v_window;
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;
  return v_count <= p_limit;
end;
$$;
