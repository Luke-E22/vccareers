-- vccareer.com Phase 5: a pending claim cannot change the public listing.
--
-- A claim whose email domain did not match the listing (employers.claim_pending, set by the Stripe
-- webhook) gives the purchaser an accepted owner row so they can sign in and draft news, but the
-- listing itself belongs to someone else until admin approves the claim (SPEC 10.2 step 3). Before
-- this migration the employer-user policies checked only is_employer_user(), so an unverified
-- claimant could rewrite a published employer's summary, website, logo and hiring-for career
-- types (which feed quiz matching) as soon as they paid.
--
-- [CONFIRM: SPEC 10.2 "the employer can still complete onboarding" is read as "can sign in and
-- draft posts; cannot change the public listing until the claim is approved"]
--
-- 1. can_edit_listing(p_employer_id): is_employer_user() and no claim waiting for approval.
--    SECURITY DEFINER because employer users have no grant on employers.claim_pending.
-- 2. The update policy on employers, the write policies on employer_career_types and the storage
--    logo check (employer_logo_path_allowed) use it. Reads still use is_employer_user(), so the
--    claimant sees their own listing, posts and membership.
-- 3. employers_guard_urls: employer users may only write http(s) website and careers links, and a
--    logo_url that points at their own folder in the employer-logos bucket. zod checks the same in
--    the app; this stops a direct PostgREST write from putting any URL on a public profile.
--    Admin (service role, migration owner) is not restricted, and unchanged values are not checked.

create function public.can_edit_listing(p_employer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_employer_user(p_employer_id)
     and not coalesce((select e.claim_pending from public.employers as e where e.id = p_employer_id), false);
$$;

comment on function public.can_edit_listing(uuid) is
  'True when the signed-in user may change this employer''s public listing: an accepted employer user and no claim waiting for admin approval.';

revoke execute on function public.can_edit_listing(uuid) from public, anon;
grant execute on function public.can_edit_listing(uuid) to authenticated, service_role;

-- employers: update own public columns only when the claim is settled.
drop policy if exists employers_update_own on public.employers;
create policy employers_update_own on public.employers
  for update to authenticated
  using (public.can_edit_listing(id))
  with check (public.can_edit_listing(id));

-- employer_career_types: write own rows only when the claim is settled (reads unchanged).
drop policy if exists employer_career_types_insert_own on public.employer_career_types;
create policy employer_career_types_insert_own on public.employer_career_types
  for insert to authenticated
  with check (public.can_edit_listing(employer_id));

drop policy if exists employer_career_types_update_own on public.employer_career_types;
create policy employer_career_types_update_own on public.employer_career_types
  for update to authenticated
  using (public.can_edit_listing(employer_id))
  with check (public.can_edit_listing(employer_id));

drop policy if exists employer_career_types_delete_own on public.employer_career_types;
create policy employer_career_types_delete_own on public.employer_career_types
  for delete to authenticated
  using (public.can_edit_listing(employer_id));

-- Storage: the logo folder follows the same rule (same signature, grants unchanged).
create or replace function public.employer_logo_path_allowed(p_name text)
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
  return public.can_edit_listing(v_folder::uuid);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- employers_guard_urls: link and logo values employer users may write
-- ---------------------------------------------------------------------------------------------

create function public.employers_guard_urls()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- SECURITY INVOKER on purpose: current_user is the caller's role (see news_posts_guard).
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.website is distinct from old.website and new.website is not null
     and new.website !~* '^https?://[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$' then
    raise exception 'website must be an http or https address' using errcode = 'check_violation';
  end if;
  if new.careers_url is distinct from old.careers_url and new.careers_url is not null
     and new.careers_url !~* '^https?://[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$' then
    raise exception 'careers_url must be an http or https address' using errcode = 'check_violation';
  end if;
  if new.logo_url is distinct from old.logo_url and new.logo_url is not null
     and new.logo_url !~ ('^https?://[^\s/?#]+/storage/v1/object/public/employer-logos/' || new.id::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'logo_url must point at this employer''s folder in the employer-logos bucket' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.employers_guard_urls() from public, anon, authenticated;

create trigger employers_guard_urls
  before update on public.employers
  for each row execute function public.employers_guard_urls();
