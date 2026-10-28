-- vccareer.com Phase 5: billing and claims.
--
-- 1. A claim waiting for admin approval (employers.claim_pending, set by the Stripe webhook when
--    the purchaser's email domain does not match the listing) does not publish news yet. The
--    purchaser can onboard in the dashboard, but posts under an existing employer's name show only
--    after admin confirms the claim (SPEC 10.2 step 3). employer_has_active_membership() is the
--    one place the public news policy and search_employers' hiring_now filter ask, so it gains the
--    check; its signature, grants and SECURITY DEFINER stay the same.
-- 2. An index for the daily lapse job (memberships canceled or past due past grace_until).
--
-- No new tables, columns or callable functions: lib/data/database.types.ts is unchanged.

create or replace function public.employer_has_active_membership(p_employer_id uuid)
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
  )
  and not exists (
    select 1 from public.employers as e where e.id = p_employer_id and e.claim_pending
  );
$$;

comment on function public.employer_has_active_membership(uuid) is
  'True when the employer''s posts are public: a membership that is active or trialing, or not lapsed and inside grace_until, and no claim waiting for admin approval.';

create index if not exists memberships_status_grace_until_idx on public.memberships (status, grace_until);
