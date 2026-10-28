-- vccareer.com: City and County careers (docs/public-careers/README.md, "Data model").
--
-- The pay catalog in data/public/ (Phase A), loaded by scripts/seed-gov.ts with the service role.
-- Every table has id uuid primary key default gen_random_uuid(), created_at and updated_at (kept
-- by public.set_updated_at()), RLS on, and nothing for anon or authenticated except SELECT on
-- published rows. Admin and the seed work through the service role (BYPASSRLS).
--
-- Rules carried into the schema
-- * Pay comes only from the agency's own schedule: every pay row points at a gov_source_documents
--   row (URL, sha256, effective and adoption dates, status adopted | proposed | hr_report).
-- * No data about individual employees: no names, no per-person pay. Classes with the
--   single_incumbent or court_position caveat never store an amount or their raw row
--   (gov_job_classes_pay_withheld_chk), and no pay variant can be written for or read from a
--   withheld class (gov_class_pay_refuse_withheld trigger, gov_class_pay_select_published).
--   [CONFIRM: show pay for elected and single-incumbent offices?]
-- * Ladder edges carry their basis (basis_section, basis_text, derived_by, confidence) and a
--   review_status; anon sees an edge only when it is published, not held for review and not
--   rejected. Every edge today is inferred from titles and pay (basis_section 'title_pattern').
-- * Text columns with a fixed vocabulary use check constraints, not enums.
--
-- Additions to the README's data model, needed so the Supabase path answers exactly like the
-- seed files: gov_series (title families from series.json) and gov_starter_series
-- (starter-series.json). Phase C tables (gov_class_routes, gov_class_aliases) and the Phase C
-- class columns (education, requirements, entry-level flag) come with Phase C.

-- ---------------------------------------------------------------------------------------------
-- gov_agencies: the County and the ten cities (ingest/gov/agencies.ts)
-- ---------------------------------------------------------------------------------------------

create table public.gov_agencies (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  name text not null,
  kind text not null check (kind in ('county', 'city')),
  employer_id uuid references public.employers (id) on delete set null,
  hr_url text not null,
  jobs_url text not null,
  platform text not null check (platform in ('neogov', 'workday', 'calopps', 'applicantpro', 'civicplus')),
  neogov_slug text,
  class_specs_url text,
  pay_schedule_page_url text not null,
  access text not null check (access in ('auto', 'manual_download', 'records_request')),
  reuse_status text not null check (reuse_status in ('link_only', 'own_docs_ok', 'permission_granted')),
  -- README rule 4: official spec text is shown only where we may republish it.
  show_mq_text boolean not null default false,
  -- False until the agency's classes are in the catalog; unavailable_note says why.
  available boolean not null default false,
  unavailable_note text,
  class_count integer not null default 0 check (class_count >= 0),
  with_pay_count integer not null default 0 check (with_pay_count >= 0 and with_pay_count <= class_count),
  catalog_generated_at timestamptz,
  parser_name text,
  parser_version text,
  sort_order integer not null default 0,
  -- sha256 of the catalog values last written by scripts/seed-gov.ts (unchanged rows are skipped).
  source_hash text,
  published boolean not null default false,
  check (available or unavailable_note is not null)
);

-- ---------------------------------------------------------------------------------------------
-- gov_source_documents: every pay schedule, spec file or export a number comes from
-- ---------------------------------------------------------------------------------------------

create table public.gov_source_documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  doc_key text not null check (public.is_slug(doc_key)),
  kind text not null check (kind in ('pay_schedule', 'hourly_schedule', 'resolution', 'class_spec', 'export')),
  title text,
  url text not null,
  access_method text not null check (access_method in ('auto', 'manual_upload', 'records_request')),
  retrieved_at timestamptz not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes > 0),
  effective_date date,
  adopted_date date,
  adoption_ref text,
  adoption_url text,
  status text not null check (status in ('adopted', 'proposed', 'hr_report')),
  notes text not null default '',
  source_hash text,
  published boolean not null default false,
  unique (agency_id, doc_key)
);

-- ---------------------------------------------------------------------------------------------
-- gov_series: title families, sworn rank families and supervisory groups (series.json)
-- ---------------------------------------------------------------------------------------------

create table public.gov_series (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  slug text not null check (public.is_slug(slug)),
  name text not null,
  kind text not null check (kind in ('title', 'rank_family', 'supervisory')),
  series_key text not null,
  derived_by text not null,
  -- Unreviewed keyword links (series.json career_types); the per-class links are gov_class_career_types.
  career_type_slugs text[] not null default '{}',
  source_hash text,
  published boolean not null default false,
  unique (agency_id, slug)
);

-- ---------------------------------------------------------------------------------------------
-- gov_job_classes: every job class with its current pay
-- ---------------------------------------------------------------------------------------------

create table public.gov_job_classes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  -- classes.json key: the class code, else the normalized title; "--suffix" for variants.
  class_key text not null check (class_key ~ '^[a-z0-9]+(-{1,2}[a-z0-9]+)*$'),
  -- Page URL segment: slugify(class_key), unique per agency.
  slug text not null check (public.is_slug(slug)),
  title text not null,
  title_normalized text not null,
  confidential boolean not null default false,
  class_code text,
  range_code text,
  bargaining_unit text,
  union_code text,
  flsa_status text check (flsa_status in ('exempt', 'non_exempt')),
  at_will boolean,
  employment_type text not null default 'unknown'
    check (employment_type in ('full_time', 'part_time', 'seasonal', 'temporary', 'per_diem', 'volunteer', 'unknown')),

  -- Current pay, exactly as the schedule prints it (unit) and annualized. All null when the
  -- schedule has no reliable current row, or when the pay is withheld.
  pay_withheld boolean not null default false,
  pay_min numeric check (pay_min > 0),
  pay_max numeric check (pay_max > 0),
  pay_unit text check (pay_unit in ('hourly', 'biweekly', 'monthly', 'annual')),
  hours_per_year numeric check (hours_per_year > 0 and hours_per_year <= 8760),
  annual_min numeric check (annual_min > 0),
  annual_max numeric check (annual_max > 0),
  annual_basis text check (annual_basis in ('computed', 'published')),
  pay_steps jsonb check (pay_steps is null or jsonb_typeof(pay_steps) = 'array'),
  pay_effective_from date,
  source_document_id uuid not null references public.gov_source_documents (id) on delete restrict,
  -- The class's source row text; null when the pay is withheld (the row prints the amount).
  raw_row text,
  -- Plain links built in the catalog; never fetched.
  class_spec_url text,
  openings_url text,
  caveats text[] not null default '{}'
    check (caveats <@ array['below_state_minimum_wage', 'annual_is_full_time_equivalent', 'single_incumbent', 'court_position']::text[]),

  -- Series membership (series.json).
  series_id uuid references public.gov_series (id) on delete set null,
  series_position integer check (series_position >= 0),
  level text,
  lane text check (lane in ('staff', 'supervisory')),
  track text check (track in ('regular', 'part_time', 'seasonal', 'temporary', 'per_diem', 'volunteer')),
  collapsed_into_key text,
  attached_by text,
  -- The agency series slug plus every starter series slug that lists this class (search filter).
  series_slugs text[] not null default '{}',
  -- 'retired' when a class leaves the agency's schedule (the seed never deletes a class).
  lifecycle text not null default 'active' check (lifecycle in ('active', 'retired')),
  source_hash text,
  published boolean not null default false,
  unique (agency_id, class_key),
  unique (agency_id, slug),
  constraint gov_job_classes_pay_complete_chk check (
    (pay_min is null and pay_max is null and pay_unit is null and hours_per_year is null
      and annual_min is null and annual_max is null and annual_basis is null)
    or (pay_min is not null and pay_max is not null and pay_unit is not null and hours_per_year is not null
      and annual_min is not null and annual_max is not null and annual_basis is not null
      and pay_min <= pay_max and annual_min <= annual_max)
  ),
  constraint gov_job_classes_pay_withheld_chk check (
    not (caveats && array['single_incumbent', 'court_position']::text[]) or pay_withheld
  ),
  constraint gov_job_classes_withheld_empty_chk check (
    not pay_withheld or (pay_min is null and pay_steps is null and raw_row is null)
  )
);

-- ---------------------------------------------------------------------------------------------
-- gov_class_pay: pay variants (another bargaining unit, a future-dated or a prior-year schedule)
-- ---------------------------------------------------------------------------------------------

create table public.gov_class_pay (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  class_id uuid not null references public.gov_job_classes (id) on delete cascade,
  position integer not null check (position >= 0),
  label text not null,
  bargaining_unit text,
  source_document_id uuid not null references public.gov_source_documents (id) on delete restrict,
  pay_min numeric not null check (pay_min > 0),
  pay_max numeric not null check (pay_max >= pay_min),
  pay_unit text not null check (pay_unit in ('hourly', 'biweekly', 'monthly', 'annual')),
  hours_per_year numeric not null check (hours_per_year > 0 and hours_per_year <= 8760),
  annual_min numeric not null check (annual_min > 0),
  annual_max numeric not null check (annual_max >= annual_min),
  annual_basis text not null check (annual_basis in ('computed', 'published')),
  pay_steps jsonb check (pay_steps is null or jsonb_typeof(pay_steps) = 'array'),
  effective_from date,
  raw_row text not null,
  source_hash text,
  published boolean not null default false,
  unique (class_id, position)
);

-- A withheld class (single_incumbent, court_position) never has a pay variant: each prints the
-- same one person's pay. The check constraints cannot see another table, so a trigger refuses it.
create function public.gov_class_pay_refuse_withheld()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.gov_job_classes as c where c.id = new.class_id and c.pay_withheld) then
    raise exception 'gov_class_pay: class % has its pay withheld; no pay variant may be stored', new.class_id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger gov_class_pay_refuse_withheld before insert or update on public.gov_class_pay
  for each row execute function public.gov_class_pay_refuse_withheld();

-- ---------------------------------------------------------------------------------------------
-- gov_class_career_types: classes linked to career types, with match basis and review state
-- ---------------------------------------------------------------------------------------------

create table public.gov_class_career_types (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  class_id uuid not null references public.gov_job_classes (id) on delete cascade,
  career_type_slug text not null check (public.is_slug(career_type_slug)),
  -- Set when that career type exists in career_types; the slug is the link either way.
  career_type_id uuid references public.career_types (id) on delete set null,
  match_basis text not null check (match_basis in ('keyword', 'official', 'manual')),
  rule text,
  -- Admin owned: the seed writes 'unreviewed' on insert and never changes it.
  review_status text not null default 'unreviewed' check (review_status in ('unreviewed', 'approved', 'rejected')),
  source_hash text,
  published boolean not null default false,
  unique (class_id, career_type_slug)
);

-- ---------------------------------------------------------------------------------------------
-- gov_ladder_edges: the jobs that lead to a job
-- ---------------------------------------------------------------------------------------------

create table public.gov_ladder_edges (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  from_class_id uuid not null references public.gov_job_classes (id) on delete cascade,
  to_class_id uuid not null references public.gov_job_classes (id) on delete cascade,
  series_id uuid references public.gov_series (id) on delete set null,
  relation text not null check (relation in ('qualifies_for')),
  required_years numeric check (required_years >= 0),
  -- title_pattern: inferred from job titles and pay. The others are Phase C (official text).
  basis_section text not null
    check (basis_section in ('title_pattern', 'minimum_qualifications', 'distinguishing_characteristics', 'career_path')),
  basis_text text not null,
  source_document_id uuid references public.gov_source_documents (id) on delete set null,
  derived_by text not null,
  confidence numeric not null check (confidence >= 0 and confidence <= 1),
  -- Admin owned: the seed writes the catalog's value on insert and never changes it after.
  review_status text not null default 'proposed' check (review_status in ('proposed', 'approved', 'rejected')),
  reason text,
  -- series.json review.edges_to_review: kept for admin, never shown.
  held_for_review boolean not null default false,
  review_note text,
  source_hash text,
  published boolean not null default false,
  unique (from_class_id, to_class_id),
  check (from_class_id <> to_class_id)
);

-- ---------------------------------------------------------------------------------------------
-- gov_starter_series: the starter title families found in at least three agencies
-- ---------------------------------------------------------------------------------------------

create table public.gov_starter_series (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slug text not null unique check (public.is_slug(slug)),
  name text not null,
  scope text not null,
  position integer not null default 0 check (position >= 0),
  agency_count integer not null check (agency_count >= 0),
  ladder_agency_count integer not null default 0 check (ladder_agency_count >= 0),
  derived_by text not null,
  -- [{ agency, class_keys, series_slugs, edges }] as in starter-series.json (no pay, no people).
  members jsonb not null default '[]' check (jsonb_typeof(members) = 'array'),
  source_hash text,
  published boolean not null default false
);

-- ---------------------------------------------------------------------------------------------
-- gov_openings: postings from allowed feeds (empty in Phase A)
-- ---------------------------------------------------------------------------------------------

create table public.gov_openings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  agency_id uuid not null references public.gov_agencies (id) on delete cascade,
  class_id uuid references public.gov_job_classes (id) on delete set null,
  title text not null,
  url text not null,
  source text not null check (source in ('workday', 'applicantpro', 'neogov', 'agency_site')),
  external_id text,
  posted_on date,
  closes_on date,
  promotional_only boolean not null default false,
  published boolean not null default false,
  unique (agency_id, url)
);

-- ---------------------------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------------------------

create index gov_agencies_employer_id_idx on public.gov_agencies (employer_id);
create index gov_source_documents_agency_id_idx on public.gov_source_documents (agency_id);
create index gov_series_agency_id_idx on public.gov_series (agency_id);
create index gov_job_classes_agency_id_idx on public.gov_job_classes (agency_id);
create index gov_job_classes_series_id_idx on public.gov_job_classes (series_id);
create index gov_job_classes_source_document_id_idx on public.gov_job_classes (source_document_id);
create index gov_job_classes_series_slugs_idx on public.gov_job_classes using gin (series_slugs);
create index gov_job_classes_title_trgm_idx on public.gov_job_classes using gin (title extensions.gin_trgm_ops);
create index gov_job_classes_annual_max_idx on public.gov_job_classes (annual_max);
create index gov_class_pay_agency_id_idx on public.gov_class_pay (agency_id);
create index gov_class_pay_source_document_id_idx on public.gov_class_pay (source_document_id);
create index gov_class_career_types_agency_id_idx on public.gov_class_career_types (agency_id);
create index gov_class_career_types_slug_idx on public.gov_class_career_types (career_type_slug);
create index gov_class_career_types_career_type_id_idx on public.gov_class_career_types (career_type_id);
create index gov_ladder_edges_agency_id_idx on public.gov_ladder_edges (agency_id);
create index gov_ladder_edges_to_class_id_idx on public.gov_ladder_edges (to_class_id);
create index gov_ladder_edges_series_id_idx on public.gov_ladder_edges (series_id);
create index gov_ladder_edges_source_document_id_idx on public.gov_ladder_edges (source_document_id);
create index gov_openings_class_id_idx on public.gov_openings (class_id);

-- ---------------------------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------------------------

create trigger set_updated_at before update on public.gov_agencies for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_source_documents for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_series for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_job_classes for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_class_pay for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_class_career_types for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_ladder_edges for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_starter_series for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.gov_openings for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Grants and RLS (as in 20261027000400_rls.sql: revoke everything Supabase's default privileges
-- granted to the client roles, then grant back SELECT only)
-- ---------------------------------------------------------------------------------------------

revoke all on public.gov_agencies, public.gov_source_documents, public.gov_series, public.gov_job_classes,
  public.gov_class_pay, public.gov_class_career_types, public.gov_ladder_edges, public.gov_starter_series,
  public.gov_openings
  from anon, authenticated;

grant all on public.gov_agencies, public.gov_source_documents, public.gov_series, public.gov_job_classes,
  public.gov_class_pay, public.gov_class_career_types, public.gov_ladder_edges, public.gov_starter_series,
  public.gov_openings
  to service_role;

grant select on public.gov_agencies, public.gov_source_documents, public.gov_series, public.gov_job_classes,
  public.gov_class_pay, public.gov_class_career_types, public.gov_ladder_edges, public.gov_starter_series,
  public.gov_openings
  to anon, authenticated;

alter table public.gov_agencies enable row level security;
alter table public.gov_source_documents enable row level security;
alter table public.gov_series enable row level security;
alter table public.gov_job_classes enable row level security;
alter table public.gov_class_pay enable row level security;
alter table public.gov_class_career_types enable row level security;
alter table public.gov_ladder_edges enable row level security;
alter table public.gov_starter_series enable row level security;
alter table public.gov_openings enable row level security;

create policy gov_agencies_select_published on public.gov_agencies
  for select to anon, authenticated
  using (published);

create policy gov_source_documents_select_published on public.gov_source_documents
  for select to anon, authenticated
  using (published and exists (select 1 from public.gov_agencies as a where a.id = agency_id and a.published));

create policy gov_series_select_published on public.gov_series
  for select to anon, authenticated
  using (published and exists (select 1 from public.gov_agencies as a where a.id = agency_id and a.published));

create policy gov_job_classes_select_published on public.gov_job_classes
  for select to anon, authenticated
  using (published and exists (select 1 from public.gov_agencies as a where a.id = agency_id and a.published));

-- Never a variant of a withheld class, even one written before the class was withheld.
create policy gov_class_pay_select_published on public.gov_class_pay
  for select to anon, authenticated
  using (
    published
    and exists (select 1 from public.gov_job_classes as c where c.id = class_id and c.published and not c.pay_withheld)
  );

create policy gov_class_career_types_select_published on public.gov_class_career_types
  for select to anon, authenticated
  using (
    published and review_status <> 'rejected'
    and exists (select 1 from public.gov_job_classes as c where c.id = class_id and c.published)
  );

create policy gov_ladder_edges_select_published on public.gov_ladder_edges
  for select to anon, authenticated
  using (
    published and not held_for_review and review_status <> 'rejected'
    and exists (select 1 from public.gov_job_classes as c where c.id = from_class_id and c.published)
    and exists (select 1 from public.gov_job_classes as c where c.id = to_class_id and c.published)
  );

create policy gov_starter_series_select_published on public.gov_starter_series
  for select to anon, authenticated
  using (published);

create policy gov_openings_select_published on public.gov_openings
  for select to anon, authenticated
  using (published and exists (select 1 from public.gov_agencies as a where a.id = agency_id and a.published));

comment on table public.gov_job_classes is
  'City and County job classes with pay from the agency''s own schedule (data/public). No per-person data; single_incumbent and court_position pay is never stored.';
comment on table public.gov_ladder_edges is
  'Ladder edges with their basis. title_pattern edges are inferred from titles and pay; none is official until review_status = approved.';
