-- vccareer.com Phase 5: the database enforces the news posting quota (SPEC 10.1, 10.3).
--
-- news_posts_one_per_period_idx allows one post per employer per period_key, but before this
-- migration employer users chose period_key and published_at themselves: a post published through
-- PostgREST with no key (or a made-up one) skipped the quota entirely. news_posts_quota_guard
-- takes both out of their hands. For anon and authenticated callers (admin and seed work through
-- the service role or the migration owner and are not restricted):
--
-- * Publishing (insert as published, or draft -> published) needs a membership that allows
--   posting: active or trialing, or past_due before grace_until (lib/billing/quotas.ts
--   membershipAllowsPosting). The best such membership's tier decides the period, in Pacific time,
--   with the same keys as lib/billing/quotas.ts periodKey: 2026 (annual), 2026-Q4 (quarterly),
--   2026-11 (monthly), 2026-W44 (weekly, ISO week). period_key and published_at are set here,
--   whatever the caller sent, and the unique index then blocks a second post in the period.
-- * Editing a published post keeps its period_key and published_at (edits do not use a post).
-- * A published post cannot go back to draft, which would free its period for another post.
--   Deleting a published post is still allowed by news_posts_delete_own and frees the period
--   [CONFIRM: may employers delete a published post, and does that give the period back?]
-- * Drafts carry no period_key or published_at.
-- * link_url must be an http or https address (the post page also refuses anything else).
--
-- The trigger sorts after news_posts_guard (triggers fire in name order), so the hide/unhide and
-- reported_count rules still answer first.

create function public.news_posts_quota_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_tier public.membership_tier;
  v_local date;
begin
  -- SECURITY INVOKER on purpose: current_user is the caller's role. The membership read below runs
  -- with the caller's RLS, which shows an employer user their own employer's memberships.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if new.link_url is not null and new.link_url !~* '^https?://[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$' then
    raise exception 'link_url must be an http or https address' using errcode = 'check_violation';
  end if;

  if new.status = 'draft' then
    if tg_op = 'UPDATE' and old.status = 'published' then
      raise exception 'A published post cannot go back to a draft' using errcode = 'insufficient_privilege';
    end if;
    new.period_key := null;
    new.published_at := null;
    return new;
  end if;

  if new.status <> 'published' then
    return new; -- hidden: news_posts_guard has already refused it for these roles.
  end if;

  if tg_op = 'UPDATE' and old.status = 'published' then
    new.period_key := old.period_key;
    new.published_at := old.published_at;
    return new;
  end if;

  select m.tier into v_tier
  from public.memberships as m
  where m.employer_id = new.employer_id
    and (
      m.status in ('active', 'trialing')
      or (m.status = 'past_due' and m.grace_until is not null and now() <= m.grace_until)
    )
  order by
    case m.status when 'active' then 0 when 'trialing' then 1 else 2 end,
    m.current_period_end desc nulls last,
    m.created_at desc
  limit 1;

  if v_tier is null then
    raise exception 'Publishing news needs an active membership' using errcode = 'insufficient_privilege';
  end if;

  v_local := (now() at time zone 'America/Los_Angeles')::date;
  new.period_key := case v_tier
    when 'annual' then to_char(v_local, 'YYYY')
    when 'quarterly' then to_char(v_local, 'YYYY-"Q"Q')
    when 'monthly' then to_char(v_local, 'YYYY-MM')
    when 'weekly' then to_char(v_local, 'IYYY-"W"IW')
  end;
  new.published_at := now();
  return new;
end;
$$;

revoke execute on function public.news_posts_quota_guard() from public, anon, authenticated;

create trigger news_posts_quota_guard
  before insert or update on public.news_posts
  for each row execute function public.news_posts_quota_guard();
