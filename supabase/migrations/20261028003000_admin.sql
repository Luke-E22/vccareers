-- vccareer.com Phase 6: admin, employer side (SPEC 10.5).
--
-- 1. admin_audit: one row per admin write (who, what, which row, a small JSON of the changed
--    fields). Service role only, append only.
-- 2. admin_employers(): the admin employers table and its CSV export. Every employer (unpublished
--    and hidden too) with the outreach fields, the industry and the career type links, filtered
--    by search (name, slug, city), status and outreach_status, with the total for paging.
-- 3. admin_update_employer(): inline edit of the outreach fields, published, status and the
--    career type links, with the audit row, in one transaction. Admins are not bound by the
--    10-career-type cap (the cap trigger binds the authenticated role only).
-- 4. The claim queue (SPEC 10.2 step 3, PROGRESS.md Phase 5 "Next"): admin_claim_queue(),
--    admin_approve_claim(), admin_reject_claim().
-- 5. Featured placements made by admin: admin_create_featured_placement(),
--    admin_update_featured_placement().
--
-- Every function is service role only: the admin Server Actions and route handlers call them after
-- lib/auth/session.ts adminForWrite() (or requireAdmin()) has checked ADMIN_EMAILS.

-- ---------------------------------------------------------------------------------------------
-- admin_audit
-- ---------------------------------------------------------------------------------------------

create table public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The ADMIN_EMAILS address that made the change, lowercased.
  admin_email text not null check (admin_email <> '' and admin_email = lower(btrim(admin_email))),
  -- Dotted lowercase verb, e.g. employer.update, claim.approve, featured.create.
  action text not null check (action ~ '^[a-z_]+(\.[a-z_]+)+$'),
  target_table text not null check (target_table ~ '^[a-z_]+$'),
  -- The row's id (uuid as text) or natural key; null for bulk actions such as an import.
  target_id text,
  -- Changed fields as {"field": {"from": ..., "to": ...}} plus action details. Long text is cut.
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object')
);

create index admin_audit_created_at_idx on public.admin_audit (created_at desc);
create index admin_audit_target_idx on public.admin_audit (target_table, target_id);

create trigger set_updated_at before update on public.admin_audit for each row execute function public.set_updated_at();

-- As in 20261027000400_rls.sql: revoke what Supabase's default privileges granted, RLS on, no
-- policies. The service role may read and append, never edit or delete the trail.
revoke all on public.admin_audit from anon, authenticated;
grant select, insert on public.admin_audit to service_role;
revoke update, delete, truncate on public.admin_audit from service_role;
alter table public.admin_audit enable row level security;

comment on table public.admin_audit is
  'One row per admin write (SPEC 10.5): admin email, action, target table and id, changed fields. Service role only, append only.';

-- A jsonb value for the audit trail: strings over 200 characters are cut.
create function public.admin_audit_value(p jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p is not null and jsonb_typeof(p) = 'string' and char_length(p #>> '{}') > 200
      then to_jsonb(left(p #>> '{}', 200) || '...')
    else p
  end;
$$;

-- {"field": {"from": old, "to": new}} for each of p_keys whose value differs.
create function public.admin_changed_fields(p_old jsonb, p_new jsonb, p_keys text[])
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    jsonb_object_agg(k, jsonb_build_object('from', public.admin_audit_value(p_old -> k), 'to', public.admin_audit_value(p_new -> k))),
    '{}'::jsonb
  )
  from unnest(p_keys) as k
  where (p_old -> k) is distinct from (p_new -> k);
$$;

-- A membership that still counts (the same rule as employer_has_active_membership, without the
-- claim check): active or trialing, or not lapsed and inside grace_until.
create function public.admin_has_live_membership(p_employer_id uuid)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.memberships as m
    where m.employer_id = p_employer_id
      and (m.status in ('active', 'trialing') or (m.status <> 'lapsed' and m.grace_until is not null and now() <= m.grace_until))
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- admin_employers: the admin table and the CSV export
-- ---------------------------------------------------------------------------------------------

create function public.admin_employers(
  p_q text default '',
  p_status text default null,
  p_outreach text default null,
  p_limit integer default null,
  p_offset integer default 0
)
returns table (
  id uuid,
  slug text,
  name text,
  website text,
  careers_url text,
  industry_slug text,
  industry_name text,
  sector public.employer_sector,
  size public.size_band,
  hq_city text,
  cities text[],
  region public.region[],
  summary text,
  description text,
  logo_url text,
  status public.employer_status,
  published boolean,
  claimed_at timestamptz,
  claim_pending boolean,
  claim_requested_email text,
  email_domain text,
  source text,
  source_url text,
  outreach_status public.outreach_status,
  contact_name text,
  contact_title text,
  contact_email text,
  contact_phone text,
  last_contacted_at timestamptz,
  next_followup_at timestamptz,
  outreach_notes text,
  priority integer,
  career_type_slugs text[],
  career_type_titles text[],
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
language sql
stable
set search_path = public, pg_temp
as $$
  with pattern as (
    select case
      when nullif(btrim(coalesce(p_q, '')), '') is null then null
      else '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    end as pat
  ),
  matches as (
    select e.*
    from public.employers as e, pattern
    where (
        pattern.pat is null
        or e.name ilike pattern.pat
        or e.slug ilike pattern.pat
        or e.hq_city ilike pattern.pat
        or exists (select 1 from unnest(e.cities) as c(city) where c.city ilike pattern.pat)
      )
      and (p_status is null or e.status::text = p_status)
      and (p_outreach is null or e.outreach_status::text = p_outreach)
  )
  select
    m.id, m.slug, m.name, m.website, m.careers_url,
    i.slug, i.name,
    m.sector, m.size, m.hq_city, m.cities, m.region, m.summary, m.description, m.logo_url,
    m.status, m.published, m.claimed_at, m.claim_pending, m.claim_requested_email,
    m.email_domain, m.source, m.source_url,
    m.outreach_status, m.contact_name, m.contact_title, m.contact_email, m.contact_phone,
    m.last_contacted_at, m.next_followup_at, m.outreach_notes, m.priority,
    coalesce((
      select array_agg(ct.slug order by ct.title, ct.slug)
      from public.employer_career_types as ect join public.career_types as ct on ct.id = ect.career_type_id
      where ect.employer_id = m.id
    ), '{}'::text[]),
    coalesce((
      select array_agg(ct.title order by ct.title, ct.slug)
      from public.employer_career_types as ect join public.career_types as ct on ct.id = ect.career_type_id
      where ect.employer_id = m.id
    ), '{}'::text[]),
    m.created_at, m.updated_at,
    count(*) over ()
  from matches as m
  left join public.industries as i on i.id = m.industry_id
  order by lower(m.name), m.slug
  limit p_limit
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------------------------
-- admin_update_employer: inline edit from /admin/employers
-- ---------------------------------------------------------------------------------------------

-- p_patch holds only the fields being changed (any of the keys below; text already trimmed, blank
-- as null). p_career_type_ids replaces the employer's career type links when not null: links that
-- stay keep their note and source_url. Returns {"changes": {...}}; writes one audit row when
-- something changed. p_expected_updated_at is the employers.updated_at the editor was opened with:
-- when the row has changed since (a Stripe webhook made it a member, the owner edited it), the
-- save is refused with 55000 instead of writing the form's stale status or published value.
create function public.admin_update_employer(
  p_employer_id uuid,
  p_patch jsonb,
  p_admin_email text,
  p_career_type_ids uuid[] default null,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_keys constant text[] := array[
    'outreach_status', 'contact_name', 'contact_title', 'contact_email', 'contact_phone',
    'last_contacted_at', 'next_followup_at', 'outreach_notes', 'priority', 'published', 'status'
  ];
  v_old public.employers%rowtype;
  v_new public.employers%rowtype;
  v_key text;
  v_changes jsonb;
  v_old_slugs text[];
  v_new_slugs text[];
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'admin_update_employer: the patch must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_keys)) then
      raise exception 'admin_update_employer: % cannot be changed here', v_key using errcode = '22023';
    end if;
  end loop;

  select * into v_old from public.employers where id = p_employer_id for update;
  if not found then
    raise exception 'admin_update_employer: no employer %', p_employer_id using errcode = 'P0002';
  end if;
  if p_expected_updated_at is not null and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception 'admin_update_employer: the listing changed since the editor was opened' using errcode = '55000';
  end if;

  v_new := jsonb_populate_record(v_old, p_patch);
  if v_new.status is distinct from v_old.status then
    if v_new.status not in ('basic', 'hidden', 'member') then
      raise exception 'admin_update_employer: admin sets status to basic, hidden or member only' using errcode = '22023';
    end if;
    if v_new.status = 'member' and not public.admin_has_live_membership(p_employer_id) then
      raise exception 'admin_update_employer: member needs a live membership' using errcode = '23514';
    end if;
  end if;

  update public.employers set
    outreach_status = v_new.outreach_status,
    contact_name = v_new.contact_name,
    contact_title = v_new.contact_title,
    contact_email = v_new.contact_email,
    contact_phone = v_new.contact_phone,
    last_contacted_at = v_new.last_contacted_at,
    next_followup_at = v_new.next_followup_at,
    outreach_notes = v_new.outreach_notes,
    priority = v_new.priority,
    published = v_new.published,
    status = v_new.status
  where id = p_employer_id
  returning * into v_new;

  v_changes := public.admin_changed_fields(to_jsonb(v_old), to_jsonb(v_new), v_keys);

  if p_career_type_ids is not null then
    if exists (
      select 1 from unnest(p_career_type_ids) as x(id)
      where not exists (select 1 from public.career_types as ct where ct.id = x.id)
    ) then
      raise exception 'admin_update_employer: unknown career type' using errcode = '23503';
    end if;
    select coalesce(array_agg(ct.slug order by ct.slug), '{}'::text[]) into v_old_slugs
    from public.employer_career_types as ect join public.career_types as ct on ct.id = ect.career_type_id
    where ect.employer_id = p_employer_id;

    delete from public.employer_career_types
    where employer_id = p_employer_id and not (career_type_id = any(p_career_type_ids));
    insert into public.employer_career_types (employer_id, career_type_id)
    select p_employer_id, x.id from (select distinct unnest(p_career_type_ids) as id) as x
    on conflict (employer_id, career_type_id) do nothing;

    select coalesce(array_agg(ct.slug order by ct.slug), '{}'::text[]) into v_new_slugs
    from public.employer_career_types as ect join public.career_types as ct on ct.id = ect.career_type_id
    where ect.employer_id = p_employer_id;

    if v_old_slugs is distinct from v_new_slugs then
      v_changes := v_changes || jsonb_build_object('career_types', jsonb_build_object(
        'added', (select coalesce(jsonb_agg(s order by s), '[]'::jsonb) from unnest(v_new_slugs) as s where not (s = any(v_old_slugs))),
        'removed', (select coalesce(jsonb_agg(s order by s), '[]'::jsonb) from unnest(v_old_slugs) as s where not (s = any(v_new_slugs)))
      ));
    end if;
  end if;

  if v_changes <> '{}'::jsonb then
    insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
    values (lower(btrim(p_admin_email)), 'employer.update', 'employers', p_employer_id::text, v_changes);
  end if;
  return jsonb_build_object('changes', v_changes);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The claim queue (SPEC 10.2 step 3)
-- ---------------------------------------------------------------------------------------------
--
-- Two kinds of request wait for admin (lib/billing/webhooks.ts planCheckoutCompleted):
-- * pending: the listing has claim_pending and claim_requested_email; the purchaser has an
--   accepted owner row (they can sign in and draft news, not change the listing).
-- * held: a purchase reviewed by hand (the listing was hidden, already had a member, or had
--   another claim waiting); the purchaser has an owner row that is not accepted yet.
-- A pending claim with no owner row (a webhook that stopped half way) is listed with a null
-- user_id so admin can clear it.
--
-- SECURITY DEFINER: these read the requester's address from auth.users.

create function public.admin_claim_queue()
returns table (
  employer_id uuid,
  employer_slug text,
  employer_name text,
  employer_status public.employer_status,
  published boolean,
  website text,
  email_domain text,
  claim_pending boolean,
  claim_requested_email text,
  user_id uuid,
  requester_email text,
  kind text,
  owner_accepted boolean,
  requested_at timestamptz,
  other_team_members integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    e.id, e.slug, e.name, e.status, e.published, e.website, e.email_domain, e.claim_pending, e.claim_requested_email,
    eu.user_id,
    lower(u.email),
    case when e.claim_pending and lower(u.email) = lower(e.claim_requested_email) then 'pending' else 'held' end,
    eu.accepted_at is not null,
    eu.invited_at,
    (select count(*)::integer from public.employer_users as o
      where o.employer_id = e.id and o.user_id <> eu.user_id and o.accepted_at is not null)
  from public.employers as e
  join public.employer_users as eu on eu.employer_id = e.id and eu.role = 'owner'
  left join auth.users as u on u.id = eu.user_id
  where (e.claim_pending and lower(u.email) = lower(e.claim_requested_email))
     or eu.accepted_at is null
  union all
  select
    e.id, e.slug, e.name, e.status, e.published, e.website, e.email_domain, e.claim_pending, e.claim_requested_email,
    null, lower(e.claim_requested_email), 'pending', false, e.updated_at,
    (select count(*)::integer from public.employer_users as o where o.employer_id = e.id and o.accepted_at is not null)
  from public.employers as e
  where e.claim_pending
    and not exists (
      select 1 from public.employer_users as eu join auth.users as u on u.id = eu.user_id
      where eu.employer_id = e.id and eu.role = 'owner' and lower(u.email) = lower(e.claim_requested_email)
    )
  order by 14, 3;
$$;

-- Approve: the requester's owner row is accepted, the listing becomes a claimed member, the claim
-- flags clear, and placements the webhook held for the claim resume. p_remove_others removes every
-- other team member first (a listing that changed hands); it is required when another claim is
-- waiting on the listing, so an unverified claimant never ends up with full access.
create function public.admin_approve_claim(
  p_employer_id uuid,
  p_user_id uuid,
  p_admin_email text,
  p_remove_others boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employer public.employers%rowtype;
  v_link public.employer_users%rowtype;
  v_email text;
  v_pending boolean;
  v_removed integer := 0;
  v_resumed integer := 0;
begin
  select * into v_employer from public.employers where id = p_employer_id for update;
  if not found then
    raise exception 'admin_approve_claim: no employer %', p_employer_id using errcode = 'P0002';
  end if;
  select * into v_link from public.employer_users
  where employer_id = p_employer_id and user_id = p_user_id and role = 'owner'
  for update;
  if not found then
    raise exception 'admin_approve_claim: no owner request from that user' using errcode = 'P0002';
  end if;
  select lower(email) into v_email from auth.users where id = p_user_id;
  v_pending := v_employer.claim_pending and v_email is not null and v_email = lower(v_employer.claim_requested_email);
  if not v_pending and v_link.accepted_at is not null then
    raise exception 'admin_approve_claim: nothing waits for approval' using errcode = '55000';
  end if;
  if v_employer.claim_pending and not v_pending and not coalesce(p_remove_others, false) then
    raise exception 'admin_approve_claim: another claim on this listing is waiting; decide it first' using errcode = '55000';
  end if;
  -- A subscription canceled or lapsed while the request waited must not leave a free member.
  if not public.admin_has_live_membership(p_employer_id) then
    raise exception 'admin_approve_claim: member needs a live membership' using errcode = '23514';
  end if;

  if coalesce(p_remove_others, false) then
    delete from public.employer_users where employer_id = p_employer_id and user_id <> p_user_id;
    get diagnostics v_removed = row_count;
  end if;
  update public.employer_users set accepted_at = coalesce(accepted_at, now()) where id = v_link.id;
  update public.employers
  set status = 'member', claimed_at = coalesce(claimed_at, now()), claim_pending = false, claim_requested_email = null
  where id = p_employer_id;
  -- lib/billing/webhooks.ts HELD_PLACEMENT_NOTE
  update public.featured_placements set status = 'active', notes = null
  where employer_id = p_employer_id and status = 'paused' and notes = 'Held until the listing claim is approved';
  get diagnostics v_resumed = row_count;

  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)), 'claim.approve', 'employers', p_employer_id::text,
    jsonb_build_object(
      'requester', v_email,
      'kind', case when v_pending then 'pending' else 'held' end,
      'status', jsonb_build_object('from', v_employer.status, 'to', 'member'),
      'placements_resumed', v_resumed,
      'team_removed', v_removed
    )
  );
  return jsonb_build_object(
    'employer_id', p_employer_id,
    'employer_name', v_employer.name,
    'employer_slug', v_employer.slug,
    'requester_email', v_email,
    'kind', case when v_pending then 'pending' else 'held' end,
    'previous_status', v_employer.status,
    'placements_resumed', v_resumed,
    'team_removed', v_removed
  );
end;
$$;

-- Reject: the requester leaves the listing's team, a pending claim's flags clear (the listing keeps
-- its status: basic stays basic), posts the claimant wrote while the claim waited are hidden, the
-- memberships admin picked end at once (status lapsed, no grace, so a later Stripe cancel keeps
-- them lapsed), and once no request waits on the listing the placements held for it end.
-- Refunds happen in Stripe by hand [CONFIRM: refund policy]. p_user_id may be null only for a
-- pending claim with no owner row.
create function public.admin_reject_claim(
  p_employer_id uuid,
  p_user_id uuid,
  p_admin_email text,
  p_end_membership_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_employer public.employers%rowtype;
  v_link public.employer_users%rowtype;
  v_has_link boolean := false;
  v_email text;
  v_pending boolean;
  v_hidden integer := 0;
  v_removed integer := 0;
  v_placements integer := 0;
  v_ended jsonb;
begin
  select * into v_employer from public.employers where id = p_employer_id for update;
  if not found then
    raise exception 'admin_reject_claim: no employer %', p_employer_id using errcode = 'P0002';
  end if;

  if p_user_id is null then
    if not v_employer.claim_pending then
      raise exception 'admin_reject_claim: nothing waits for review' using errcode = '55000';
    end if;
    v_pending := true;
    v_email := lower(v_employer.claim_requested_email);
  else
    select * into v_link from public.employer_users
    where employer_id = p_employer_id and user_id = p_user_id and role = 'owner'
    for update;
    if not found then
      raise exception 'admin_reject_claim: no owner request from that user' using errcode = 'P0002';
    end if;
    v_has_link := true;
    select lower(email) into v_email from auth.users where id = p_user_id;
    v_pending := v_employer.claim_pending and v_email is not null and v_email = lower(v_employer.claim_requested_email);
    if not v_pending and v_link.accepted_at is not null then
      raise exception 'admin_reject_claim: nothing waits for review' using errcode = '55000';
    end if;
  end if;

  -- A pending claimant could draft and publish news (hidden while the claim waited). Keep it off
  -- the site: every post created on the listing since the claimant's request.
  if v_pending and v_has_link then
    update public.news_posts set status = 'hidden'
    where employer_id = p_employer_id and status <> 'hidden' and created_at >= v_link.invited_at;
    get diagnostics v_hidden = row_count;
  end if;

  if v_has_link then
    delete from public.employer_users where id = v_link.id;
    get diagnostics v_removed = row_count;
  end if;

  if v_pending then
    update public.employers set claim_pending = false, claim_requested_email = null where id = p_employer_id;
  end if;

  with ended as (
    update public.memberships
    set status = 'lapsed', cancel_at = coalesce(cancel_at, now()), grace_until = now()
    where employer_id = p_employer_id
      and id = any(coalesce(p_end_membership_ids, '{}'::uuid[]))
      and status <> 'lapsed'
    returning id, tier, stripe_customer_id, stripe_subscription_id
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('id', id, 'tier', tier, 'stripe_customer_id', stripe_customer_id, 'stripe_subscription_id', stripe_subscription_id) order by id),
    '[]'::jsonb
  )
  into v_ended
  from ended;

  -- Held placements belong to the requests that wait. None left: they end.
  if not exists (select 1 from public.employers as e where e.id = p_employer_id and e.claim_pending)
     and not exists (
       select 1 from public.employer_users as eu
       where eu.employer_id = p_employer_id and eu.role = 'owner' and eu.accepted_at is null
     ) then
    update public.featured_placements set status = 'ended', ends_at = coalesce(ends_at, now())
    where employer_id = p_employer_id and status = 'paused' and notes = 'Held until the listing claim is approved';
    get diagnostics v_placements = row_count;
  end if;

  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)), 'claim.reject', 'employers', p_employer_id::text,
    jsonb_build_object(
      'requester', v_email,
      'kind', case when v_pending then 'pending' else 'held' end,
      'posts_hidden', v_hidden,
      'team_removed', v_removed,
      'memberships_ended', v_ended,
      'placements_ended', v_placements,
      'refund', 'flagged for a decision in Stripe'
    )
  );
  return jsonb_build_object(
    'employer_id', p_employer_id,
    'employer_name', v_employer.name,
    'employer_slug', v_employer.slug,
    'requester_email', v_email,
    'kind', case when v_pending then 'pending' else 'held' end,
    'posts_hidden', v_hidden,
    'team_removed', v_removed,
    'memberships_ended', v_ended,
    'placements_ended', v_placements
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Featured placements made by admin (SPEC 9.2, 10.5)
-- ---------------------------------------------------------------------------------------------

-- A placement with no Stripe subscription item (admin-made, like the founding partner's): the lapse
-- job and the webhook leave it alone. Members only: getActiveFeaturedPlacements shows members only.
create function public.admin_create_featured_placement(
  p_employer_id uuid,
  p_weight integer,
  p_notes text,
  p_admin_email text,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_status public.employer_status;
  v_id uuid;
  v_starts timestamptz := coalesce(p_starts_at, now());
begin
  select status into v_status from public.employers where id = p_employer_id;
  if not found then
    raise exception 'admin_create_featured_placement: no employer %', p_employer_id using errcode = 'P0002';
  end if;
  if v_status <> 'member' then
    raise exception 'admin_create_featured_placement: only a member can be featured' using errcode = '23514';
  end if;
  if p_ends_at is not null and p_ends_at <= v_starts then
    raise exception 'admin_create_featured_placement: the end must come after the start' using errcode = '22023';
  end if;
  insert into public.featured_placements (employer_id, status, starts_at, ends_at, weight, notes)
  values (p_employer_id, 'active', v_starts, p_ends_at, p_weight, nullif(btrim(coalesce(p_notes, '')), ''))
  returning id into v_id;
  insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
  values (
    lower(btrim(p_admin_email)), 'featured.create', 'featured_placements', v_id::text,
    jsonb_build_object('employer_id', p_employer_id, 'weight', p_weight, 'notes', public.admin_audit_value(to_jsonb(p_notes)),
      'starts_at', v_starts, 'ends_at', p_ends_at)
  );
  return v_id;
end;
$$;

-- Pause, resume, end, or change weight, notes and dates. Ending without an end date ends it now;
-- making an ended placement active or paused again clears an end date that has passed.
create function public.admin_update_featured_placement(
  p_placement_id uuid,
  p_patch jsonb,
  p_admin_email text
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_keys constant text[] := array['status', 'weight', 'notes', 'starts_at', 'ends_at'];
  v_old public.featured_placements%rowtype;
  v_new public.featured_placements%rowtype;
  v_key text;
  v_changes jsonb;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'admin_update_featured_placement: the patch must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_keys)) then
      raise exception 'admin_update_featured_placement: % cannot be changed here', v_key using errcode = '22023';
    end if;
  end loop;
  select * into v_old from public.featured_placements where id = p_placement_id for update;
  if not found then
    raise exception 'admin_update_featured_placement: no placement %', p_placement_id using errcode = 'P0002';
  end if;

  v_new := jsonb_populate_record(v_old, p_patch);
  if v_new.status = 'ended' and v_old.status <> 'ended' and not (p_patch ? 'ends_at') then
    v_new.ends_at := now();
  elsif v_new.status <> 'ended' and v_old.status = 'ended' and v_new.ends_at is not null and v_new.ends_at <= now() then
    v_new.ends_at := null;
  end if;
  if v_new.starts_at is not null and v_new.ends_at is not null and v_new.ends_at <= v_new.starts_at then
    raise exception 'admin_update_featured_placement: the end must come after the start' using errcode = '22023';
  end if;

  update public.featured_placements set
    status = v_new.status,
    weight = v_new.weight,
    notes = v_new.notes,
    starts_at = v_new.starts_at,
    ends_at = v_new.ends_at
  where id = p_placement_id
  returning * into v_new;

  v_changes := public.admin_changed_fields(to_jsonb(v_old), to_jsonb(v_new), v_keys);
  if v_changes <> '{}'::jsonb then
    insert into public.admin_audit (admin_email, action, target_table, target_id, changes)
    values (lower(btrim(p_admin_email)), 'featured.update', 'featured_placements', p_placement_id::text, v_changes);
  end if;
  return jsonb_build_object('changes', v_changes);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Grants: service role only
-- ---------------------------------------------------------------------------------------------

revoke execute on function
  public.admin_audit_value(jsonb),
  public.admin_changed_fields(jsonb, jsonb, text[]),
  public.admin_has_live_membership(uuid),
  public.admin_employers(text, text, text, integer, integer),
  public.admin_update_employer(uuid, jsonb, text, uuid[], timestamptz),
  public.admin_claim_queue(),
  public.admin_approve_claim(uuid, uuid, text, boolean),
  public.admin_reject_claim(uuid, uuid, text, uuid[]),
  public.admin_create_featured_placement(uuid, integer, text, text, timestamptz, timestamptz),
  public.admin_update_featured_placement(uuid, jsonb, text)
from public, anon, authenticated;

grant execute on function
  public.admin_audit_value(jsonb),
  public.admin_changed_fields(jsonb, jsonb, text[]),
  public.admin_has_live_membership(uuid),
  public.admin_employers(text, text, text, integer, integer),
  public.admin_update_employer(uuid, jsonb, text, uuid[], timestamptz),
  public.admin_claim_queue(),
  public.admin_approve_claim(uuid, uuid, text, boolean),
  public.admin_reject_claim(uuid, uuid, text, uuid[]),
  public.admin_create_featured_placement(uuid, integer, text, text, timestamptz, timestamptz),
  public.admin_update_featured_placement(uuid, jsonb, text)
to service_role;
