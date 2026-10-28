-- vccareer.com Phase 5: logos are written only after the app has checked the file.
--
-- 20261027000500_storage.sql let an employer user write objects in their own employer-logos folder
-- directly through the Storage API. That skipped the upload check in the Server Actions
-- (components/join/listing-schema.ts checkLogo: PNG of at least 512px, or an SVG with no script,
-- event handlers, entities or links to other files), so an employer user could put an active SVG
-- in the public bucket and point logo_url at it. The bucket's allowed_mime_types only reads the
-- Content-Type the client sends, not the bytes.
--
-- Now the Server Actions upload with the service role, after the caller is verified (an owner or
-- editor session, and can_edit_listing() asked as that user), and only a checked file goes up.
-- Employer users keep read access to their own folder; they can no longer insert, replace or
-- delete objects themselves. employers_guard_urls (20261028000200_claim_guard.sql) still limits
-- logo_url to the employer's own folder.
--
-- Same DO guard as the storage migration: a no-op where the storage schema does not exist.

do $$
begin
  if to_regnamespace('storage') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found; skipping the employer-logos policy change';
    return;
  end if;

  drop policy if exists employer_logos_insert_own on storage.objects;
  drop policy if exists employer_logos_update_own on storage.objects;
  drop policy if exists employer_logos_delete_own on storage.objects;
end;
$$;
