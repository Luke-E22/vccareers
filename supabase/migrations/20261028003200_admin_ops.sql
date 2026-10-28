-- vccareer.com Phase 6: the operations side of admin (SPEC 10.5): quiz stats, school codes,
-- inquiries, news moderation and the public careers review.
--
-- * quiz_starts_daily: how many quizzes were started per county day and school code, for the
--   completion rate (completed sessions / starts, SPEC 1 "70%+ completion once started"). A count,
--   nothing else: no IP, no user agent, no session id, nothing per student. Written only by
--   record_quiz_start through the service role (app/api/quiz/start); read only by admin.
-- * record_quiz_start(p_school_code): adds one start for today in Ventura County time. SECURITY
--   INVOKER (no SECURITY DEFINER): only the service role may execute it, and the service role
--   writes the table itself. The day is set here, never by the caller.
-- * admin_quiz_* and admin_featured_appearances: aggregates for /admin/quiz, including the
--   per-campus and per-district career type totals (admin_quiz_school_career_types,
--   admin_quiz_district_career_types). Service role only;
--   SECURITY INVOKER, so even a leaked grant would read nothing through RLS. Days and months are
--   county days (America/Los_Angeles). Each returns only groups that have data; the app fills in
--   the empty days (lib/data/admin-ops.ts fillDailySeries).
-- * handled_at on the three inquiry inboxes: when admin marked a message handled (null = open).
--   The inboxes stay service role only (no grants to anon or authenticated).
--
-- * admin_moderate_news_post, admin_create_school_code, admin_set_school_code_active,
--   admin_set_inquiry_handled, admin_review_gov_item: the admin writes, each with its admin_audit
--   row in the same transaction (admin_audit is 20261028003000_admin.sql). News moderation needs
--   no new column: Hide and Restore set news_posts.status and reset reported_count to 0
--   (news_posts_guard and news_posts_quota_guard do not restrict the service role), so the
--   reported queue is simply reported_count > 0, and the audit row keeps the count.

-- ---------------------------------------------------------------------------------------------
-- quiz_starts_daily
-- ---------------------------------------------------------------------------------------------

create table public.quiz_starts_daily (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The Ventura County calendar day the quiz was started.
  date date not null,
  -- An active school code at the time of the start (validated by the route), or null. Not a
  -- foreign key, like quiz_sessions.school_code: a retired code must never fail the count.
  school_code text check (school_code is null or public.is_slug(school_code)),
  starts integer not null default 0 check (starts >= 0),
  -- One row per day and school, with null (no school) as its own row.
  constraint quiz_starts_daily_date_school_code_key unique nulls not distinct (date, school_code)
);

create trigger set_updated_at before update on public.quiz_starts_daily
  for each row execute function public.set_updated_at();

alter table public.quiz_starts_daily enable row level security;
revoke all on public.quiz_starts_daily from anon, authenticated;
grant select, insert, update, delete on public.quiz_starts_daily to service_role;

comment on table public.quiz_starts_daily is
  'Quiz starts per county day and school code (aggregate counts only, no PII). Service role only.';

create function public.record_quiz_start(p_school_code text default null)
returns integer
language sql
volatile
set search_path = public, pg_temp
as $$
  insert into public.quiz_starts_daily as q (date, school_code, starts)
  values ((now() at time zone 'America/Los_Angeles')::date, p_school_code, 1)
  on conflict (date, school_code) do update set starts = q.starts + 1
  returning q.starts;
$$;

revoke execute on function public.record_quiz_start(text) from public, anon, authenticated;
grant execute on function public.record_quiz_start(text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Admin quiz aggregates. p_from and p_to are county days, both inclusive.
-- ---------------------------------------------------------------------------------------------

-- Saved (completed) sessions and starts per county day.
create function public.admin_quiz_daily(p_from date, p_to date)
returns table (day date, sessions integer, starts integer)
language sql
stable
set search_path = public, pg_temp
as $$
  with s as (
    select (qs.created_at at time zone 'America/Los_Angeles')::date as day, count(*)::integer as n
    from public.quiz_sessions as qs
    where qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
      and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
    group by 1
  ),
  st as (
    select q.date as day, sum(q.starts)::integer as n
    from public.quiz_starts_daily as q
    where q.date between p_from and p_to
    group by 1
  )
  select coalesce(s.day, st.day) as day, coalesce(s.n, 0) as sessions, coalesce(st.n, 0) as starts
  from s full join st on st.day = s.day
  order by 1;
$$;

-- How often each career type came out first, and in the top three (result_slugs is top 3, then
-- 3 more).
create function public.admin_quiz_top_career_types(p_from date, p_to date)
returns table (career_type_slug text, top_match integer, in_top_three integer)
language sql
stable
set search_path = public, pg_temp
as $$
  select u.slug as career_type_slug,
    (count(*) filter (where u.pos = 1))::integer as top_match,
    (count(*) filter (where u.pos <= 3))::integer as in_top_three
  from public.quiz_sessions as qs
  cross join lateral unnest(qs.result_slugs) with ordinality as u (slug, pos)
  where qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
    and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
    and u.pos <= 3
  group by u.slug
  order by 3 desc, 2 desc, 1;
$$;

-- Sessions and starts per school code per county month (YYYY-MM). Sessions with no school code
-- are left out.
create function public.admin_quiz_school_months(p_from date, p_to date)
returns table (school_code text, month text, sessions integer, starts integer)
language sql
stable
set search_path = public, pg_temp
as $$
  with s as (
    select qs.school_code, to_char(qs.created_at at time zone 'America/Los_Angeles', 'YYYY-MM') as month, count(*)::integer as n
    from public.quiz_sessions as qs
    where qs.school_code is not null
      and qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
      and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
    group by 1, 2
  ),
  st as (
    select q.school_code, to_char(q.date, 'YYYY-MM') as month, sum(q.starts)::integer as n
    from public.quiz_starts_daily as q
    where q.school_code is not null and q.date between p_from and p_to
    group by 1, 2
  )
  select coalesce(s.school_code, st.school_code) as school_code,
    coalesce(s.month, st.month) as month,
    coalesce(s.n, 0) as sessions,
    coalesce(st.n, 0) as starts
  from s full join st on st.school_code = s.school_code and st.month = s.month
  order by 2 desc, 1;
$$;

-- How many saved sessions showed each featured employer (quiz_sessions.featured_employer_id, the
-- billable and auditable record, SPEC 9.2).
create function public.admin_featured_appearances(p_from date, p_to date)
returns table (employer_id uuid, employer_slug text, employer_name text, appearances integer)
language sql
stable
set search_path = public, pg_temp
as $$
  select e.id as employer_id, e.slug as employer_slug, e.name as employer_name, count(*)::integer as appearances
  from public.quiz_sessions as qs
  join public.employers as e on e.id = qs.featured_employer_id
  where qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
    and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
  group by e.id, e.slug, e.name
  order by 4 desc, 3;
$$;

-- The campus totals SPEC 12 promises a school ("aggregate interest data for the campus"): how
-- often each career type came out first, and in the top three, in saved sessions with each school
-- code. Counts only; a session holds no identifiers. Sessions with no school code are left out.
create function public.admin_quiz_school_career_types(p_from date, p_to date)
returns table (school_code text, career_type_slug text, top_match integer, in_top_three integer)
language sql
stable
set search_path = public, pg_temp
as $$
  select qs.school_code, u.slug as career_type_slug,
    (count(*) filter (where u.pos = 1))::integer as top_match,
    (count(*) filter (where u.pos <= 3))::integer as in_top_three
  from public.quiz_sessions as qs
  cross join lateral unnest(qs.result_slugs) with ordinality as u (slug, pos)
  where qs.school_code is not null
    and qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
    and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
    and u.pos <= 3
  group by qs.school_code, u.slug
  order by 1, 4 desc, 3 desc, 2;
$$;

-- The same totals rolled up by school_codes.district (SPEC 12 "county-wide interest data by
-- district"). A session counts under its code's district today; codes with no district set are
-- one group with a null district. Codes that no longer exist in school_codes are left out.
create function public.admin_quiz_district_career_types(p_from date, p_to date)
returns table (district text, career_type_slug text, top_match integer, in_top_three integer)
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(btrim(sc.district), '') as district, u.slug as career_type_slug,
    (count(*) filter (where u.pos = 1))::integer as top_match,
    (count(*) filter (where u.pos <= 3))::integer as in_top_three
  from public.quiz_sessions as qs
  join public.school_codes as sc on sc.code = qs.school_code
  cross join lateral unnest(qs.result_slugs) with ordinality as u (slug, pos)
  where qs.created_at >= (p_from::timestamp at time zone 'America/Los_Angeles')
    and qs.created_at < ((p_to + 1)::timestamp at time zone 'America/Los_Angeles')
    and u.pos <= 3
  group by 1, u.slug
  order by 1 nulls last, 4 desc, 3 desc, 2;
$$;

revoke execute on function
  public.admin_quiz_daily(date, date),
  public.admin_quiz_top_career_types(date, date),
  public.admin_quiz_school_months(date, date),
  public.admin_quiz_school_career_types(date, date),
  public.admin_quiz_district_career_types(date, date),
  public.admin_featured_appearances(date, date)
from public, anon, authenticated;

grant execute on function
  public.admin_quiz_daily(date, date),
  public.admin_quiz_top_career_types(date, date),
  public.admin_quiz_school_months(date, date),
  public.admin_quiz_school_career_types(date, date),
  public.admin_quiz_district_career_types(date, date),
  public.admin_featured_appearances(date, date)
to service_role;

-- ---------------------------------------------------------------------------------------------
-- Inquiry inboxes: handled flag
-- ---------------------------------------------------------------------------------------------

alter table public.school_inquiries add column handled_at timestamptz;
alter table public.contact_messages add column handled_at timestamptz;
alter table public.employer_inquiries add column handled_at timestamptz;

comment on column public.school_inquiries.handled_at is 'When admin marked the inquiry handled; null while open.';
comment on column public.contact_messages.handled_at is 'When admin marked the message handled; null while open.';
comment on column public.employer_inquiries.handled_at is 'When admin marked the inquiry handled; null while open.';

-- ---------------------------------------------------------------------------------------------
-- Admin writes, each with its admin_audit row (20261028003000_admin.sql) in the same transaction.
-- SECURITY INVOKER and service role only, like the admin_* functions there. Error codes the app
-- maps to its notes: P0002 not found, 22023 not allowed for this row, 55000 changed or already
-- reviewed, 23505 a school code that is taken.
-- ---------------------------------------------------------------------------------------------

-- Hide or restore a news post (SPEC 10.3 moderation). Both clear reported_count, so the post leaves
-- the reported queue; the count at the time stays in the audit row.
-- * hide: a published post, or one reader reports hid (status hidden), becomes or stays hidden.
-- * restore: a hidden post is published again (a draft again if it never was published); a
--   published post with reports keeps its status and has its reports cleared.
-- Drafts are refused: they are not public. Returns what the post was, and whether anything changed.
create function public.admin_moderate_news_post(p_post_id uuid, p_action text, p_admin_email text)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_post public.news_posts%rowtype;
  v_employer public.employers%rowtype;
  v_status public.news_status;
  v_changed boolean;
begin
  if p_action not in ('hide', 'restore') then
    raise exception 'admin_moderate_news_post: unknown action %', p_action using errcode = '22023';
  end if;
  select * into v_post from public.news_posts where id = p_post_id for update;
  if not found then
    raise exception 'admin_moderate_news_post: no post %', p_post_id using errcode = 'P0002';
  end if;
  if v_post.status = 'draft' then
    raise exception 'admin_moderate_news_post: a draft is not public' using errcode = '22023';
  end if;
  select * into v_employer from public.employers where id = v_post.employer_id;

  if p_action = 'hide' then
    v_status := 'hidden';
  elsif v_post.status = 'hidden' then
    v_status := case when v_post.published_at is null then 'draft'::public.news_status else 'published'::public.news_status end;
  else
    v_status := v_post.status;
  end if;
  v_changed := v_status is distinct from v_post.status or v_post.reported_count <> 0;

  if v_changed then
    update public.news_posts set status = v_status, reported_count = 0 where id = p_post_id;
    insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
    values (
      lower(btrim(p_admin_email)),
      case
        when p_action = 'hide' then 'news_post.hide'
        when v_post.status = 'hidden' then 'news_post.restore'
        else 'news_post.clear_reports'
      end,
      'news_posts', p_post_id::text,
      jsonb_build_object(
        'status', jsonb_build_object('from', v_post.status, 'to', v_status),
        'reported_count', jsonb_build_object('from', v_post.reported_count, 'to', 0),
        'employer', v_employer.slug,
        'slug', v_post.slug
      )
    );
  end if;

  return jsonb_build_object(
    'changed', v_changed,
    'from_status', v_post.status,
    'to_status', v_status,
    'reported_count', v_post.reported_count,
    'post_slug', v_post.slug,
    'post_title', v_post.title,
    'employer_id', v_post.employer_id,
    'employer_slug', v_employer.slug,
    'employer_name', v_employer.name
  );
end;
$$;

-- Create a school code (SPEC 7 school_codes, 10.5). The counselor's name and email stay out of the
-- audit row.
create function public.admin_create_school_code(
  p_code text,
  p_school_name text,
  p_district text,
  p_contact_name text,
  p_contact_email text,
  p_active boolean,
  p_admin_email text
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.school_codes (code, school_name, district, contact_name, contact_email, active)
  values (
    p_code,
    btrim(p_school_name),
    nullif(btrim(coalesce(p_district, '')), ''),
    nullif(btrim(coalesce(p_contact_name, '')), ''),
    nullif(lower(btrim(coalesce(p_contact_email, ''))), ''),
    coalesce(p_active, true)
  )
  returning id into v_id;
  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)), 'school_code.create', 'school_codes', v_id::text,
    jsonb_build_object('code', p_code, 'school_name', public.admin_audit_value(to_jsonb(btrim(p_school_name))), 'active', coalesce(p_active, true))
  );
  return v_id;
end;
$$;

-- Deactivate or reactivate a code. A deactivated code stops attributing new sessions and starts;
-- sessions already saved keep it. Returns false when the code was already in that state.
create function public.admin_set_school_code_active(p_code text, p_active boolean, p_admin_email text)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_row public.school_codes%rowtype;
begin
  select * into v_row from public.school_codes where code = p_code for update;
  if not found then
    raise exception 'admin_set_school_code_active: no code %', p_code using errcode = 'P0002';
  end if;
  if v_row.active = p_active then
    return false;
  end if;
  update public.school_codes set active = p_active where id = v_row.id;
  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)),
    case when p_active then 'school_code.reactivate' else 'school_code.deactivate' end,
    'school_codes', v_row.id::text,
    jsonb_build_object('code', p_code, 'active', jsonb_build_object('from', v_row.active, 'to', p_active))
  );
  return true;
end;
$$;

-- Mark an inquiry handled or open again. p_kind: school (school_inquiries), contact
-- (contact_messages) or employer (employer_inquiries). Returns false when nothing changed.
create function public.admin_set_inquiry_handled(p_kind text, p_id uuid, p_handled boolean, p_admin_email text)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_table text;
  v_found boolean;
  v_was timestamptz;
  v_now timestamptz := case when p_handled then now() else null end;
begin
  if p_kind = 'school' then
    v_table := 'school_inquiries';
    select true, handled_at into v_found, v_was from public.school_inquiries where id = p_id for update;
  elsif p_kind = 'contact' then
    v_table := 'contact_messages';
    select true, handled_at into v_found, v_was from public.contact_messages where id = p_id for update;
  elsif p_kind = 'employer' then
    v_table := 'employer_inquiries';
    select true, handled_at into v_found, v_was from public.employer_inquiries where id = p_id for update;
  else
    raise exception 'admin_set_inquiry_handled: unknown kind %', p_kind using errcode = '22023';
  end if;
  if not coalesce(v_found, false) then
    raise exception 'admin_set_inquiry_handled: no % row %', v_table, p_id using errcode = 'P0002';
  end if;
  if (v_was is not null) = p_handled then
    return false;
  end if;

  if p_kind = 'school' then
    update public.school_inquiries set handled_at = v_now where id = p_id;
  elsif p_kind = 'contact' then
    update public.contact_messages set handled_at = v_now where id = p_id;
  else
    update public.employer_inquiries set handled_at = v_now where id = p_id;
  end if;
  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)),
    case when p_handled then 'inquiry.handle' else 'inquiry.reopen' end,
    v_table, p_id::text,
    jsonb_build_object('handled', jsonb_build_object('from', v_was is not null, 'to', p_handled))
  );
  return true;
end;
$$;

-- Approve or reject one proposed ladder edge (p_kind 'edge', gov_ladder_edges) or one unreviewed
-- career type link (p_kind 'link', gov_class_career_types). Only rows still waiting change: an
-- approval says a person checked the step, and never turns a title_pattern edge into an official
-- one (the class pages keep calling those inferred).
create function public.admin_review_gov_item(p_kind text, p_id uuid, p_decision text, p_admin_email text)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_table text;
  v_count integer;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'admin_review_gov_item: unknown decision %', p_decision using errcode = '22023';
  end if;
  if p_kind = 'edge' then
    v_table := 'gov_ladder_edges';
    if not exists (select 1 from public.gov_ladder_edges where id = p_id) then
      raise exception 'admin_review_gov_item: no edge %', p_id using errcode = 'P0002';
    end if;
    update public.gov_ladder_edges set review_status = p_decision where id = p_id and review_status = 'proposed';
  elsif p_kind = 'link' then
    v_table := 'gov_class_career_types';
    if not exists (select 1 from public.gov_class_career_types where id = p_id) then
      raise exception 'admin_review_gov_item: no link %', p_id using errcode = 'P0002';
    end if;
    update public.gov_class_career_types set review_status = p_decision where id = p_id and review_status = 'unreviewed';
  else
    raise exception 'admin_review_gov_item: unknown kind %', p_kind using errcode = '22023';
  end if;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'admin_review_gov_item: already reviewed' using errcode = '55000';
  end if;
  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)),
    case when p_kind = 'edge' then 'gov_ladder_edge.' else 'gov_class_career_type.' end
      || case when p_decision = 'approved' then 'approve' else 'reject' end,
    v_table, p_id::text,
    jsonb_build_object('review_status', jsonb_build_object('from', case when p_kind = 'edge' then 'proposed' else 'unreviewed' end, 'to', p_decision))
  );
end;
$$;

revoke execute on function
  public.admin_moderate_news_post(uuid, text, text),
  public.admin_create_school_code(text, text, text, text, text, boolean, text),
  public.admin_set_school_code_active(text, boolean, text),
  public.admin_set_inquiry_handled(text, uuid, boolean, text),
  public.admin_review_gov_item(text, uuid, text, text)
from public, anon, authenticated;

grant execute on function
  public.admin_moderate_news_post(uuid, text, text),
  public.admin_create_school_code(text, text, text, text, text, boolean, text),
  public.admin_set_school_code_active(text, boolean, text),
  public.admin_set_inquiry_handled(text, uuid, boolean, text),
  public.admin_review_gov_item(text, uuid, text, text)
to service_role;
