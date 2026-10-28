-- vccareer.com Phase 5: narrow reads that used to need the service role in Server Components.
--
-- SPEC 5 keeps the service role inside Server Actions and route handlers. Three dashboard and Join
-- reads ran with it from pages; these SECURITY DEFINER functions return exactly what each page
-- needs, so the pages call them with the signed-in user's client or the anon client instead.
--
-- * employer_private_state(p_employer_id): claim_pending and email_domain for the caller's own
--   employer (empty for anyone else). Employer users have no column grant on either.
-- * employer_event_counts(p_employer_id, p_from): raw employer_events per kind since p_from, for
--   the days the nightly rollup has not reached yet (empty unless the caller manages the employer).
-- * quiz_session_count(): how many quiz sessions exist, a bare number for the Join stat tile. No
--   rows, answers or ids leave the table.

create function public.employer_private_state(p_employer_id uuid)
returns table (claim_pending boolean, email_domain text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.claim_pending, e.email_domain
  from public.employers as e
  where e.id = p_employer_id
    and public.is_employer_user(p_employer_id);
$$;

comment on function public.employer_private_state(uuid) is
  'claim_pending and email_domain of the caller''s own employer; no row for anyone else.';

create function public.employer_event_counts(p_employer_id uuid, p_from timestamptz)
returns table (kind public.employer_event_kind, count integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select ev.kind, count(*)::integer
  from public.employer_events as ev
  where ev.employer_id = p_employer_id
    and ev.created_at >= p_from
    and public.is_employer_user(p_employer_id)
  group by ev.kind;
$$;

comment on function public.employer_event_counts(uuid, timestamptz) is
  'Raw employer_events per kind since p_from for the caller''s own employer (dashboard stats not yet rolled up).';

create function public.quiz_session_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::integer from public.quiz_sessions;
$$;

comment on function public.quiz_session_count() is
  'Number of quiz sessions, for the Join page stat tile. A count only.';

revoke execute on function
  public.employer_private_state(uuid),
  public.employer_event_counts(uuid, timestamptz),
  public.quiz_session_count()
from public, anon, authenticated;

grant execute on function
  public.employer_private_state(uuid),
  public.employer_event_counts(uuid, timestamptz)
to authenticated, service_role;

grant execute on function public.quiz_session_count() to anon, authenticated, service_role;
