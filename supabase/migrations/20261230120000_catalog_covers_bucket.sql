-- Create the catalog-covers bucket: Plot's own copies of audiobook covers.
--
-- WHY: audiobooks come from Hardcover (catalog-search, _shared/catalogHardcover.ts).
-- Hardcover's rule for a product that charges is that its images are never
-- linked from its servers: "download those images and host them on your own".
-- Every other catalog source (Open Library, IGDB, AniList) is linked directly,
-- so nothing held covers until now.
--
-- Shape follows the code that reads and writes it:
--   • public: media_items.cover_url stores the getPublicUrl() link and both apps
--     load it like any other cover. The Supabase host is already in the web
--     app's img-src.
--   • 4 MB, JPEG / PNG / WebP only: catalogHardcover.ts refuses anything else
--     before it uploads (COVER_MAX_BYTES, COVER_TYPES); this is the second lock.
--   • Paths are hardcover/<Hardcover book id>.<ext>.
--
-- No storage policy is created on purpose. Only catalog-search writes here, with
-- the service role, which policies do not apply to. With no policy, a signed-in
-- or anonymous client can read a cover by its public address and can neither
-- list the bucket nor upload, replace or delete anything in it.
--
-- Expand-only: adds one bucket, touches no existing row, table or policy.
-- Rollback: delete the bucket's objects, then the bucket row.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-covers', 'catalog-covers', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $guard$
begin
  if not exists (select 1 from storage.buckets where id = 'catalog-covers' and public) then
    raise exception 'catalog-covers bucket missing or not public';
  end if;
  -- A policy that names the bucket would open it to client writes or listing.
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and (coalesce(qual, '') like '%catalog-covers%' or coalesce(with_check, '') like '%catalog-covers%')) then
    raise exception 'catalog-covers must have no storage policy: only the service role writes to it';
  end if;
  -- So would a policy tied to no bucket at all (one made by hand in the
  -- dashboard, say): it applies to every bucket, this one included. Every
  -- policy in the migrations names its bucket, so this fails only if such a
  -- policy exists on the project; fix that policy rather than this guard.
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and coalesce(qual, '') not like '%bucket_id%' and coalesce(with_check, '') not like '%bucket_id%') then
    raise exception 'a storage.objects policy is tied to no bucket, so it would open catalog-covers too';
  end if;
end
$guard$;
