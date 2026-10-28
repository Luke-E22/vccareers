-- vccareer.com schema, part 5: Supabase Storage for employer logos (SPEC 10.2 step 4).
--
-- Bucket employer-logos is public: logos are served from their public URL, so anon needs no
-- policy. Objects live at '<employer id>/<file name>'. An employer user may create, read, replace
-- and delete objects only under their own employer's folder (employer_logo_path_allowed checks
-- the folder against is_employer_user). The service role (admin, seed) bypasses RLS.
--
-- Wrapped in a DO block that checks the storage schema exists, so the file applies both on a real
-- Supabase project and on the PGlite test bootstrap (which stubs a minimal storage schema), and is
-- a no-op on a plain Postgres without Storage.
--
-- File size limit 1 MB and PNG or SVG only (SPEC: "512px, PNG/SVG"). The 1 MB cap is a technical
-- default, not a SPEC number [CONFIRM: 1 MB logo upload limit]. SVG can carry script: the Phase 5
-- upload action should sanitize SVG or rasterize it before upload.

do $$
begin
  if to_regnamespace('storage') is null
     or to_regclass('storage.buckets') is null
     or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found; skipping the employer-logos bucket';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('employer-logos', 'employer-logos', true, 1048576, array['image/png', 'image/svg+xml'])
  on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists employer_logos_insert_own on storage.objects;
  create policy employer_logos_insert_own on storage.objects
    for insert to authenticated
    with check (bucket_id = 'employer-logos' and public.employer_logo_path_allowed(name));

  -- Upserts (replace a logo) need select and update as well as insert.
  drop policy if exists employer_logos_select_own on storage.objects;
  create policy employer_logos_select_own on storage.objects
    for select to authenticated
    using (bucket_id = 'employer-logos' and public.employer_logo_path_allowed(name));

  drop policy if exists employer_logos_update_own on storage.objects;
  create policy employer_logos_update_own on storage.objects
    for update to authenticated
    using (bucket_id = 'employer-logos' and public.employer_logo_path_allowed(name))
    with check (bucket_id = 'employer-logos' and public.employer_logo_path_allowed(name));

  drop policy if exists employer_logos_delete_own on storage.objects;
  create policy employer_logos_delete_own on storage.objects
    for delete to authenticated
    using (bucket_id = 'employer-logos' and public.employer_logo_path_allowed(name));
end;
$$;
