-- Let a person read their own photo-removal record.
--
-- public.avatar_removals (20261229110000) holds one row each time the photo
-- check takes a profile photo down: who, when and which categories matched.
-- It was readable by the service role only, which left it out of the personal
-- data export: export-user-data reads as the signed-in person, under RLS, on
-- purpose. A record Plot keeps about someone belongs in their export.
--
-- Read only, and only their own rows. Nobody but the service role can write,
-- change or delete a row, and nobody signed out can read anything.

grant select on table public.avatar_removals to authenticated;

drop policy if exists "own photo removals are readable" on public.avatar_removals;
create policy "own photo removals are readable"
  on public.avatar_removals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
